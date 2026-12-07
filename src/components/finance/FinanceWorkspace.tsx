import prisma from "@/lib/prisma";
import { formatDinars } from "@/lib/financial-amounts";
import { attendanceAvailability, canReportCheckOutProblem, hasValidatedCheckOut } from "@/lib/engagement-attendance";
import { localParts, scheduleInstant } from "@/lib/schedule-time";
import DashboardStat from "@/components/DashboardStat";
import SoftIcon from "@/components/SoftIcon";
import { LineChart, DonutChart } from "@/components/admin/DashboardCharts";
import FinanceContractsTable, { type FinanceContractRow } from "./FinanceContractsTable";
import "@/app/admin/admin.css";
import "@/components/admin/admin-dashboard.css";
import "./finance-workspace.css";

type FinanceRole = "TRAVAILLEUR" | "RECRUTEUR";
const tunisDate = new Intl.DateTimeFormat("fr-TN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Africa/Tunis" });
const tunisDateTime = new Intl.DateTimeFormat("fr-TN", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Tunis" });

const engagementLabels: Record<string, string> = {
  AWAITING_CONTRACTS: "Contrats en attente", CONFIRMED: "Confirmé", CANCELLED: "Annulé",
  IN_PROGRESS: "Mission en cours", AWAITING_VALIDATION: "Check-in requis", AWAITING_PAYMENT: "À payer",
  DISPUTED: "En litige", PAID: "Payé", REFUNDED: "Remboursé",
};

export default async function FinanceWorkspace({ role, userId }: { role: FinanceRole; userId: number }) {
  const now = new Date();
  const contracts = await prisma.engagementContract.findMany({
    where: { party: role, engagement: { application: role === "RECRUTEUR" ? { mission: { recruiterId: userId } } : { workerId: userId } } },
    include: {
      signature: { select: { signedAt: true } },
      engagement: {
        include: {
          application: {
            select: {
              status: true,
              worker: { select: { firstName: true, name: true, avatarUrl: true } },
              mission: { select: { id: true, title: true, date: true, startTime: true, endTime: true, city: true, address: true, status: true, recruiter: { select: { firstName: true, name: true } } } },
            },
          },
          contracts: { select: { party: true, acceptedAt: true, contractMode: true, lockedAt: true, signature: { select: { signedAt: true } } } },
          payment: { select: { id: true, status: true, paidAt: true } },
          disputes: { where: { resolvedAt: null }, select: { id: true } },
        },
      },
    },
    orderBy: { engagementId: "desc" },
  });

  const rows: FinanceContractRow[] = contracts.map(contract => {
    const engagement = contract.engagement;
    const mission = engagement.application.mission;
    const worker = engagement.application.worker;
    const activeMission = ["PUBLISHED", "FULL", "CLOSED", "IN_PROGRESS"].includes(mission.status);
    const openDispute = engagement.disputes.length > 0;
    const signaturesOpen = engagement.status === "AWAITING_CONTRACTS" && engagement.startAt > now && engagement.application.status === "ACCEPTED" && activeMission;
    const attendance = role === "RECRUTEUR" && !!engagement.confirmedAt && !openDispute && engagement.application.status === "ACCEPTED" && activeMission;
    const attendanceState = attendanceAvailability(engagement, now);
    const payable = engagement.status === "AWAITING_PAYMENT" && hasValidatedCheckOut(engagement) && !openDispute;
    const canReportLateCheckOut = role === "TRAVAILLEUR" && !openDispute && canReportCheckOutProblem(engagement, now);
    const canDispute = !canReportLateCheckOut && !openDispute && !(engagement.status === "AWAITING_PAYMENT" && engagement.payment) && ["CONFIRMED", "IN_PROGRESS", "AWAITING_VALIDATION", "AWAITING_PAYMENT", "PAID"].includes(engagement.status) && (!!engagement.checkedInAt || engagement.startAt <= now);
    return {
      reference: contract.reference, engagementId: engagement.id, missionId: mission.id, mission: mission.title,
      person: role === "RECRUTEUR" ? `${worker.firstName} ${worker.name}`.trim() : `${mission.recruiter.firstName} ${mission.recruiter.name}`.trim(),
      avatarUrl: role === "RECRUTEUR" ? worker.avatarUrl : null, date: mission.date ? tunisDate.format(mission.date) : "—", dateTimestamp: mission.date?.getTime() ?? null,
      startTime: mission.startTime, endTime: mission.endTime, location: [mission.address, mission.city].filter(Boolean).join(", ") || "Non renseigné",
      workerMillimes: engagement.workerMillimes, commissionMillimes: engagement.commissionMillimes, totalMillimes: engagement.totalMillimes,
      commissionBps: engagement.commissionBps, contractStatus: contract.signature ? "SIGNED" : contract.contractMode === "LEGACY_ACCEPTED" && contract.acceptedAt ? "LEGACY_ACCEPTED" : signaturesOpen ? "PENDING" : "EXPIRED",
      engagementStatus: engagement.status, engagementLabel: engagementLabels[engagement.status] ?? engagement.status,
      paymentStatus: engagement.payment?.status ?? "NONE", content: contract.content.split("\n\n"),
      acceptedAt: contract.acceptedAt ? tunisDateTime.format(contract.acceptedAt) : null,
      signatureUrl: contract.signature ? `/api/finance/contracts/${contract.reference}?artifact=signature` : null,
      counterpartSignature: engagement.contracts.find(item => item.party !== role)?.signature ? "SIGNED" : engagement.contracts.find(item => item.party !== role)?.contractMode === "LEGACY_ACCEPTED" ? "LEGACY_ACCEPTED" : "PENDING",
      checkedInAt: engagement.checkedInAt ? tunisDateTime.format(engagement.checkedInAt) : null,
      checkedOutAt: engagement.checkedOutAt ? tunisDateTime.format(engagement.checkedOutAt) : null,
      paidAt: engagement.payment?.paidAt ? tunisDateTime.format(engagement.payment.paidAt) : null,
      canAccept: !contract.acceptedAt && signaturesOpen, canCheckIn: attendance && attendanceState.canCheckIn, canCheckOut: attendance && attendanceState.canCheckOut,
      attendanceWindow: engagement.status === "CONFIRMED"
        ? `Check-in autorisé du ${tunisDateTime.format(attendanceState.checkInOpensAt)} au ${tunisDateTime.format(attendanceState.checkInClosesAt)}.`
        : engagement.status === "IN_PROGRESS"
          ? `Check-out autorisé du ${tunisDateTime.format(attendanceState.checkOutOpensAt)} au ${tunisDateTime.format(attendanceState.checkOutClosesAt)}.` : null,
      attendanceBlockReason: engagement.status === "CONFIRMED" ? attendanceState.checkInReason : engagement.status === "IN_PROGRESS" ? attendanceState.checkOutReason : null,
      canCancel: role === "RECRUTEUR" && (engagement.status === "AWAITING_CONTRACTS" || (engagement.status === "CONFIRMED" && engagement.startAt > now)),
      canDispute, canReportLateCheckOut, payable: role === "RECRUTEUR" && payable, receiptId: engagement.payment && ["SUCCEEDED", "REFUNDED"].includes(engagement.payment.status) ? engagement.payment.id : null,
    };
  });

  const paid = rows.filter(row => row.paymentStatus === "SUCCEEDED");
  const awaiting = rows.filter(row => row.engagementStatus === "AWAITING_PAYMENT");
  const accepting = rows.filter(row => row.canAccept).length;
  const late = contracts.filter(item => item.engagement.status === "AWAITING_PAYMENT" && item.engagement.paymentDueAt && item.engagement.paymentDueAt < now).length;
  const paidWorker = paid.reduce((sum, row) => sum + row.workerMillimes, 0);
  const paidTotal = paid.reduce((sum, row) => sum + row.totalMillimes, 0);
  const paidCommission = paid.reduce((sum, row) => sum + row.commissionMillimes, 0);
  const pendingWorker = awaiting.reduce((sum, row) => sum + row.workerMillimes, 0);
  const active = rows.filter(row => !["CANCELLED", "PAID", "REFUNDED"].includes(row.engagementStatus)).length;
  const stats = role === "TRAVAILLEUR" ? [
    ["Gains cumulés", formatDinars(paidWorker), paidWorker, "gains", "briefcase", "Versements simulés enregistrés"],
    ["Rémunérations en attente", formatDinars(pendingWorker), pendingWorker, "pending", "clock", "Après validation du Check-out"],
    ["Contrats à accepter", accepting, accepting, "contracts", "document", "Votre signature est requise"],
    ["Contrats en cours", active, active, "active", "handshake", "Engagements actifs"],
  ] as const : [
    ["Total payé", formatDinars(paidTotal), paidTotal, "paid", "briefcase", "Paiements de test confirmés"],
    ["Engagements à payer", formatDinars(pendingWorker), pendingWorker, "payable", "clock", `${awaiting.length} engagement(s)`],
    ["Frais de service cumulés", formatDinars(paidCommission), paidCommission, "fees", "layers", "Commissions sur paiements réussis"],
    ["Contrats à accepter", accepting, accepting, "contracts", "document", "Votre signature est requise"],
    ["Paiements en retard", late, late, "late", "shield", late ? "Action requise" : "Tout est à jour"],
  ] as const;

  const [year, month] = localParts(now).date.slice(0, 7).split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, index) => {
    const civil = new Date(Date.UTC(year, month - 6 + index, 1));
    return scheduleInstant(civil.toISOString().slice(0, 10), "00:00");
  });
  const earnings = months.map((month, index) => { const end = index === 5 ? new Date() : months[index + 1]; return { label: month.toLocaleDateString("fr-FR", { month: "short", year: "2-digit", timeZone: "UTC" }), value: contracts.filter(item => item.engagement.payment?.paidAt && item.engagement.payment.paidAt >= month && item.engagement.payment.paidAt < end).reduce((sum, item) => sum + item.engagement.workerMillimes, 0) / 1000 }; });
  const statusGroups = new Map<string, number>(); rows.forEach(row => statusGroups.set(row.engagementLabel, (statusGroups.get(row.engagementLabel) ?? 0) + 1));

  return <div className={`qf-workspace qf-${role.toLowerCase()}`}>
    <div className={`rq-stats qf-kpis ${role === "RECRUTEUR" ? "qf-five" : ""}`}>{stats.map(([label, value, rawValue, metric, icon, description]) => <DashboardStat key={metric} {...{ label, value, rawValue, metric, icon, description }} />)}</div>
    {role === "TRAVAILLEUR" && <div className="qf-charts">
      <section className="qf-panel"><header><div><h2>Évolution mensuelle des gains</h2><p>Six derniers mois · montants réels en DT</p></div><SoftIcon name="chart" /></header><LineChart points={earnings} /></section>
      <section className="qf-panel"><header><div><h2>Engagements par statut</h2><p>Répartition de vos contrats</p></div><SoftIcon name="handshake" /></header><DonutChart points={[...statusGroups].map(([label, value]) => ({ label, value }))} label="Engagements" /></section>
    </div>}
    <FinanceContractsTable role={role} rows={rows} nowTimestamp={now.getTime()} />
  </div>;
}
