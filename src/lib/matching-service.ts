import "server-only";
import { cache } from "react";
import prisma from "./prisma";
import { missionInterval } from "./schedule-time";
import { matchCandidates, matchMissions, matchReplacements, logMlFailure, MlServiceError } from "./ml-service-client";
import type { MlMatchingResponse, MlMission, MlWorker } from "./ml-service-types";
import { upcomingPublishedMissionWhere, workerMissionInclude, type WorkerMission } from "./worker-data";
import { expirePendingApplications } from "./application-expiration";

const workerInclude = { workerSkills: { select: { skill: { select: { key: true, name: true } } } }, categoryPreferences: { select: { category: true } }, workExperiences: { select: { title: true, category: true, description: true } }, availabilities: { select: { startAt: true, endAt: true, kind: true } } } as const;
const missionInclude = { requiredSkills: { select: { required: true, skill: { select: { key: true, name: true } } } }, _count: { select: { applications: { where: { status: "ACCEPTED" } } } } } as const;
type WorkerData = Awaited<ReturnType<typeof getWorkerMatchingProfile>>;
type Engagement = { workerId: number; status: string; startAt: Date; endAt: Date };

export type SemanticMatch = { score: number; scoreSemantics: string; commonSkills: string[]; missingSkills: string[]; availabilityCompatible: boolean; relevantExperiences: { title: string; category: string }[]; facts: string[]; geography: { workerCity: string | null; missionCity: string | null; distance: null } };
export type MlAvailability = "ready" | "loading" | "unavailable" | "disabled";
export type RecommendationList<T> = T[] & { mlUnavailable?: boolean; mlStatus?: MlAvailability; excluded?: ReplacementExclusion[] };
export type RecommendationMap = Map<number, ApplicantRecommendation[]> & { mlUnavailable?: boolean; mlStatus?: MlAvailability };
const failureStatus = (error: unknown): MlAvailability => error instanceof MlServiceError && error.kind === "configuration" ? "disabled" : error instanceof MlServiceError && error.kind === "loading" ? "loading" : "unavailable";
export const getWorkerMatchingProfile = cache((workerId: number) => prisma.user.findFirstOrThrow({ where: { id: workerId, role: "TRAVAILLEUR", suspended: false }, include: workerInclude }));
function upcomingPublishedWhere(now = new Date()) { return upcomingPublishedMissionWhere(now); }

function names(value: string | null | undefined) { return (value || "").split(/[,;\n•]+/).map(item => item.trim()).filter(Boolean).slice(0, 100); }
function mlWorker(worker: WorkerData, engagements: Engagement[] = [], optInOverride = false): MlWorker {
  const structuredExperiences = worker.workExperiences.map(item => ({ title: item.title, category: item.category || "", description: item.description || "" }));
  return { id: String(worker.id), city: worker.city || "", suspended: worker.suspended, recommendation_opt_in: worker.recommendationOptIn || optInOverride,
    skills: worker.workerSkills.length ? worker.workerSkills.map(item => item.skill.name) : names(worker.skills), skill_ids: worker.workerSkills.map(item => item.skill.key), preferences: worker.categoryPreferences.map(item => item.category),
    experiences: structuredExperiences.length ? structuredExperiences : worker.experience?.trim() ? [{ title: "Expérience déclarée", category: "", description: worker.experience.slice(0, 4000) }] : [],
    availabilities: worker.availabilities.filter(item => ["AVAILABLE", "UNAVAILABLE"].includes(item.kind)).map(item => ({ start_at: item.startAt.toISOString(), end_at: item.endAt.toISOString(), kind: item.kind as "AVAILABLE" | "UNAVAILABLE" })),
    engagements: engagements.map(item => ({ start_at: item.startAt.toISOString(), end_at: item.endAt.toISOString(), status: item.status })) };
}
function mlMission(mission: { id: number; title: string; description: string; status: string; category: string | null; city: string | null; skills: string | null; date: Date | null; startTime: string | null; endTime: string | null; capacity: number; requiredSkills: { required: boolean; skill: { key: string; name: string } }[]; _count: { applications: number } }): MlMission | null {
  const interval = missionInterval(mission); if (!interval) return null;
  return { id: String(mission.id), title: mission.title, description: mission.description, status: mission.status === "PUBLISHED" ? "PUBLISHED" : "CLOSED", category: mission.category || "", city: mission.city || "", start_at: interval.startAt.toISOString(), end_at: interval.endAt.toISOString(), capacity: mission.capacity, accepted_count: mission._count.applications, required_skills: mission.requiredSkills.length ? mission.requiredSkills.filter(item => item.required).map(item => item.skill.name) : names(mission.skills), required_skill_ids: mission.requiredSkills.filter(item => item.required).map(item => item.skill.key), optional_skills: mission.requiredSkills.filter(item => !item.required).map(item => item.skill.name), optional_skill_ids: mission.requiredSkills.filter(item => !item.required).map(item => item.skill.key) };
}
function semanticMatch(item: MlMatchingResponse["results"][number]): SemanticMatch { const e = item.explanation; return { score: item.similarity_score, scoreSemantics: e.score_semantics, commonSkills: e.common_skills, missingSkills: e.missing_required_skills, availabilityCompatible: e.availability_compatible, relevantExperiences: e.relevant_experiences, facts: e.facts, geography: { workerCity: e.geography.worker_city, missionCity: e.geography.mission_city, distance: null } }; }
async function activeEngagements(workerIds: number[]): Promise<Engagement[]> { if (!workerIds.length) return []; const rows = await prisma.engagement.findMany({ where: { application: { workerId: { in: workerIds } }, status: { notIn: ["CANCELLED", "COMPLETED"] } }, select: { status: true, startAt: true, endAt: true, application: { select: { workerId: true } } } }); return rows.map(row => ({ workerId: row.application.workerId, status: row.status, startAt: row.startAt, endAt: row.endAt })); }

export type RecommendedWorkerMission = WorkerMission & { match: SemanticMatch };
export async function recommendMissionsForWorker(workerId: number, limit = 20): Promise<RecommendationList<RecommendedWorkerMission>> {
  const worker = await getWorkerMatchingProfile(workerId); if (!worker.recommendationOptIn) return [];
  const missions = await prisma.mission.findMany({ where: { ...upcomingPublishedWhere(), applications: { none: { workerId } } }, include: { ...missionInclude, ...workerMissionInclude(workerId) }, orderBy: [{ date: "asc" }, { createdAt: "desc" }], take: 100 });
  const inputs = missions.map(mission => ({ mission, input: mlMission(mission) })).filter((item): item is { mission: typeof missions[number]; input: MlMission } => Boolean(item.input)); if (!inputs.length) return [];
  try { const response = await matchMissions(mlWorker(worker, await activeEngagements([workerId])), inputs.map(item => item.input), limit); const byId = new Map(inputs.map(item => [String(item.mission.id), item.mission])); return response.results.flatMap(item => { const mission = byId.get(item.item_id); return mission ? [{ ...mission, match: semanticMatch(item) }] : []; }); }
  catch (error) { logMlFailure("recommend-missions", error); return Object.assign([], { mlUnavailable: true, mlStatus: failureStatus(error) }); }
}

export async function recommendWorkersForMission(recruiterId: number, missionId: number, limit = 20) {
  const mission = await prisma.mission.findFirst({ where: { id: missionId, recruiterId }, include: missionInclude }); const missionInput = mission && mlMission(mission); if (!mission || !missionInput) return mission ? [] : null;
  if (new Date(missionInput.start_at) <= new Date()) return [];
  const workers = await prisma.user.findMany({ where: { role: "TRAVAILLEUR", suspended: false, recommendationOptIn: true, applications: { none: { missionId } } }, include: workerInclude, take: 100 }); const engagements = await activeEngagements(workers.map(worker => worker.id));
  try { const response = await matchCandidates(missionInput, workers.map(worker => mlWorker(worker, engagements.filter(item => item.workerId === worker.id))), limit); const byId = new Map(workers.map(worker => [String(worker.id), worker])); return response.results.flatMap(item => { const worker = byId.get(item.item_id); return worker ? [{ worker: { id: worker.id, firstName: worker.firstName, name: worker.name, city: worker.city, avatarUrl: worker.avatarUrl }, match: semanticMatch(item) }] : []; }); }
  catch (error) { logMlFailure("recommend-workers", error); return Object.assign([], { mlUnavailable: true, mlStatus: failureStatus(error) }); }
}

export type ApplicantRecommendation = { applicationId: number; match: SemanticMatch; strengths: string[]; missingSkills: string[]; excludedReasons?: string[] };
export type ReplacementRecommendation = { worker: { id: number; firstName: string; name: string; city: string | null; skills: string | null }; applicationId: number | null; existingApplication: boolean; match: SemanticMatch; strengths: string[] };
export type ReplacementExclusion = { worker: ReplacementRecommendation["worker"]; reasons: string[]; commonSkills: string[]; missingSkills: string[] };
export async function recommendApplicantsForMission(recruiterId: number, missionId: number, applicationIds?: number[]) { const result = await recommendApplicantsForMissions(recruiterId, [{ missionId, applicationIds }]); return result.get(missionId) ?? null; }
export async function recommendApplicantsForMissions(recruiterId: number, requests: { missionId: number; applicationIds?: number[] }[]): Promise<RecommendationMap> {
  await expirePendingApplications();
  const missionIds = [...new Set(requests.map(item => item.missionId))], requestedIds = requests.flatMap(item => item.applicationIds ?? []);
  const [missions, applications] = await Promise.all([prisma.mission.findMany({ where: { id: { in: missionIds }, recruiterId }, include: missionInclude }), prisma.application.findMany({ where: { missionId: { in: missionIds }, status: "PENDING", recruitmentOrigin: "CLASSIC", ...(requestedIds.length ? { id: { in: requestedIds } } : {}) }, select: { id: true, missionId: true, worker: { include: workerInclude } } })]);
  const grouped = Object.assign(new Map<number, ApplicantRecommendation[]>(missions.map(mission => [mission.id, []])), { mlUnavailable: false, mlStatus: "ready" as MlAvailability }) as RecommendationMap; const engagements = await activeEngagements(applications.map(item => item.worker.id));
  for (const mission of missions) { const missionInput = mlMission(mission); if (!missionInput) continue; const rows = applications.filter(item => item.missionId === mission.id);
    if (!rows.length) continue;
    if (new Date(missionInput.start_at) <= new Date()) continue;
    try { const response = await matchCandidates(missionInput, rows.map(row => mlWorker(row.worker, engagements.filter(item => item.workerId === row.worker.id), true)), Math.min(rows.length || 1, 20)); const byWorker = new Map(rows.map(row => [String(row.worker.id), row]));
      for (const item of response.results) { const row = byWorker.get(item.item_id); if (row) grouped.get(mission.id)?.push({ applicationId: row.id, match: semanticMatch(item), strengths: item.explanation.common_skills, missingSkills: item.explanation.missing_required_skills }); }
      for (const item of response.excluded) { const row = byWorker.get(item.item_id); if (row) { const workerSkills = new Map(row.worker.workerSkills.map(entry => [entry.skill.key, entry.skill.name])); const required = mission.requiredSkills.filter(entry => entry.required); const commonSkills = required.filter(entry => workerSkills.has(entry.skill.key)).map(entry => entry.skill.name); const missingSkills = required.filter(entry => !workerSkills.has(entry.skill.key)).map(entry => entry.skill.name); grouped.get(mission.id)?.push({ applicationId: row.id, match: { score: -1, scoreSemantics: "excluded by eligibility", commonSkills, missingSkills, availabilityCompatible: !item.reasons.some(reason => ["declared_unavailable", "engagement_schedule_conflict"].includes(reason)), relevantExperiences: [], facts: commonSkills.length ? [`${commonSkills.length} compétence(s) obligatoire(s) correspondent.`] : [], geography: { workerCity: row.worker.city, missionCity: mission.city, distance: null } }, strengths: commonSkills, missingSkills, excludedReasons: item.reasons }); } }
      grouped.get(mission.id)?.sort((a, b) => b.match.score - a.match.score);
    } catch (error) { grouped.mlUnavailable = true; grouped.mlStatus = failureStatus(error); logMlFailure("rank-candidates", error); }
  } return grouped;
}

export async function recommendReplacementCandidates(recruiterId: number, cancelledApplicationId: number, limit = 10): Promise<RecommendationList<ReplacementRecommendation> | null> {
  await expirePendingApplications();
  const cancelled = await prisma.application.findFirst({ where: { id: cancelledApplicationId, status: "CANCELLED", cancelledBy: "WORKER", cancelledFromStatus: "ACCEPTED", mission: { recruiterId } }, select: { workerId: true, mission: { include: missionInclude } } }); if (!cancelled) return null;
  const missionInput = mlMission(cancelled.mission); if (!missionInput) return [];
  const workers = await prisma.user.findMany({ where: { role: "TRAVAILLEUR", suspended: false, id: { not: cancelled.workerId }, OR: [{ recommendationOptIn: true }, { applications: { some: { missionId: cancelled.mission.id, status: "PENDING", recruitmentOrigin: "CLASSIC" } } }], applications: { none: { missionId: cancelled.mission.id, status: { in: ["ACCEPTED", "REJECTED", "CANCELLED", "EXPIRED"] } } }, replacementOffers: { none: { missionId: cancelled.mission.id, status: "PENDING" } } }, include: { ...workerInclude, applications: { where: { missionId: cancelled.mission.id, status: "PENDING", recruitmentOrigin: "CLASSIC" }, select: { id: true } } }, take: 100 }); const engagements = await activeEngagements(workers.map(worker => worker.id));
  try { const response = await matchReplacements(missionInput, workers.map(worker => mlWorker(worker, engagements.filter(item => item.workerId === worker.id), worker.applications.length > 0)), String(cancelled.workerId), limit); const byId = new Map(workers.map(worker => [String(worker.id), worker])); const results = response.results.flatMap(item => { const worker = byId.get(item.item_id); if (!worker) return []; const existing = worker.applications[0]; return [{ worker: { id: worker.id, firstName: worker.firstName, name: worker.name, city: worker.city, skills: worker.workerSkills.map(entry => entry.skill.name).join(", ") || worker.skills }, applicationId: existing?.id ?? null, existingApplication: Boolean(existing), match: semanticMatch(item), strengths: item.explanation.facts }]; }) as RecommendationList<ReplacementRecommendation>;
    results.excluded = response.excluded.flatMap(item => { const worker = byId.get(item.item_id); if (!worker) return []; const required = cancelled.mission.requiredSkills.filter(entry => entry.required); const workerSkillKeys = new Set(worker.workerSkills.map(entry => entry.skill.key)); return [{ worker: { id: worker.id, firstName: worker.firstName, name: worker.name, city: worker.city, skills: worker.workerSkills.map(entry => entry.skill.name).join(", ") || worker.skills }, reasons: item.reasons, commonSkills: required.filter(entry => workerSkillKeys.has(entry.skill.key)).map(entry => entry.skill.name), missingSkills: required.filter(entry => !workerSkillKeys.has(entry.skill.key)).map(entry => entry.skill.name) }]; });
    return results; }
  catch (error) { logMlFailure("replacement-candidates", error); return Object.assign([], { mlUnavailable: true, mlStatus: failureStatus(error) }); }
}
