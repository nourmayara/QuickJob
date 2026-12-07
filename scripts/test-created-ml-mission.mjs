import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();
const title = "Serveur événementiel — Test ML";
const mission = await db.mission.findFirstOrThrow({
  where: { title, recruiter: { firstName: "Ahmed", name: "Ahmed" } },
  include: {
    requiredSkills: { include: { skill: true } },
    applications: { where: { status: "PENDING" }, include: { worker: { include: { workerSkills: { include: { skill: true } }, availabilities: true, workExperiences: true, categoryPreferences: true } } } },
    _count: { select: { applications: { where: { status: "ACCEPTED" } } } },
  },
  orderBy: { id: "desc" },
});
const startAt = new Date("2026-12-02T13:00:00.000Z");
const endAt = new Date("2026-12-02T17:00:00.000Z");
const activeEngagements = await db.engagement.findMany({ where: { application: { workerId: { in: mission.applications.map(item => item.workerId) } }, status: { notIn: ["CANCELLED", "COMPLETED"] }, startAt: { lt: endAt }, endAt: { gt: startAt } }, select: { status: true, startAt: true, endAt: true, application: { select: { workerId: true } } } });
const payload = {
  mission: {
    id: String(mission.id), title: mission.title, description: mission.description, status: "PUBLISHED", category: mission.category ?? "", city: mission.city ?? "",
    start_at: startAt.toISOString(), end_at: endAt.toISOString(), capacity: mission.capacity, accepted_count: mission._count.applications,
    required_skills: mission.requiredSkills.filter(item => item.required).map(item => item.skill.name), required_skill_ids: mission.requiredSkills.filter(item => item.required).map(item => item.skill.key),
    optional_skills: mission.requiredSkills.filter(item => !item.required).map(item => item.skill.name), optional_skill_ids: mission.requiredSkills.filter(item => !item.required).map(item => item.skill.key),
  },
  candidates: mission.applications.map(({ worker }) => ({
    id: String(worker.id), city: worker.city ?? "", suspended: worker.suspended, recommendation_opt_in: true,
    skills: worker.workerSkills.map(item => item.skill.name), skill_ids: worker.workerSkills.map(item => item.skill.key), preferences: worker.categoryPreferences.map(item => item.category),
    experiences: worker.workExperiences.map(item => ({ title: item.title, category: item.category ?? "", description: item.description ?? "" })),
    availabilities: worker.availabilities.filter(item => item.startAt < endAt && item.endAt > startAt).map(item => ({ start_at: item.startAt.toISOString(), end_at: item.endAt.toISOString(), kind: item.kind })),
    engagements: activeEngagements.filter(item => item.application.workerId === worker.id).map(item => ({ start_at: item.startAt.toISOString(), end_at: item.endAt.toISOString(), status: item.status })),
  })),
  top_k: 20,
};
const url = (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const response = await fetch(`${url}/api/v1/matching/candidates`, { method: "POST", headers: { "Content-Type": "application/json", "X-Internal-API-Key": process.env.ML_INTERNAL_API_KEY || "" }, body: JSON.stringify(payload) });
if (!response.ok) throw new Error(`FastAPI ${response.status}: ${await response.text()}`);
const matching = await response.json();
const names = new Map(mission.applications.map(item => [String(item.worker.id), `${item.worker.firstName} ${item.worker.name}`]));
console.log(JSON.stringify({ missionId: mission.id, results: matching.results.map(item => ({ name: names.get(item.item_id), score: item.similarity_score, commonSkills: item.explanation.common_skills, missingSkills: item.explanation.missing_required_skills, availabilityCompatible: item.explanation.availability_compatible })), excluded: matching.excluded.map(item => ({ name: names.get(item.item_id), reasons: item.reasons })) }, null, 2));
await db.$disconnect();
