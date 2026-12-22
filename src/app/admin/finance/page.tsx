import { requirePageRole } from "@/lib/authorization";
import { getFinancialSettings } from "@/lib/financial-settings";
import prisma from "@/lib/prisma";
import { Panel } from "@/components/recruiter/ui";
import SoftIcon from "@/components/SoftIcon";
import FinancialSettingsForm from "@/components/admin/FinancialSettingsForm";
import FinancialTabs from "@/components/admin/FinancialTabs";
import ContractList from "@/components/finance/ContractList";
import FinancialOverview from "@/components/finance/FinancialOverview";
import TransactionTable, { type TransactionRow } from "@/components/finance/TransactionTable";
import { formatDinars } from "@/lib/financial-amounts";
import styles from "./finance.module.css";

const fullName = ({ firstName, name }: { firstName: string | null; name: string }) => [firstName, name].filter(Boolean).join(" ");

export default async function FinancePage() {
  const admin = await requirePageRole(["ADMIN"]);
  const [settings, history, transactions, overdue] = await Promise.all([
    getFinancialSettings(),
    prisma.commissionRateHistory.findMany({ orderBy: { id: "desc" }, include: { admin: { select: { firstName: true, name: true } } } }),
    prisma.engagementPayment.findMany({ orderBy: { createdAt: "desc" }, include: { payout: true, refund: true, engagement: { include: { application: { include: {
      worker: { select: { name: true, firstName: true } }, mission: { select: { id: true, title: true, recruiter: { select: { name: true, firstName: true } } } },
    } } } } } }),
    prisma.engagement.findMany({ where: { status: "AWAITING_PAYMENT", checkedOutAt: { not: null }, paymentDueAt: { lt: new Date() } }, orderBy: { paymentDueAt: "asc" }, include: { application: { include: { mission: { select: { title: true, recruiter: { select: { name: true, firstName: true } } } } } } } }),
  ]);
  const dates = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", hourCycle: "h23", timeZone: "Africa/Tunis" });
  const date = (value: Date | null | undefined) => value ? dates.format(value) : null;
  const overdueIds = new Set(overdue.map(item => item.id));
  const rows: TransactionRow[] = transactions.map(payment => {
    const { engagement, payout, refund } = payment;
    const { mission, worker } = engagement.application;
    return { id: payment.id, status: payment.status, mission: mission.title, missionId: mission.id, engagementId: engagement.id,
      recruiter: fullName(mission.recruiter), worker: fullName(worker), stripeIntentId: payment.stripeIntentId,
      totalMillimes: engagement.totalMillimes, commissionBps: engagement.commissionBps, commissionMillimes: engagement.commissionMillimes,
      workerMillimes: engagement.workerMillimes, createdAt: dates.format(payment.createdAt), paidAt: date(payment.paidAt), dueAt: date(engagement.paymentDueAt),
      overdue: overdueIds.has(engagement.id), disputed: engagement.status === "DISPUTED",
      payout: payout ? { createdAt: dates.format(payout.createdAt), reversedAt: date(payout.reversedAt) } : null,
      refund: refund ? { status: refund.status, reason: refund.reason, completedAt: date(refund.completedAt), createdAt: dates.format(refund.createdAt), stripeRefundId: refund.stripeRefundId } : null };
  });
  const monthly = new Map<string, { label: string; total: number; commission: number }>();
  for (const payment of transactions) {
    if (!["SUCCEEDED", "REFUNDED"].includes(payment.status)) continue;
    const key = `${payment.createdAt.getFullYear()}-${String(payment.createdAt.getMonth() + 1).padStart(2, "0")}`;
    const point = monthly.get(key) ?? { label: payment.createdAt.toLocaleDateString("fr-TN", { month: "short", year: "2-digit", timeZone: "Africa/Tunis" }), total: 0, commission: 0 };
    point.total += payment.engagement.totalMillimes; point.commission += payment.engagement.commissionMillimes; monthly.set(key, point);
  }
  const chartData = [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b)).slice(-6).map(([, point]) => point);
  const payoutCount = transactions.filter(payment => payment.payout).length;
  const disputeCount = rows.filter(row => row.disputed).length;
  const refundCount = rows.filter(row => row.refund).length;
  const payouts = <div className={styles.section}>
    <Panel title="Paiements à échéance" description="Engagements validés dont le règlement est attendu.">
      {overdue.length === 0 ? <p className={styles.empty}>Aucun paiement arrivé à échéance.</p> : <div className="rq-table-scroll"><table className={`rq-table ${styles.overdueTable}`}><thead><tr><th>Recruteur</th><th>Mission</th><th>Échéance (Tunis)</th><th>Statut</th></tr></thead><tbody>{overdue.map(item => <tr key={item.id}><td>{fullName(item.application.mission.recruiter)}</td><td>{item.application.mission.title}</td><td>{item.paymentDueAt && dates.format(item.paymentDueAt)}</td><td><span className={styles.alertBadge}>En retard</span></td></tr>)}</tbody></table></div>}
    </Panel>
    <Panel title="Versements simulés" description={`${payoutCount} versement(s) enregistré(s).`}>
      {transactions.every(payment => !payment.payout) ? <p className={styles.empty}>Aucun versement simulé enregistré.</p> : <div className="rq-table-scroll"><table className={`rq-table ${styles.payoutTable}`}><thead><tr><th>Travailleur</th><th>Mission</th><th>Rémunération</th><th>Date (Tunis)</th><th>Statut</th></tr></thead><tbody>{transactions.flatMap(payment => payment.payout ? [<tr key={payment.id}><td>{fullName(payment.engagement.application.worker)}</td><td>{payment.engagement.application.mission.title}</td><td>{formatDinars(payment.engagement.workerMillimes)}</td><td>{dates.format(payment.payout.createdAt)}</td><td><span className={styles.status} data-status={payment.payout.reversedAt ? "FAILED" : "SUCCEEDED"}>{payment.payout.reversedAt ? "Annulé par remboursement" : "Versé"}</span></td></tr>] : [])}</tbody></table></div>}
    </Panel>
  </div>;
  const settingsContent = <div className={styles.section}>
    <Panel title="Paramètres financiers" description={`Dernière modification le ${dates.format(settings.updatedAt)} (heure de Tunis).`}><FinancialSettingsForm settings={settings} /></Panel>
    <Panel title="Historique des taux de commission" description="Dernières modifications appliquées.">
      {history.length === 0 ? <p className={styles.empty}>Aucune modification de commission enregistrée.</p> : <div className="rq-table-scroll"><table className="rq-table"><thead><tr><th>Date (Tunis)</th><th>Administrateur</th><th>Ancien taux</th><th>Nouveau taux</th></tr></thead><tbody>{history.map(change => <tr key={change.id}><td>{dates.format(change.createdAt)}</td><td>{fullName(change.admin)}</td><td>{change.previousBps / 100} %</td><td><strong>{change.newBps / 100} %</strong></td></tr>)}</tbody></table></div>}
    </Panel>
  </div>;
  return <div className={styles.page}>
    <header className={styles.hero}><div className={styles.heroIcon}><SoftIcon name="chart" size={23} /></div><div><p className={styles.eyebrow}>ADMINISTRATION · FINANCE</p><h1>Gestion financière</h1><p>Vue consolidée des flux, contrats et paramètres financiers QuickJob.</p></div><span className={styles.testBadge}>Mode test</span></header>
    <FinancialTabs tabs={[
      { id: "synthese", label: "Synthèse", icon: "chart", content: <FinancialOverview role="ADMIN" userId={admin.id} chartData={chartData} /> },
      { id: "transactions", label: "Transactions", icon: "layers", count: rows.length, content: <Panel title="Transactions" description="Paiements Stripe et rapprochements · montants en dinars tunisiens (DT)."><TransactionTable rows={rows} /></Panel> },
      { id: "versements", label: "Versements", icon: "handshake", count: payoutCount, content: payouts },
      { id: "contrats", label: "Contrats et litiges", icon: "document", count: disputeCount + refundCount, content: <ContractList role="ADMIN" userId={admin.id} /> },
      { id: "parametres", label: "Paramètres financiers", icon: "settings", content: settingsContent },
    ]} />
  </div>;
}
