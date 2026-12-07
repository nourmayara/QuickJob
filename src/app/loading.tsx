export default function Loading() {
  return <main className="rq-loading qj-route-loading" aria-busy="true" aria-live="polite">
    <span className="sr-only">Chargement de la page…</span>
    <div className="qj-loading-heading" />
    <div className="qj-loading-stats">{Array.from({ length: 4 }, (_, index) => <i key={index} />)}</div>
    <div className="qj-loading-panel" />
  </main>;
}
