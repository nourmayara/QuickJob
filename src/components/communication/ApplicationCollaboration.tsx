import Link from "next/link";
import { reviewData } from "@/lib/review-service";
import type { CommunicationActor } from "@/lib/communication-service";
import { WorkerError } from "@/lib/worker-service";
import { Panel } from "@/components/recruiter/ui";
import RatingSummary from "@/components/reviews/RatingSummary";
import ReportForm from "@/components/ReportForm";
import ReviewForm from "./ReviewForm";
import "./communication.css";
const date = (value: Date | null) => value?.toLocaleString("fr-FR", { timeZone: "Africa/Tunis", dateStyle: "medium", timeStyle: "short" });
function ReviewCard({ label, review, report = false }: { label: string; review: NonNullable<Awaited<ReturnType<typeof reviewData>>["own"]>; report?: boolean }) { return <div className="qj-review-card"><header><strong>{label} · {review.rating} / 5</strong><time>{date(review.publishedAt || review.updatedAt)}</time></header><p>{review.comment}</p><footer><span className={`qj-review-status ${review.publishedAt ? "is-published" : ""}`}>{review.hiddenAt ? "Masqué par la modération" : review.publishedAt ? "Publié" : "En attente de publication"}</span>{report && <ReportForm reviewId={review.id} compact />}</footer></div>; }
export default async function ApplicationCollaboration({ applicationId, user, accepted }: { applicationId: number; user: CommunicationActor; accepted: boolean }) {
  if (!accepted) return null; let data: Awaited<ReturnType<typeof reviewData>>; try { data = await reviewData(user, applicationId); } catch (error) { if (error instanceof WorkerError) return <p className="rq-notice">Messagerie et évaluations indisponibles : {error.message}</p>; throw error; }
  const base = user.role === "TRAVAILLEUR" ? "/dashboard/travailleur/messages" : "/recruteur/messages";
  return <Panel title="Avis et évaluation"><div className="rq-detail"><Link className="rq-button" href={`${base}?application=${applicationId}`}>Ouvrir la conversation</Link><h2 className="qj-review-heading">Évaluer {data.recipientName}</h2><RatingSummary average={data.average} count={data.count} />{data.closesAt && <p className="rq-subtle">Délai d’évaluation : jusqu’au {date(data.closesAt)}.</p>}{data.own && <ReviewCard label="Votre évaluation" review={data.own} />}{data.received && <ReviewCard label="Avis reçu" review={data.received} report />}{data.canReview && <ReviewForm applicationId={applicationId} />}{data.canEdit && data.own && <ReviewForm applicationId={applicationId} initial={{ rating: data.own.rating, comment: data.own.comment }} />}{data.own && !data.own.publishedAt && <p className="rq-notice">Votre avis est confidentiel jusqu’au dépôt de l’autre participant. Sans réponse, il sera publié automatiquement à l’expiration du délai.</p>}{!data.canReview && !data.canEdit && !data.own && <p className="rq-notice">{data.unavailableReason || "L’évaluation n’est pas encore disponible."}</p>}</div></Panel>;
}
