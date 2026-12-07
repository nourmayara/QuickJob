import { activeCategories } from "@/lib/category-service";
import { requirePageRole } from "@/lib/authorization";
import { PageHeading } from "@/components/recruiter/ui";
import MissionForm from "@/components/recruiter/MissionForm";
import "./publish-mission.css";
export default async function NewMissionPage() {
  await requirePageRole(["RECRUTEUR"]);
  return <div className="rq-publish-page"><PageHeading eyebrow="UN NOUVEAU BESOIN" title="Publier une mission" description="Donnez aux bons talents toutes les informations pour vous rejoindre." /><MissionForm premium categories={(await activeCategories()).map(c => c.name)} /></div>;
}
