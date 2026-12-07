import Link from "next/link";
import { Avatar, Badge } from "./ui";
import type { ApplicantRecommendation } from "@/lib/matching-service";

type Candidate = { id: number; firstName: string; name: string; city: string | null; status: string; recommendation: ApplicantRecommendation };

const exclusionLabels: Record<string, string> = {
  declared_unavailable: "Le candidat s’est déclaré indisponible pendant cette mission.",
  engagement_schedule_conflict: "Un engagement existant chevauche l’horaire de la mission.",
  missing_required_skills: "Une ou plusieurs compétences obligatoires sont absentes du profil structuré.",
  worker_suspended: "Le compte du candidat est suspendu.",
  recommendation_opt_out: "Le candidat n’autorise pas les recommandations.",
  mission_not_published: "La mission n’est plus publiée.",
  mission_capacity_full: "La capacité de la mission est déjà atteinte.",
  mission_schedule_missing: "L’horaire de la mission est incomplet.",
  cancelled_worker_excluded: "Le travailleur remplacé ne peut pas être proposé comme remplaçant.",
};

export default function CandidateRecommendations({ candidates }: { candidates: Candidate[] }) {
  if (!candidates.length) return null;
  return <section className="rq-ai-candidates" aria-label="Candidats recommandés par l’IA">
    <div className="rq-ai-candidates-heading"><div><span>CLASSEMENT EXPLICABLE</span><h3>Candidats recommandés par l’IA</h3><p>Aide à la lecture fondée uniquement sur les critères professionnels de la mission. La décision reste au recruteur.</p></div></div>
    <div className="rq-ai-candidate-grid">{candidates.slice(0, 3).map(candidate => <article className="rq-ai-candidate" key={candidate.id}>
      <div className="rq-ai-candidate-top"><div className="rq-person"><Avatar name={`${candidate.firstName} ${candidate.name}`} /><div><strong>{candidate.firstName} {candidate.name}</strong><small>{candidate.city || "Ville non renseignée"}</small></div></div><span className="rq-ai-score"><strong>{candidate.recommendation.match.score >= 0 ? candidate.recommendation.match.score.toFixed(2) : "Exclu"}</strong><small>{candidate.recommendation.match.score >= 0 ? "similarité sémantique" : "contrainte obligatoire"}</small></span></div>
      <div className="rq-ai-strengths"><strong>Points forts</strong>{candidate.recommendation.strengths.length ? <ul>{candidate.recommendation.strengths.slice(0, 3).map(item => <li key={item}>{item}</li>)}</ul> : <p>Aucune compétence obligatoire correspondante.</p>}</div>
      <div className={`rq-ai-missing ${candidate.recommendation.missingSkills.length ? "has-gaps" : ""}`}><strong>Compétences manquantes</strong><p>{candidate.recommendation.missingSkills.length ? candidate.recommendation.missingSkills.join(", ") : "Aucune compétence demandée identifiée comme manquante."}</p></div>
      <details className="rq-ai-explanation"><summary>Comprendre la recommandation</summary><ul>{candidate.recommendation.match.facts.map(fact => <li key={fact}>{fact}</li>)}{candidate.recommendation.excludedReasons?.map(reason => <li key={reason}>Non classé : {exclusionLabels[reason] ?? `Contrainte non satisfaite (${reason}).`}</li>)}</ul><p>Le score est une similarité de texte et non une probabilité de recrutement ou de réussite.</p></details>
      <div className="rq-ai-candidate-actions"><Badge status={candidate.status} application /><Link className="rq-button" href={`/recruteur/candidatures/${candidate.id}`}>Consulter et décider</Link></div>
    </article>)}</div>
  </section>;
}
