import { requirePageRole } from "@/lib/authorization";
import { PageHeading } from "@/components/recruiter/ui";
import FinanceWorkspace from "@/components/finance/FinanceWorkspace";
import DashboardAutoRefresh from "@/components/DashboardAutoRefresh";

export default async function WorkerFinancePage() {
  const worker = await requirePageRole(["TRAVAILLEUR"]);
  return <div className="qf-page">
    <DashboardAutoRefresh />
    <PageHeading title="Mes gains et contrats" description="Suivez vos gains, consultez vos contrats et gérez vos engagements de mission." />
    <FinanceWorkspace role="TRAVAILLEUR" userId={worker.id} />
  </div>;
}
