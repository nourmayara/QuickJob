import Link from "next/link";
import { notFound } from "next/navigation";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePageRole } from "@/lib/authorization";
import { pageNumber, workerSelect } from "@/lib/recruiter-data";
import { applicationStatuses } from "@/lib/recruiter-validation";
import { Avatar, Badge, EmptyState, PageHeading, Panel, formatDate } from "@/components/recruiter/ui";
import CandidateRecommendations from "@/components/recruiter/CandidateRecommendations";
import { recommendApplicantsForMissions } from "@/lib/matching-service";
import AutoFilterForm from "@/components/filters/AutoFilterForm";
import { expirePendingApplications } from "@/lib/application-expiration";
import MlRecoveryRefresh from "@/components/MlRecoveryRefresh";
import { reputationForUsers } from "@/lib/review-service";
import RatingSummary from "@/components/reviews/RatingSummary";

export default async function ApplicationsPage({ searchParams }: { searchParams: Promise<{ status?: string; mission?: string; page?: string; sort?: string }> }) {
  const user = await requirePageRole(["RECRUTEUR"]); await expirePendingApplications(); const params = await searchParams;
  const status = params.status && params.status in applicationStatuses ? params.status : "", missionId = params.mission ? Number(params.mission) : undefined, sortByAi = params.sort === "ai";
  if (missionId !== undefined && (!Number.isSafeInteger(missionId) || missionId < 1 || !await prisma.mission.findFirst({ where: { id: missionId, recruiterId: user.id }, select: { id: true } }))) notFound();
  const where: Prisma.ApplicationWhereInput = { recruitmentOrigin: "CLASSIC", mission: { recruiterId: user.id }, ...(status ? { status } : {}), ...(missionId ? { missionId } : {}) }; const page = pageNumber(params.page);
  const [applications, count, missions] = await Promise.all([
    prisma.application.findMany({ where, include: { worker: { select: { ...workerSelect, workerSkills: { select: { skill: { select: { name: true } } } } } }, mission: { select: { id: true, title: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20 }),
    prisma.application.count({ where }), prisma.mission.findMany({ where: { recruiterId: user.id }, select: { id: true, title: true }, orderBy: [{ date: "desc" }, { startTime: "desc" }, { createdAt: "desc" }] }),
  ]);
  for (const application of applications) { const skills = application.worker.workerSkills.map(entry => entry.skill.name); if (skills.length) application.worker.skills = skills.join(", "); }
  const groups = new Map<number, typeof applications>(); for (const application of applications) groups.set(application.missionId, [...(groups.get(application.missionId) ?? []), application]);
  const pendingGroups = [...groups].map(([id, rows]) => ({ missionId: id, applicationIds: rows.filter(row => row.status === "PENDING").map(row => row.id) })).filter(group => group.applicationIds.length);
  const [recommendations, reputations] = await Promise.all([recommendApplicantsForMissions(user.id, pendingGroups), reputationForUsers(applications.map(application => application.workerId))]);
  if (sortByAi) for (const [id, rows] of groups) { const scores = new Map((recommendations.get(id) ?? []).map(item => [item.applicationId, item.match.score])); rows.sort((a, b) => (scores.get(b.id) ?? -1) - (scores.get(a.id) ?? -1) || b.createdAt.getTime() - a.createdAt.getTime()); }
  const href = (p: number) => `/recruteur/candidatures?${new URLSearchParams({ status, ...(missionId ? { mission: String(missionId) } : {}), ...(sortByAi ? { sort: "ai" } : {}), page: String(p) })}`;
  return <><PageHeading eyebrow="CONSTITUEZ VOTRE ÉQUIPE" title="Candidatures" description="Découvrez les talents intéressés et sélectionnez les profils adaptés à vos missions." />
    <AutoFilterForm key={JSON.stringify({ missionId, status, sortByAi })} resetHref="/recruteur/candidatures" ariaLabel="Filtrer les candidatures"><label className="qj-filter-field"><span>Mission</span><select name="mission" defaultValue={missionId ?? ""}><option value="">Toutes mes missions</option>{missions.map(mission => <option key={mission.id} value={mission.id}>{mission.title}</option>)}</select></label><label className="qj-filter-field"><span>Statut</span><select name="status" defaultValue={status}><option value="">Tous les statuts</option>{Object.entries(applicationStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className="qj-filter-field"><span>Ordre</span><select name="sort" defaultValue={sortByAi ? "ai" : "recent"}><option value="recent">Plus récentes</option><option value="ai">Classement intelligent</option></select></label></AutoFilterForm>
    <p className="rq-subtle" style={{ marginBottom: 16 }}>{count} candidature{count > 1 ? "s" : ""}</p><MlRecoveryRefresh active={pendingGroups.length > 0 && Boolean(recommendations.mlUnavailable) && recommendations.mlStatus !== "disabled"} />
    {pendingGroups.length > 0 && recommendations.mlUnavailable && <p className="rq-notice">{recommendations.mlStatus === "disabled" ? "Le classement intelligent n'est pas activé. Toutes les candidatures restent consultables dans leur ordre classique." : "Le classement intelligent est temporairement indisponible. Toutes les candidatures restent consultables."}</p>}
    {applications.length ? [...groups].map(([id, rows]) => { const byApplication = new Map((recommendations.get(id) ?? []).map(item => [item.applicationId, item])); const ranked = (recommendations.get(id) ?? []).map(recommendation => { const application = rows.find(row => row.id === recommendation.applicationId)!; return { id: application.id, firstName: application.worker.firstName, name: application.worker.name, city: application.worker.city, status: application.status, recommendation }; }); return <Panel key={id} title={rows[0].mission.title} action={<Link className="rq-link" href={`/recruteur/missions/${id}`}>Voir la mission</Link>}><CandidateRecommendations candidates={ranked} /><div className="rq-table-scroll"><table className="rq-table"><thead><tr><th>Travailleur</th><th>Compétences</th>{sortByAi && <th>Classement ML</th>}<th>Date</th><th>Statut</th><th>Action</th></tr></thead><tbody>{rows.map(application => { const score = byApplication.get(application.id)?.match.score, reputation = reputations.get(application.workerId) || { average: null, count: 0 }; return <tr key={application.id}><td><div className="rq-person"><Avatar name={`${application.worker.firstName} ${application.worker.name}`} /><div><strong>{application.worker.firstName} {application.worker.name}</strong><RatingSummary compact {...reputation} /></div></div></td><td>{application.worker.skills || "Non renseignées"}</td>{sortByAi && <td><span className="rq-ai-table-score">{score === undefined ? "Non classé" : score < 0 ? "Inéligible" : score.toFixed(2)}</span></td>}<td>{formatDate(application.createdAt)}</td><td><Badge status={application.status} application /></td><td><Link className="rq-link" href={`/recruteur/candidatures/${application.id}`}>Voir le profil et décider</Link></td></tr>; })}</tbody></table></div></Panel>; }) : <Panel title="Candidatures reçues"><EmptyState icon="people" title="Aucune candidature à afficher">Les candidatures à vos missions apparaîtront ici.</EmptyState></Panel>}
    {count > 20 && <div className="rq-pagination">{page > 1 ? <Link className="rq-button" href={href(page - 1)}>Précédent</Link> : <span />}<span>Page {page} / {Math.ceil(count / 20)}</span>{page * 20 < count && <Link className="rq-button" href={href(page + 1)}>Suivant</Link>}</div>}
  </>;
}
