import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { formatDinars } from "@/lib/financial-amounts";
import { Panel } from "@/components/recruiter/ui";
import type { IconName } from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import type { CSSProperties } from "react";
import styles from "@/app/admin/finance/finance.module.css";

type ChartPoint = { label: string; total: number; commission: number };

export default async function FinancialOverview({ role, userId, chartData = [] }: { role: string; userId: number; chartData?: ChartPoint[] }) {
  const scope: Prisma.EngagementWhereInput = role === "ADMIN" ? {} : {
    application: role === "RECRUTEUR" ? { mission: { recruiterId: userId } } : { workerId: userId },
  };
  const now = new Date();
  const [paid, pending, late, disputes, outstandingContracts, transactions, refunds] = await Promise.all([
    prisma.engagement.aggregate({
      where: { ...scope, payment: { status: "SUCCEEDED", payout: { isNot: null } } },
      _sum: { workerMillimes: true, commissionMillimes: true, totalMillimes: true },
    }),
    prisma.engagement.aggregate({
      where: { ...scope, status: "AWAITING_PAYMENT", checkedOutAt: { not: null } },
      _sum: { workerMillimes: true, totalMillimes: true }, _count: { _all: true },
    }),
    prisma.engagement.count({ where: { ...scope, status: "AWAITING_PAYMENT", checkedOutAt: { not: null }, paymentDueAt: { lt: now } } }),
    prisma.engagement.count({ where: { ...scope, status: "DISPUTED" } }),
    prisma.engagementContract.count({
      where: { party: role, acceptedAt: null, engagement: { ...scope, status: "AWAITING_CONTRACTS", startAt: { gt: now } } },
    }),
    prisma.engagementPayment.count({ where: { engagement: scope } }),
    role === "ADMIN" ? prisma.engagement.aggregate({
      where: { payment: { status: "REFUNDED" } }, _sum: { commissionMillimes: true },
    }) : null,
  ]);
  const amount = (millimes: number | null) => formatDinars(millimes ?? 0);
  if (role === "ADMIN") {
    const metrics: { label: string; value: string | number; note: string; icon: IconName; tone: string }[] = [
      { label: "Paiements reçus", value: amount(paid._sum.totalMillimes), note: "Montants contractuels encaissés, après remboursements.", icon: "chart", tone: "blue" },
      { label: "Commissions QuickJob", value: amount((paid._sum.commissionMillimes ?? 0) + (refunds?._sum.commissionMillimes ?? 0)), note: "Frais de service contractuels, avant annulations.", icon: "star", tone: "yellow" },
      { label: "Rémunérations versées", value: amount(paid._sum.workerMillimes), note: "Versements simulés aux travailleurs.", icon: "handshake", tone: "sky" },
      { label: "Paiements en attente", value: pending._count._all, note: `${amount(pending._sum.workerMillimes)} de rémunérations restant à verser en simulation.`, icon: "clock", tone: "white" },
    ];
    const maxTotal = Math.max(...chartData.map(point => point.total), 1);
    const paidTotal = paid._sum.totalMillimes ?? 0;
    const commissionTotal = paid._sum.commissionMillimes ?? 0;
    return <div className={styles.overview}>
      <dl className={styles.metrics}>
        {metrics.map(({ label, value, note, icon, tone }) => <div key={label} className={styles.metric} data-tone={tone}>
          <div className={styles.metricTop}><SoftIcon name={icon} size={19} /><dt>{label}</dt></div>
          <dd>{value}</dd>
          <dd className={styles.metricNote}>{note}</dd>
        </div>)}
      </dl>
      <div className={styles.chartGrid}>
        <Panel title="Évolution des encaissements" description="Transactions finalisées · 6 derniers mois actifs.">
          {chartData.length ? <><div className={styles.chartLegend}><span><i data-color="total" />Encaissements</span><span><i data-color="commission" />Commissions</span></div><div className={styles.chartCanvas}><span className={styles.yAxis}>Montant (DT)</span><div className={styles.barChart} role="img" aria-label="Évolution mensuelle des encaissements et commissions">
            {chartData.map(point => <div className={styles.barGroup} key={point.label}>
              <div className={styles.barValue}>{formatDinars(point.total)}</div>
              <div className={styles.bars}><i title={`Encaissements : ${formatDinars(point.total)}`} style={{ height: `${Math.max(8, point.total / maxTotal * 100)}%` }} /><b title={`Commissions : ${formatDinars(point.commission)}`} style={{ height: `${Math.max(4, point.commission / maxTotal * 100)}%` }} /></div>
              <span>{point.label}</span>
            </div>)}
          </div></div></> : <p className={styles.empty}>Aucune transaction finalisée à représenter.</p>}
        </Panel>
        <Panel title="Répartition des flux" description="Ventilation cumulée des encaissements finalisés.">
          <div className={styles.donutWrap}>
            <div className={styles.donut} title={`Total encaissé : ${amount(paidTotal)}`} style={{ "--commission": `${paidTotal ? commissionTotal / paidTotal * 100 : 0}%` } as CSSProperties}><span><strong>{amount(paidTotal)}</strong><small>Total encaissé</small></span></div>
            <dl className={styles.legend}>
              <div><dt><i data-color="worker" />Rémunérations</dt><dd>{amount(paid._sum.workerMillimes)}</dd></div>
              <div><dt><i data-color="commission" />Commissions</dt><dd>{amount(commissionTotal)}</dd></div>
            </dl>
          </div>
        </Panel>
      </div>
      <dl className={styles.secondaryMetrics}>
        <div><dt>En retard</dt><dd>{late}</dd></div>
        <div><dt>Litiges ouverts</dt><dd>{disputes}</dd></div>
        <div><dt>Transactions enregistrées</dt><dd>{transactions}</dd></div>
        <div><dt>Commissions annulées après remboursement</dt><dd>{amount(refunds?._sum.commissionMillimes ?? 0)}</dd></div>
      </dl>
    </div>;
  }
  const cards: [string, string | number][] = role === "TRAVAILLEUR" ? [
    ["Gains cumulés en simulation", amount(paid._sum.workerMillimes)],
    ["Rémunérations en attente", amount(pending._sum.workerMillimes)],
    ["Contrats à accepter", outstandingContracts],
  ] : [
    ["Total payé · valeur contractuelle", amount(paid._sum.totalMillimes)],
    ["Engagements à payer", pending._count._all],
    ["Frais de service cumulés", amount(paid._sum.commissionMillimes)],
    ["Contrats à accepter", outstandingContracts],
    ["Paiements en retard", late],
  ];
  return <Panel title="Synthèse financière">
    <dl className="grid grid-cols-1 gap-3 p-6 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(([label, value]) => <div key={label} className="rounded-xl border border-violet-100 bg-violet-50/50 p-4">
        <dt className="text-sm text-slate-600">{label}</dt>
        <dd className="mt-1 text-xl font-semibold">{value}</dd>
      </div>)}
    </dl>
  </Panel>;
}
