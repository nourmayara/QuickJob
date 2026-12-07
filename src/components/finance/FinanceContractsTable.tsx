"use client";
import { useMemo, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import Icon from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import ContractDialog from "./ContractDialog";
import AcceptContract from "./AcceptContract";
import EngagementActions from "./EngagementActions";
import { formatDinars } from "@/lib/financial-amounts";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

export type FinanceContractRow = {
  reference: string; engagementId: number; missionId: number; mission: string; person: string; avatarUrl: string | null;
  date: string; dateTimestamp: number | null; startTime: string | null; endTime: string | null; location: string; workerMillimes: number; commissionMillimes: number; totalMillimes: number; commissionBps: number;
  contractStatus: "SIGNED" | "LEGACY_ACCEPTED" | "PENDING" | "EXPIRED"; engagementStatus: string; engagementLabel: string; paymentStatus: string; content: string[];
  acceptedAt: string | null; checkedInAt: string | null; checkedOutAt: string | null; paidAt: string | null;
  canAccept: boolean; canCheckIn: boolean; canCheckOut: boolean; canCancel: boolean; canDispute: boolean; canReportLateCheckOut: boolean; payable: boolean; receiptId: string | null;
  attendanceWindow: string | null; attendanceBlockReason: string | null;
  signatureUrl: string | null; counterpartSignature: "SIGNED" | "LEGACY_ACCEPTED" | "PENDING";
};
const contractLabels = { SIGNED: "Signé", LEGACY_ACCEPTED: "Accepté historiquement", PENDING: "À signer", EXPIRED: "Expiré" };
const paymentLabels: Record<string, string> = { NONE: "Non payé", PENDING: "Paiement en attente", SUCCEEDED: "Payé", FAILED: "Paiement échoué", REFUNDED: "Remboursé" };
const pageSize = 8;
const StripeCheckout = dynamic(() => import("./StripeCheckout"), { loading: () => <span className="rq-button" aria-busy="true">Chargement du paiement…</span> });

function Badge({ value, children }: { value: string; children: React.ReactNode }) { return <span className="qf-badge" data-status={value}><i />{children}</span>; }
function ContractContent({ row }: { row: FinanceContractRow }) {
  const line = (index: number) => row.content[index] || "Non renseigné";
  return <div className="qf-contract-sections">
    <section><h3><Icon name="document" size={17} />Référence et statut</h3><p>{line(1)}</p><Badge value={row.contractStatus}>{contractLabels[row.contractStatus]}</Badge></section>
    <section><h3><Icon name="people" size={17} />Informations des parties</h3><p>{line(2)}</p></section>
    <section><h3><Icon name="briefcase" size={17} />Informations de la mission</h3><strong>{line(3)}</strong><p>{line(4)}</p></section>
    <div className="qf-contract-grid"><section><h3><Icon name="pin" size={17} />Lieu</h3><p>{line(5)}</p></section><section><h3><Icon name="calendar" size={17} />Date et horaires</h3><p>{line(6)}</p></section></div>
    <section className="qf-contract-finance"><h3><Icon name="layers" size={17} />Récapitulatif financier</h3><div><p>{line(7)}</p><p>{line(8)}</p><p>{line(9)}</p></div></section>
    <section><h3><Icon name="shield" size={17} />Conditions contractuelles</h3>{row.content.slice(10).map((value, index) => <p key={index}>{value}</p>)}</section>
    <section><h3><Icon name="check" size={17} />Informations de signature</h3><p>{row.acceptedAt ? `${row.contractStatus === "SIGNED" ? "Signé" : "Accepté historiquement"} le ${row.acceptedAt} (Tunis)` : "Votre contrat est à signer."}</p>{row.signatureUrl && <Image unoptimized width={260} height={110} className="qf-saved-signature" src={row.signatureUrl} alt="Votre signature manuscrite enregistrée" />}<p>{row.counterpartSignature === "SIGNED" ? "L’autre participant a signé son contrat." : row.counterpartSignature === "LEGACY_ACCEPTED" ? "L’autre contrat possède une acceptation historique valide." : "En attente de la signature de l’autre participant."}</p></section>
  </div>;
}
function Timeline({ row }: { row: FinanceContractRow }) {
  const steps = [
    ["Contrat accepté", row.acceptedAt], ["Check-in", row.checkedInAt],
    ["Mission en cours", row.checkedInAt && !row.checkedOutAt ? "En cours" : row.checkedOutAt ? "Terminée" : null],
    ["Check-out · validation définitive", row.checkedOutAt], ["Paiement", row.paidAt],
  ];
  const currentIndex = steps.findIndex(([, date]) => !date);
  return <ol className="qf-timeline">{steps.map(([label, date], index) => {
    const state = date ? "done" : index === currentIndex ? "current" : "pending";
    return <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}><span>{date ? <Icon name="check" size={12} /> : index + 1}</span><div><strong>{label}</strong><small>{date || (state === "current" ? "Étape en cours" : "À venir")}</small></div></li>;
  })}</ol>;
}
function TrackingDialog({ row, role, onClose }: { row: FinanceContractRow; role: "TRAVAILLEUR" | "RECRUTEUR"; onClose: () => void }) {
  return <QuickJobDialog open title={`Mission #${row.missionId} — ${row.mission}`} description={`${row.person} · ${row.location}`} variant="information" size="large" contentClassName="qf-tracking-dialog-content" onClose={onClose}
    actions={<div className="qf-tracking-actions">{row.canCheckIn && <EngagementActions id={row.engagementId} action="check-in" />}{row.canCheckOut && <EngagementActions id={row.engagementId} action="check-out" />}{row.canReportLateCheckOut && <EngagementActions id={row.engagementId} action="report-check-out-problem" mission={`Mission #${row.missionId} — ${row.mission}`} />}{row.canDispute && <EngagementActions id={row.engagementId} action="dispute" mission={`Mission #${row.missionId} — ${row.mission}`} />}{row.canCancel && <EngagementActions id={row.engagementId} action="cancel" />}{row.payable && <StripeCheckout id={row.engagementId} amount={formatDinars(row.totalMillimes)} workerAmount={formatDinars(row.workerMillimes)} commissionAmount={formatDinars(row.commissionMillimes)} />}{row.receiptId && <a className="rq-button" href={`/api/finance/receipts/${row.receiptId}`}><Icon name="document" size={15} />Télécharger le justificatif</a>}<button type="button" className="rq-button qf-close-action" onClick={onClose}>Fermer</button></div>}>
    <div className="qf-tracking-layout">
      <div className="qf-tracking-content">
        <div className="qf-tracking-facts"><div><SoftIcon name="calendar" size={19} /><span><small>Date et horaires</small><strong>{row.date}</strong><b>{row.startTime && row.endTime ? `${row.startTime} – ${row.endTime} · Tunis` : "Non renseignés"}</b></span></div><div><SoftIcon name="briefcase" size={19} /><span><small>Rémunération</small><strong>{formatDinars(row.workerMillimes)}</strong><b>Travailleur</b></span></div>{role === "RECRUTEUR" && <><div><SoftIcon name="layers" size={19} /><span><small>Commission QuickJob</small><strong>{formatDinars(row.commissionMillimes)}</strong><b>{row.commissionBps / 100} %</b></span></div><div><SoftIcon name="check" size={19} /><span><small>Montant total</small><strong>{formatDinars(row.totalMillimes)}</strong><b>Mode test</b></span></div></>}</div>
        <section className="qf-tracking-timeline"><div><h3>Suivi de la mission</h3><Badge value={row.engagementStatus}>{row.engagementLabel}</Badge></div><Timeline row={row} /></section>
        {row.attendanceWindow && <section className="rq-notice"><p><strong>Fenêtre de présence</strong><br />{row.attendanceWindow}{row.attendanceBlockReason ? ` ${row.attendanceBlockReason}` : ""}</p></section>}
      </div>
    </div>
  </QuickJobDialog>;
}
export default function FinanceContractsTable({ role, rows, nowTimestamp }: { role: "TRAVAILLEUR" | "RECRUTEUR"; rows: FinanceContractRow[]; nowTimestamp: number }) {
  const [q, setQ] = useState(""), [period, setPeriod] = useState("ALL"), [contract, setContract] = useState(""), [engagement, setEngagement] = useState(""), [payment, setPayment] = useState(""), [page, setPage] = useState(1), [details, setDetails] = useState<string | null>(null);
  const filtered = useMemo(() => rows.filter(row => {
    const text = `${row.mission} ${row.person} ${row.reference}`.toLocaleLowerCase("fr");
    if (q && !text.includes(q.toLocaleLowerCase("fr"))) return false;
    if (contract && row.contractStatus !== contract) return false;
    if (engagement && row.engagementStatus !== engagement) return false;
    if (payment && row.paymentStatus !== payment) return false;
    if (period !== "ALL" && row.dateTimestamp !== null && row.dateTimestamp < nowTimestamp - Number(period) * 86400000) return false;
    return true;
  }), [rows, q, period, contract, engagement, payment, nowTimestamp]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize)); const current = Math.min(page, pages); const visible = filtered.slice((current - 1) * pageSize, current * pageSize);
  const change = (setter: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setter(event.target.value); setPage(1); };
  return <section className="qf-table-card">
    <div className="qf-table-title"><div><h2>{role === "TRAVAILLEUR" ? "Mes contrats et engagements" : "Engagements et contrats"}</h2><p>{filtered.length} résultat(s) · données réelles</p></div></div>
    <div className="qj-filter-bar qa-users-filters qf-filters" aria-label="Filtres dynamiques">
      <label className="qf-search"><span>Mission ou utilisateur</span><div><Icon name="search" size={18} /><input type="search" value={q} onChange={change(setQ)} placeholder={role === "TRAVAILLEUR" ? "Mission, recruteur, référence…" : "Mission, travailleur, référence…"} /></div></label>
      <label><span>Période</span><select value={period} onChange={change(setPeriod)}><option value="ALL">Toutes</option><option value="30">30 derniers jours</option><option value="90">90 derniers jours</option><option value="365">12 derniers mois</option></select></label>
      <label><span>Contrat</span><select value={contract} onChange={change(setContract)}><option value="">Tous</option><option value="SIGNED">Signé</option><option value="LEGACY_ACCEPTED">Accepté historiquement</option><option value="PENDING">À signer</option><option value="EXPIRED">Expiré</option></select></label>
      <label><span>Engagement</span><select value={engagement} onChange={change(setEngagement)}><option value="">Tous</option>{[...new Set(rows.map(row => row.engagementStatus))].map(value => <option key={value} value={value}>{rows.find(row => row.engagementStatus === value)?.engagementLabel}</option>)}</select></label>
      <label><span>Paiement</span><select value={payment} onChange={change(setPayment)}><option value="">Tous</option><option value="NONE">Sans paiement</option><option value="PENDING">En attente</option><option value="SUCCEEDED">Réussi</option><option value="FAILED">Échec</option><option value="REFUNDED">Remboursé</option></select></label>
    </div>
    {!visible.length ? <p className="qf-empty">Aucun contrat ne correspond aux filtres.</p> : <div className="qf-table-scroll"><table><thead><tr><th>Mission et référence</th><th>{role === "RECRUTEUR" ? "Travailleur" : "Recruteur"}</th><th>Date et horaires</th><th>Montants</th><th>Statuts</th><th>Actions</th></tr></thead><tbody>{visible.map(row => <tr key={row.reference}>
      <td data-label="Mission"><div className="qf-mission"><SoftIcon name="briefcase" size={16} /><div><strong>#{row.missionId} · {row.mission}</strong><small>{row.reference.slice(0, 13)}… · {row.location}</small></div></div></td>
      <td data-label={role === "RECRUTEUR" ? "Travailleur" : "Recruteur"}><div className="qf-person">{row.avatarUrl ? <Image src={row.avatarUrl} alt="" width={38} height={38} unoptimized={!row.avatarUrl.startsWith("/images/")} /> : <span>{row.person.split(" ").slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span>}<strong>{row.person}</strong></div></td>
      <td data-label="Date"><strong>{row.date}</strong><small>{row.startTime && row.endTime ? `${row.startTime} – ${row.endTime} · Tunis` : "Horaires non renseignés"}</small></td>
      <td data-label="Montants"><div className="qf-money"><strong>{formatDinars(row.workerMillimes)}</strong>{role === "RECRUTEUR" && <><small>Commission {formatDinars(row.commissionMillimes)}</small><b>Total {formatDinars(row.totalMillimes)}</b></>}</div></td>
      <td data-label="Statuts"><div className="qf-statuses"><Badge value={row.contractStatus}>{contractLabels[row.contractStatus]}</Badge><Badge value={row.engagementStatus}>{row.engagementLabel}</Badge><Badge value={row.paymentStatus}>{paymentLabels[row.paymentStatus] ?? row.paymentStatus}</Badge></div></td>
      <td data-label="Actions"><div className="qf-actions"><button className="rq-button qf-track-button" onClick={() => setDetails(row.reference)}><Icon name="clock" size={15} />Suivi</button><ContractDialog mission={`Mission #${row.missionId} — ${row.mission}`} status={contractLabels[row.contractStatus]} actions={<><a className="rq-button" href={`/api/finance/contracts/${row.reference}?format=pdf`}><Icon name="document" size={15} />Télécharger le PDF</a>{row.canAccept && <AcceptContract reference={row.reference} />}</>}><ContractContent row={row} /></ContractDialog></div></td>
    </tr>)}</tbody></table></div>}
    <footer className="qa-pagination qf-pagination"><span>Page {current} sur {pages} · {filtered.length} résultat(s)</span><div><button disabled={current === 1} onClick={() => setPage(current - 1)}>‹</button><b>{current}</b><button disabled={current === pages} onClick={() => setPage(current + 1)}>›</button></div></footer>
    {details && rows.find(row => row.reference === details) && <TrackingDialog row={rows.find(row => row.reference === details)!} role={role} onClose={() => setDetails(null)} />}
  </section>;
}
