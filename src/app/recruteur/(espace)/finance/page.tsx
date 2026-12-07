import { requirePageRole } from "@/lib/authorization";
import { PageHeading } from "@/components/recruiter/ui";
import FinanceWorkspace from "@/components/finance/FinanceWorkspace";
import DashboardAutoRefresh from "@/components/DashboardAutoRefresh";

export default async function RecruiterFinancePage() {
  const recruiter = await requirePageRole(["RECRUTEUR"]);
  return <div className="qf-page">
    <DashboardAutoRefresh />
    <PageHeading title="Paiements et contrats" description="Suivez vos paiements, gérez vos contrats et accompagnez les missions de vos travailleurs." />
    <FinanceWorkspace role="RECRUTEUR" userId={recruiter.id} />
  </div>;
}
