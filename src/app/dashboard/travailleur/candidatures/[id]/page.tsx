import ApplicationCollaboration from "@/components/communication/ApplicationCollaboration";
import ConfirmAction from "@/components/recruiter/ConfirmAction";
import RefreshStatus from "@/components/worker/RefreshStatus";
import Link from "next/link";
import { notFound } from "next/navigation";
import prisma from "@/lib/prisma";
import { requirePageRole } from "@/lib/authorization";
import { Badge, PageHeading, Panel, formatDate } from "@/components/recruiter/ui";
import { expirePendingApplications } from "@/lib/application-expiration";
import BackButton from "@/components/ui/BackButton";
import Icon from "@/components/recruiter/Icon";

export default async function WorkerApplicationDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePageRole(["TRAVAILLEUR"]), id = Number((await params).id);
  await expirePendingApplications();
  if (!Number.isSafeInteger(id) || id <= 0) notFound();
  const a = await prisma.application.findFirst({ where: { id, workerId: user.id }, include: { mission: { select: { id: true, title: true, status: true, date: true, city: true, pay: true, startTime: true, endTime: true, recruiter: { select: { firstName: true, name: true } } } } } });
  if (!a) notFound();
  const replacement = a.recruitmentOrigin === "REPLACEMENT";
  const messages: Record<string, string> = { CANCELLED: "Vous avez retiré votre candidature. Elle reste dans votre historique.", PENDING: "Votre candidature a été enregistrée et est en attente de réponse du recruteur.", ACCEPTED: replacement ? "Votre acceptation de l’invitation a directement confirmé votre sélection." : "Le recruteur a accepté votre candidature.", REJECTED: "Le recruteur n’a pas retenu votre candidature." };
  const terminal = ["REJECTED", "CANCELLED", "EXPIRED"].includes(a.status);
  const accepted = a.status === "ACCEPTED";
  const completed = a.mission.status === "COMPLETED";
  const steps = [{ label: "Candidature envoyée", date: formatDate(a.createdAt), done: true, current: a.status === "PENDING" }, { label: accepted || completed ? "Candidature acceptée" : terminal ? "Décision reçue" : "Décision du recruteur", date: terminal || accepted ? statusLabels(a.status) : "En attente", done: terminal || accepted, current: terminal || accepted && !completed }, { label: "Mission réalisée", date: completed ? formatDate(a.mission.date) : "À venir", done: completed, current: completed }];
  return <div className="wk-application-detail"><BackButton fallback={replacement ? "/dashboard/travailleur/invitations-remplacement" : "/dashboard/travailleur/candidatures"} /><PageHeading eyebrow={replacement ? `REMPLACEMENT #${a.id}` : `CANDIDATURE #${a.id}`} title={a.mission.title} description={replacement ? `Recruté par remplacement le ${formatDate(a.createdAt)}` : `Envoyée le ${formatDate(a.createdAt)}`} action={<div className="wk-refresh"><Badge status={a.status} application /><RefreshStatus /></div>} />{replacement && <p className="wk-replacement-origin">Recruté par remplacement · sélection confirmée directement après votre acceptation</p>}<Panel title={replacement ? "Suivi de ma mission de remplacement" : "Suivi de ma candidature"} className="wk-tracking-panel"><div className="wk-tracking-layout"><ol className="wk-application-timeline">{steps.map((step, index) => <li key={step.label} data-state={step.current ? "current" : step.done ? "done" : "future"}><span>{step.done ? <Icon name="check" size={15} /> : index + 1}</span><div><strong>{step.label}</strong><small>{step.date}</small></div></li>)}</ol><p className="wk-tracking-notice">{messages[a.status] || "Consultez le statut de votre sélection."}</p><dl className="wk-tracking-facts"><div><dt><Icon name="calendar" size={16} />Date et horaire</dt><dd>{formatDate(a.mission.date)}<small>{a.mission.startTime && a.mission.endTime ? `${a.mission.startTime}–${a.mission.endTime}` : "Horaires à préciser"}</small></dd></div><div><dt><Icon name="pin" size={16} />Lieu</dt><dd>{a.mission.city || "À préciser"}</dd></div><div><dt><Icon name="user" size={16} />Recruteur</dt><dd>{`${a.mission.recruiter.firstName} ${a.mission.recruiter.name}`.trim()}</dd></div><div><dt><Icon name="briefcase" size={16} />Rémunération</dt><dd>{a.mission.pay == null ? "À préciser" : `${a.mission.pay.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} TND`}</dd></div></dl>{!replacement && <div className="wk-candidate-message"><h3>Votre message au recruteur</h3><p>{a.message || "Aucun message ajouté à cette candidature."}</p></div>}<div className="rq-detail-actions">{["PENDING", "ACCEPTED"].includes(a.status) && !replacement && ["PUBLISHED", "FULL", "CLOSED"].includes(a.mission.status) && <ConfirmAction danger endpoint={`/api/applications/${a.id}`} data={{ status: "CANCELLED" }} label="Retirer ma candidature" title="Retirer cette candidature ?" description="Votre candidature restera dans votre historique." />}{replacement && <Link className="rq-button rq-primary" href="/dashboard/travailleur/finance">Contrats et étapes de mission</Link>}{a.mission.status !== "MODERATED" && <Link className="rq-button" href={`/dashboard/travailleur/missions/${a.missionId}`}>Revoir la mission</Link>}</div></div></Panel><ApplicationCollaboration applicationId={a.id} user={user} accepted={accepted} /></div>;
}

function statusLabels(status: string) { return ({ ACCEPTED: "Acceptée", REJECTED: "Refusée", CANCELLED: "Retirée", EXPIRED: "Expirée" } as Record<string, string>)[status] ?? status; }
