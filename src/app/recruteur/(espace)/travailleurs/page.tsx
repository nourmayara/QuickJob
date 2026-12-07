import Link from "next/link";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePageRole } from "@/lib/authorization";
import { missionInterval } from "@/lib/schedule-time";
import { missionStatuses } from "@/lib/recruiter-validation";
import { pageNumber, workerSelect } from "@/lib/recruiter-data";
import AutoFilterForm from "@/components/filters/AutoFilterForm";
import Icon from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import { Avatar, Badge, EmptyState, PageHeading, Panel, formatDate } from "@/components/recruiter/ui";
import "./selected-workers.css";
import { reputationForUsers } from "@/lib/review-service";
import RatingSummary from "@/components/reviews/RatingSummary";

type Params = Promise<{ page?: string; q?: string; mission?: string; date?: string; status?: string }>;
const PAGE_SIZE = 20;
const inactiveUpcoming = new Set(["CANCELLED", "COMPLETED", "MODERATED"]);

function pageHref(values: Record<string, string>, page: number) {
  const params = new URLSearchParams(values);
  if (page > 1) params.set("page", String(page));
  else params.delete("page");
  return `/recruteur/travailleurs${params.size ? `?${params}` : ""}`;
}

export default async function SelectedWorkersPage({ searchParams }: { searchParams: Params }) {
  const user = await requirePageRole(["RECRUTEUR"]);
  const input = await searchParams;
  const page = pageNumber(input.page);
  const q = input.q?.trim() || "";
  const missionId = /^\d+$/.test(input.mission || "") ? Number(input.mission) : undefined;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(input.date || "") ? input.date : undefined;
  const status = input.status && input.status in missionStatuses ? input.status : undefined;
  const baseWhere: Prisma.ApplicationWhereInput = { status: "ACCEPTED", mission: { recruiterId: user.id } };
  const where: Prisma.ApplicationWhereInput = {
    ...baseWhere,
    ...(q ? { OR: [
      { worker: { firstName: { contains: q } } },
      { worker: { name: { contains: q } } },
      { mission: { title: { contains: q } } },
    ] } : {}),
    mission: {
      recruiterId: user.id,
      ...(missionId ? { id: missionId } : {}),
      ...(status ? { status } : {}),
      ...(date ? { date: { gte: new Date(`${date}T00:00:00.000Z`), lt: new Date(new Date(`${date}T00:00:00.000Z`).getTime() + 86_400_000) } } : {}),
    },
  };
  const missionSelect = { id: true, title: true, date: true, startTime: true, endTime: true, status: true } as const;
  const [summaryRows, rows, count, missionOptions] = await Promise.all([
    prisma.application.findMany({ where: baseWhere, select: { recruitmentOrigin: true, mission: { select: missionSelect } } }),
    prisma.application.findMany({ where, include: { worker: { select: workerSelect }, mission: { select: missionSelect } }, orderBy: [{ mission: { date: "desc" } }, { mission: { startTime: "desc" } }, { createdAt: "desc" }, { id: "desc" }], take: PAGE_SIZE, skip: (page - 1) * PAGE_SIZE }),
    prisma.application.count({ where }),
    prisma.mission.findMany({ where: { recruiterId: user.id, applications: { some: { status: "ACCEPTED" } } }, select: { id: true, title: true }, orderBy: [{ date: "desc" }, { id: "desc" }] }),
  ]);
  const now = new Date();
  const upcomingIds = new Set<number>();
  const completedIds = new Set<number>();
  const availableStatuses = new Set<string>();
  let replacements = 0;
  for (const selection of summaryRows) {
    availableStatuses.add(selection.mission.status);
    if (selection.recruitmentOrigin === "REPLACEMENT") replacements++;
    const interval = missionInterval(selection.mission);
    if (interval && interval.startAt > now && !inactiveUpcoming.has(selection.mission.status)) upcomingIds.add(selection.mission.id);
    if (selection.mission.status === "COMPLETED") completedIds.add(selection.mission.id);
  }
  const filters = Object.fromEntries(Object.entries({ q, mission: input.mission || "", date: date || "", status: status || "" }).filter(([, value]) => value));
  const pages = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const reputations = await reputationForUsers(rows.map(row => row.workerId));

  return <div className="rqs-page">
    <PageHeading eyebrow="VOTRE ÉQUIPE" title="Travailleurs sélectionnés" description="Consultez les talents retenus pour vos missions et identifiez immédiatement les recrutements par remplacement." action={<SoftIcon name="check" size={28} className="rqs-heading-mark" />} />
    <section className="rqs-stats" aria-label="Indicateurs des sélections">
      <article className="rqs-stat"><SoftIcon name="people" size={23} /><div><strong>{summaryRows.length}</strong><span>Total des sélections</span></div></article>
      <article className="rqs-stat rqs-stat-upcoming"><SoftIcon name="calendar" size={23} /><div><strong>{upcomingIds.size}</strong><span>Missions à venir</span></div></article>
      <article className="rqs-stat rqs-stat-completed"><SoftIcon name="check" size={23} tone="navy" /><div><strong>{completedIds.size}</strong><span>Missions terminées</span></div></article>
      <article className="rqs-stat rqs-stat-replacement"><SoftIcon name="handshake" size={23} tone="yellow" /><div><strong>{replacements}</strong><span>Remplacements confirmés</span></div></article>
    </section>
    <Panel className="rqs-directory" title={`${count} sélection${count > 1 ? "s" : ""}`} description="Une candidature acceptée correspond à une place attribuée.">
      <AutoFilterForm resetHref="/recruteur/travailleurs" className="rqs-filters" ariaLabel="Rechercher et filtrer les travailleurs sélectionnés" resultCount={count} resultNoun="sélection">
        <label className="rqs-search"><span className="sr-only">Rechercher</span><Icon name="search" size={18} /><input type="search" name="q" defaultValue={q} placeholder="Rechercher un travailleur ou une mission…" /></label>
        <label><span>Mission</span><select name="mission" defaultValue={missionId ? String(missionId) : ""}><option value="">Toutes les missions</option>{missionOptions.map(m => <option key={m.id} value={m.id}>{m.title}</option>)}</select></label>
        <label><span>Date</span><input type="date" name="date" defaultValue={date || ""} /></label>
        <label><span>Statut</span><select name="status" defaultValue={status || ""}><option value="">Tous les statuts</option>{Object.entries(missionStatuses).filter(([key]) => availableStatuses.has(key)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      </AutoFilterForm>
      {rows.length ? <div className="rq-table-scroll rqs-table-wrap"><table className="rq-table rqs-table"><thead><tr><th>Travailleur</th><th>Mission</th><th>Date</th><th>Sélection</th><th>Statut de la mission</th><th>Action</th></tr></thead><tbody>{rows.map(application => {
        const name = `${application.worker.firstName} ${application.worker.name}`;
        const replacement = application.recruitmentOrigin === "REPLACEMENT";
        return <tr key={application.id}>
          <td data-label="Travailleur"><div className="rq-person rqs-person"><Avatar name={name} /><div><strong>{name}</strong><RatingSummary compact {...(reputations.get(application.workerId) || { average: null, count: 0 })} /><small>Travailleur sélectionné</small></div></div></td>
          <td data-label="Mission"><div className="rqs-mission"><SoftIcon name="briefcase" size={16} variant="glass" /><strong>{application.mission.title}</strong></div></td>
          <td data-label="Date"><span className="rqs-date"><Icon name="calendar" size={16} />{formatDate(application.mission.date)}</span></td>
          <td data-label="Sélection"><div className="rqs-selection"><Badge status="ACCEPTED" application />{replacement ? <span className="rqs-origin rqs-origin-replacement"><Icon name="handshake" size={14} />Recruté par remplacement</span> : <span className="rqs-origin"><Icon name="document" size={14} />Candidature classique</span>}</div></td>
          <td data-label="Statut de la mission"><Badge status={application.mission.status} /></td>
          <td data-label="Action"><Link className="rqs-detail-button" href={`/recruteur/candidatures/${application.id}`} aria-label={`Voir le détail de ${name}`}><Icon name="eye" size={17} /><span>Voir le détail</span></Link></td>
        </tr>;
      })}</tbody></table></div> : <EmptyState icon="people" title="Aucune sélection à afficher">{Object.keys(filters).length ? "Aucun travailleur sélectionné ne correspond à ces filtres." : "Acceptez des candidatures pour retrouver ici les travailleurs sélectionnés et leurs missions."}</EmptyState>}
    </Panel>
    {pages > 1 && <nav className="rq-pagination" aria-label="Pagination des sélections">{page > 1 ? <Link className="rq-button" href={pageHref(filters, page - 1)}>Précédent</Link> : <span />}<span>Page {Math.min(page, pages)} / {pages}</span>{page < pages ? <Link className="rq-button" href={pageHref(filters, page + 1)}>Suivant</Link> : <span />}</nav>}
    <div className="rq-notice rqs-notice">Après une mission terminée, ouvrez le détail de la sélection pour évaluer le travailleur.</div>
  </div>;
}
