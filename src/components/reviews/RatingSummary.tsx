import "./reviews.css";
export default function RatingSummary({ average, count, compact = false }: { average: number | null; count: number; compact?: boolean }) {
  const rounded = average === null ? 0 : Math.round(average);
  return <span className={`qj-rating-summary ${compact ? "is-compact" : ""}`} aria-label={count ? `Note ${average?.toFixed(1)} sur 5, ${count} avis` : "Aucun avis pour le moment"}>
    <span className="qj-stars" aria-hidden="true">{[1, 2, 3, 4, 5].map(star => <span className={star <= rounded ? "is-filled" : ""} key={star}>★</span>)}</span>
    <strong>{average === null ? "—" : average.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / 5</strong>
    <small>{count ? `${count} avis` : "Aucun avis pour le moment"}</small>
  </span>;
}
