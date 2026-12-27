import Link from "next/link";
import { Avatar, Badge } from "./ui";
import type { ApplicantRecommendation } from "@/lib/matching-service";
import Icon from "./Icon";
import type { CSSProperties } from "react";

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
  const eligible = candidates.filter(candidate => candidate.recommendation.match.score >= 0);
  const ineligible = candidates.filter(candidate => candidate.recommendation.match.score < 0);
  const CandidateCard = ({ candidate }: { candidate: Candidate }) => {
    const score = candidate.recommendation.match.score;
    const percentage = Math.max(0, Math.min(100, Math.round(score * 100)));
    const excluded = score < 0;
    return <article className={`rqa-match-card${excluded ? " is-ineligible" : ""}`}>
      <div className="rqa-match-card-head">
        <div className="rq-person"><Avatar name={`${candidate.firstName} ${candidate.name}`} /><div><strong>{candidate.firstName} {candidate.name}</strong><small><Icon name="pin" size={12} />{candidate.city || "Ville non renseignée"}</small></div></div>
        <span className={`rqa-eligibility ${excluded ? "is-out" : "is-fit"}`}><i />{excluded ? "Non éligible" : "Recommandé"}</span>
      </div>
      <div className="rqa-score-row">
        <div className="rqa-score-ring" style={{ "--score": `${excluded ? 0 : percentage}%` } as CSSProperties}><span><strong>{excluded ? "—" : percentage}</strong><small>{excluded ? "exclu" : "%"}</small></span></div>
        <div><strong>{excluded ? "Critère obligatoire non satisfait" : "Score de correspondance"}</strong><p>{excluded ? "Ce profil reste consultable, mais n’entre pas dans le classement IA." : "Similarité sémantique avec les besoins de la mission."}</p></div>
      </div>
      <div className="rqa-skill-block"><span>Compétences correspondantes</span><div className="rqa-skill-list">{candidate.recommendation.strengths.length ? candidate.recommendation.strengths.slice(0, 4).map(item => <b className="is-match" key={item}><Icon name="check" size={11} />{item}</b>) : <em>Aucune correspondance identifiée</em>}{candidate.recommendation.strengths.length > 4 && <b className="is-more">+{candidate.recommendation.strengths.length - 4}</b>}</div></div>
      <div className="rqa-skill-block"><span>Compétences manquantes</span><div className="rqa-skill-list">{candidate.recommendation.missingSkills.length ? candidate.recommendation.missingSkills.slice(0, 3).map(item => <b className="is-missing" key={item}>{item}</b>) : <b className="is-complete"><Icon name="check" size={11} />Aucune</b>}{candidate.recommendation.missingSkills.length > 3 && <b className="is-more">+{candidate.recommendation.missingSkills.length - 3}</b>}</div></div>
      <details className="rqa-explanation"><summary>Pourquoi ce classement ? <Icon name="chevronDown" size={14} /></summary><ul>{candidate.recommendation.match.facts.map(fact => <li key={fact}>{fact}</li>)}{candidate.recommendation.excludedReasons?.map(reason => <li key={reason}>{exclusionLabels[reason] ?? `Contrainte non satisfaite (${reason}).`}</li>)}</ul><p>Le score mesure une similarité de texte, pas une probabilité de réussite.</p></details>
      <div className="rqa-card-footer"><Badge status={candidate.status} application /><Link className="rqa-view-button" href={`/recruteur/candidatures/${candidate.id}`}><Icon name="eye" size={15} />Voir et décider</Link></div>
    </article>;
  };
  return <section className="rq-ai-candidates" aria-label="Candidats recommandés par l’IA">
    <div className="rq-ai-candidates-heading"><div><span><Icon name="star" size={12} />CLASSEMENT EXPLICABLE</span><h3>Matching intelligent</h3><p>Analyse fondée sur les critères professionnels de la mission. La décision reste entièrement au recruteur.</p></div><div className="rqa-match-summary"><b>{eligible.length}</b> recommandé{eligible.length > 1 ? "s" : ""}<i /> <b>{ineligible.length}</b> non éligible{ineligible.length > 1 ? "s" : ""}</div></div>
    {eligible.length > 0 && <div className="rqa-candidate-section"><h4><span className="is-fit"><Icon name="check" size={13} /></span>Profils recommandés <small>{eligible.length}</small></h4><div className="rq-ai-candidate-grid">{eligible.slice(0, 3).map(candidate => <CandidateCard key={candidate.id} candidate={candidate} />)}</div></div>}
    {ineligible.length > 0 && <details className="rqa-ineligible-section"><summary><span><Icon name="shield" size={15} />Candidats non éligibles</span><b>{ineligible.length}</b><Icon name="chevronDown" size={15} /></summary><div className="rq-ai-candidate-grid">{ineligible.slice(0, 3).map(candidate => <CandidateCard key={candidate.id} candidate={candidate} />)}</div></details>}
  </section>;
}
