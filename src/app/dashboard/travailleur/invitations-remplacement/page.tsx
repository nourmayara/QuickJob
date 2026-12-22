import Link from "next/link";
import prisma from "@/lib/prisma";
import { requirePageRole } from "@/lib/authorization";
import { expirePendingApplications } from "@/lib/application-expiration";
import { EmptyState, PageHeading, formatDate } from "@/components/recruiter/ui";
import SoftIcon from "@/components/SoftIcon";
import ReplacementInvitationActions from "@/components/worker/ReplacementInvitationActions";
import ReplacementInvitationRefresh from "@/components/worker/ReplacementInvitationRefresh";
import "./replacement-invitations.css";

const labels: Record<string, string> = { PENDING: "En attente de réponse", ACCEPTED: "Acceptée", DECLINED: "Refusée", EXPIRED: "Expirée", CANCELLED: "Fermée" };
const dateTime = (value: Date) => value.toLocaleString("fr-FR", { timeZone: "Africa/Tunis", dateStyle: "medium", timeStyle: "short" });

export default async function WorkerReplacementInvitations() {
  const user = await requirePageRole(["TRAVAILLEUR"]);
  await expirePendingApplications();
  const offers = await prisma.replacementOffer.findMany({ where: { workerId: user.id }, select: { id: true, status: true, createdAt: true, expiresAt: true, respondedAt: true, applicationId: true, mission: { select: { id: true, title: true, description: true, date: true, startTime: true, endTime: true, city: true, address: true, pay: true, status: true, recruiter: { select: { firstName: true, name: true, companyName: true } } } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const activeOffers = offers.filter(offer => offer.status === "PENDING");
  const historyOffers = offers.filter(offer => offer.status !== "PENDING");

  const invitationCard = (offer: (typeof offers)[number]) => {
    const recruiter = offer.mission.recruiter.companyName || `${offer.mission.recruiter.firstName} ${offer.mission.recruiter.name}`.trim();
    return <article className={`wkr-card wkr-${offer.status.toLowerCase()}`} key={offer.id}>
      <header className="wkr-card-header"><div className="wkr-card-title"><span>Invitation directe</span><h3>{offer.mission.title}</h3><p>Proposée par <strong>{recruiter}</strong> · {dateTime(offer.createdAt)}</p></div><span className="wkr-status">{labels[offer.status] || offer.status}</span></header>
      <p className="wkr-description">{offer.mission.description}</p>
      <dl className="wkr-details">
        <div><SoftIcon name="calendar" size={17}/><span><dt>Date</dt><dd>{formatDate(offer.mission.date)}</dd></span></div>
        <div><SoftIcon name="clock" size={17}/><span><dt>Horaires</dt><dd>{offer.mission.startTime || "—"} – {offer.mission.endTime || "—"}</dd></span></div>
        <div><SoftIcon name="pin" size={17}/><span><dt>Localisation</dt><dd>{[offer.mission.address, offer.mission.city].filter(Boolean).join(", ") || "À préciser"}</dd></span></div>
        <div className="wkr-pay"><SoftIcon name="briefcase" tone="yellow" size={17}/><span><dt>Rémunération</dt><dd>{offer.mission.pay === null ? "À préciser" : `${offer.mission.pay.toLocaleString("fr-TN")} TND`}</dd></span></div>
        <div className="wkr-deadline"><SoftIcon name="clock" tone="yellow" size={17}/><span><dt>Échéance de réponse</dt><dd>{dateTime(offer.expiresAt)}</dd></span></div>
      </dl>
      {offer.status === "PENDING" ? <div className="wkr-card-footer"><div className="wkr-confirmation-note"><SoftIcon name="shield" tone="yellow" size={18}/><p><strong>Acceptation définitive</strong><span>Accès immédiat aux contrats électroniques.</span></p></div><ReplacementInvitationActions offerId={offer.id}/></div> : <div className="wkr-followup">{offer.status === "ACCEPTED" ? <><div><strong>Prochaines étapes</strong><span>Contrats · Check-in · Check-out · Paiement</span></div><Link className="rq-button rq-primary" href="/dashboard/travailleur/finance">Voir mes contrats</Link></> : <p>{offer.status === "DECLINED" ? "Vous avez refusé cette invitation." : offer.status === "EXPIRED" ? "L’échéance est dépassée : aucune action n’est possible." : "Cette invitation a été fermée car la mission n’est plus disponible."}</p>}</div>}
    </article>;
  };

  return <div className="wkr-page"><ReplacementInvitationRefresh/>
    <section className="wkr-hero"><PageHeading eyebrow="INVITATIONS DIRECTES" title="Invitations de remplacement" description="Gérez les propositions directes des recruteurs et répondez avant leur échéance." action={<Link className="rq-button" href="/dashboard/travailleur/candidatures">Mes candidatures</Link>}/><div className="wkr-counter"><SoftIcon name="mail" size={24}/><span><strong>{activeOffers.length}</strong><small>invitation{activeOffers.length > 1 ? "s" : ""} active{activeOffers.length > 1 ? "s" : ""}</small></span></div></section>
    <section className="wkr-section" aria-labelledby="active-invitations"><header className="wkr-section-heading"><div><SoftIcon name="bell" tone="yellow" size={19}/><div><h2 id="active-invitations">Invitations actives</h2><p>Répondez avant la date limite indiquée.</p></div></div><span className="wkr-section-count">{activeOffers.length}</span></header>{activeOffers.length ? <div className="wkr-list">{activeOffers.map(invitationCard)}</div> : <EmptyState icon="mail" title="Aucune invitation active">Les nouvelles propositions apparaîtront ici.</EmptyState>}</section>
    {historyOffers.length > 0 && <section className="wkr-section wkr-history" aria-labelledby="invitation-history"><header className="wkr-section-heading"><div><SoftIcon name="clock" size={19}/><div><h2 id="invitation-history">Historique</h2><p>Invitations acceptées, refusées, expirées ou fermées.</p></div></div><span className="wkr-section-count">{historyOffers.length}</span></header><div className="wkr-list">{historyOffers.map(invitationCard)}</div></section>}
  </div>;
}
