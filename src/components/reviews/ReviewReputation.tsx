"use client";
import { useState } from "react";
import QuickJobDialog from "@/components/ui/QuickJobDialog";
import RatingSummary from "./RatingSummary";
import ReportForm from "@/components/ReportForm";

export type PublicReview = { id: number; rating: number; comment: string; publishedAt: string | Date | null; mission: { category: string | null } };
function Card({ review, reportable }: { review: PublicReview; reportable: boolean }) {
  return <article className="qj-review-card"><header><span className="qj-review-stars">{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</span><time>{review.publishedAt ? new Date(review.publishedAt).toLocaleDateString("fr-FR", { timeZone: "Africa/Tunis" }) : ""}</time></header><p>{review.comment}</p><footer><span>{review.mission.category || "Catégorie non précisée"}</span>{reportable && <ReportForm reviewId={review.id} compact />}</footer></article>;
}
export default function ReviewReputation({ recipientId, average, count, initial, context, reportable = true, title = "Avis et réputation" }: { recipientId: number; average: number | null; count: number; initial: PublicReview[]; context: { applicationId?: number; missionId?: number }; reportable?: boolean; title?: string }) {
  const [open, setOpen] = useState(false), [items, setItems] = useState(initial), [page, setPage] = useState(1), [pending, setPending] = useState(false), [error, setError] = useState("");
  async function more(reset = false) {
    const next = reset ? 1 : page + 1; setPending(true); setError("");
    try { const query = new URLSearchParams({ page: String(next), ...(context.applicationId ? { applicationId: String(context.applicationId) } : {}), ...(context.missionId ? { missionId: String(context.missionId) } : {}) }); const response = await fetch(`/api/reputation/${recipientId}/reviews?${query}`); const data = await response.json(); if (!response.ok) { setError(data.error || "Chargement impossible"); return; } setItems(reset ? data.items : [...items, ...data.items]); setPage(next); }
    catch { setError("Connexion au serveur impossible"); } finally { setPending(false); }
  }
  return <section className="qj-reputation"><div className="qj-reputation-heading"><div><h2>{title}</h2><RatingSummary average={average} count={count} /></div>{count > 3 && <button className="rq-button" onClick={() => { setOpen(true); void more(true); }}>Voir tous les avis</button>}</div><div className="qj-review-list">{initial.length ? initial.map(review => <Card key={review.id} review={review} reportable={reportable} />) : <p className="rq-subtle">Aucun avis publié pour le moment.</p>}</div><QuickJobDialog open={open} title="Tous les avis publiés" description={`${count} évaluation(s) reçue(s)`} size="large" onClose={() => setOpen(false)} actions={<button className="rq-button" onClick={() => setOpen(false)}>Fermer</button>}><div className="qj-review-list qj-review-modal-list">{items.map(review => <Card key={review.id} review={review} reportable={reportable} />)}{items.length < count && <button className="rq-button" disabled={pending} onClick={() => void more()}>{pending ? "Chargement…" : "Afficher plus"}</button>}{error && <p className="rq-error" role="alert">{error}</p>}</div></QuickJobDialog></section>;
}
