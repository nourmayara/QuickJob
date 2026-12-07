import Link from "next/link";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { requirePageRole } from "@/lib/authorization";
import { pageNumber } from "@/lib/recruiter-data";
import { Badge, EmptyState, PageHeading, formatDate } from "@/components/recruiter/ui";
import { expirePendingApplications } from "@/lib/application-expiration";
import DashboardStat from "@/components/DashboardStat";
import Icon from "@/components/recruiter/Icon";

const statuses = ["PENDING", "ACCEPTED", "REJECTED", "CANCELLED", "EXPIRED"] as const;
const statusLabels = { PENDING: "En attente", ACCEPTED: "Acceptées", REJECTED: "Refusées", CANCELLED: "Retirées", EXPIRED: "Expirées" } as const;

export default async function WorkerApplications({ searchParams }: { searchParams: Promise<{ page?: string; status?: string; q?: string }> }) {
  const user = await requirePageRole(["TRAVAILLEUR"]);
  await expirePendingApplications();
  const params = await searchParams, page = pageNumber(params.page);
  const status = statuses.includes(params.status as (typeof statuses)[number]) ? params.status : "";
  const q = params.q?.trim().slice(0, 80) ?? "";
  const baseWhere: Prisma.ApplicationWhereInput = { workerId: user.id, recruitmentOrigin: "CLASSIC" };
  const where: Prisma.ApplicationWhereInput = { ...baseWhere, ...(status ? { status } : {}), ...(q ? { OR: [{ mission: { title: { contains: q } } }, { mission: { city: { contains: q } } }, { mission: { recruiter: { OR: [{ firstName: { contains: q } }, { name: { contains: q } }] } } }] } : {}) };
  const [rows, count, grouped, replacementCount] = await Promise.all([
    prisma.application.findMany({ where, include: { mission: { select: { title: true, date: true, city: true, pay: true, recruiter: { select: { firstName: true, name: true } } } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 20, skip: (page - 1) * 20 }),
    prisma.application.count({ where }), prisma.application.groupBy({ by: ["status"], where: baseWhere, _count: { _all: true } }),
    prisma.application.count({ where: { workerId: user.id, recruitmentOrigin: "REPLACEMENT" } }),
  ]);
  const counts = Object.fromEntries(grouped.map(item => [item.status, item._count._all]));
  const query = new URLSearchParams(); if (status) query.set("status", status); if (q) query.set("q", q);
  const pageHref = (next: number) => { const value = new URLSearchParams(query); value.set("page", String(next)); return `?${value}`; };
  const stats = [
    ["En attente", counts.PENDING ?? 0, "pending", "clock", "Réponses à venir"], ["Acceptées", counts.ACCEPTED ?? 0, "accepted", "check", "Missions confirmées"],
    ["Refusées", counts.REJECTED ?? 0, "rejected", "close", "Historique conservé"], ["Retirées ou expirées", (counts.CANCELLED ?? 0) + (counts.EXPIRED ?? 0), "closed", "document", "Démarches clôturées"],
  ] as const;
  return <div className="wk-applications-page">
    <PageHeading eyebrow="GARDEZ LE FIL DE VOS DÉMARCHES" title="Mes candidatures" description="Pilotez vos candidatures, suivez les réponses et retrouvez chaque mission en un coup d’œil." />
    <div className="rq-stats wk-application-stats">{stats.map(([label, value, metric, icon, description]) => <DashboardStat key={metric} label={label} value={value} rawValue={value} metric={metric} icon={icon} description={description} />)}</div>
    <section className="wk-application-card">
      <header className="wk-application-card-head"><div><span className="wk-aurora-kicker">CANDIDATURES CLASSIQUES</span><h2>{count} résultat{count > 1 ? "s" : ""}</h2><p>Triés de la plus récente à la plus ancienne.</p></div>{replacementCount > 0 && <Link className="rq-button wk-replacement-link" href="/dashboard/travailleur/invitations-remplacement"><Icon name="handshake" size={17} />Invitations de remplacement <b>{replacementCount}</b></Link>}</header>
      <form className="wk-application-filters" method="GET"><label><span>Rechercher</span><div><Icon name="search" size={17} /><input type="search" name="q" defaultValue={q} placeholder="Mission, recruteur ou ville" /></div></label><label><span>Statut</span><select name="status" defaultValue={status}><option value="">Tous les statuts</option>{statuses.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}</select></label><button className="rq-button rq-primary" type="submit">Appliquer</button>{(q || status) && <Link className="rq-button" href="/dashboard/travailleur/candidatures">Effacer</Link>}</form>
      {rows.length ? <div className="rq-table-scroll wk-application-table"><table className="rq-table"><thead><tr><th>Mission</th><th>Recruteur</th><th>Date et lieu</th><th>Rémunération</th><th>Candidature</th><th>Action</th></tr></thead><tbody>{rows.map(a => <tr key={a.id}><td data-label="Mission"><strong>{a.mission.title}</strong><small>Envoyée le {formatDate(a.createdAt)}</small></td><td data-label="Recruteur"><span className="wk-recruiter-cell"><i>{`${a.mission.recruiter.firstName?.[0] ?? ""}${a.mission.recruiter.name?.[0] ?? ""}`}</i><span>{`${a.mission.recruiter.firstName} ${a.mission.recruiter.name}`.trim()}</span></span></td><td data-label="Date et lieu"><strong>{formatDate(a.mission.date)}</strong><small>{a.mission.city || "Lieu à préciser"}</small></td><td data-label="Rémunération"><strong className="wk-application-pay">{a.mission.pay == null ? "À préciser" : `${a.mission.pay.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} TND`}</strong></td><td data-label="Statut"><Badge status={a.status} application /></td><td data-label="Action"><Link href={`/dashboard/travailleur/candidatures/${a.id}`} className="rq-button wk-follow-button">Voir le suivi <Icon name="arrow" size={14} /></Link></td></tr>)}</tbody></table></div> : <EmptyState icon="briefcase" title={q || status ? "Aucune candidature ne correspond" : "Votre prochaine aventure commence ici"} action={<Link href="/dashboard/travailleur/missions" className="rq-button rq-primary">Trouver une mission</Link>}>{q || status ? "Modifiez vos filtres pour afficher d’autres candidatures." : "Explorez les missions publiées et envoyez votre première candidature."}</EmptyState>}
      {count > 20 && <div className="rq-pagination">{page > 1 ? <Link href={pageHref(page - 1)} className="rq-button">Précédent</Link> : <span />}<span>Page {page} / {Math.ceil(count / 20)}</span>{page * 20 < count && <Link href={pageHref(page + 1)} className="rq-button">Suivant</Link>}</div>}
    </section>
  </div>;
}
