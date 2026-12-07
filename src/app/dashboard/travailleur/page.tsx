import Link from "next/link";
import { workerDashboardData } from "@/lib/dashboard-data";
import { requirePageRole } from "@/lib/authorization";
import { EmptyState, formatDate } from "@/components/recruiter/ui";
import DashboardStat from "@/components/DashboardStat";
import Icon, { type IconName } from "@/components/recruiter/Icon";
import MissionCard from "@/components/worker/MissionCard";
import { recommendMissionsForWorker } from "@/lib/matching-service";
import MlRecoveryRefresh from "@/components/MlRecoveryRefresh";

export default async function WorkerDashboard() {
  const user = await requirePageRole(["TRAVAILLEUR"]);
  const [data, recommendations] = await Promise.all([workerDashboardData(user.id), recommendMissionsForWorker(user.id, 4)]);
  const { profile, published, applications, selected } = data;
  const complete = !!(profile.city?.trim() && profile.skills?.trim() && profile.languages?.trim());
  const payKnown = data.completed === 0 || data.missingPay < data.completed;
  const stats: [string, string | number, number | null, string, IconName, string][] = [
    ["Missions réalisées", data.completed, data.completed, "completed", "check", "Candidatures acceptées sur des missions terminées"],
    ["Candidatures en attente", data.pending, data.pending, "pending", "briefcase", `Missions publiées, complètes ou clôturées · ${applications} candidature(s) au total`],
    ["Prochaines missions confirmées", data.upcomingCount, data.upcomingCount, "upcoming", "calendar", `${selected} candidature(s) acceptée(s), toutes dates confondues`],
    ["Note moyenne", data.averageRating === null ? "Aucun avis" : `${data.averageRating.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / 5`, data.averageRating, "rating", "user", `${data.reviewCount} évaluation(s) enregistrée(s)`],
    ["Rémunération déclarée", payKnown ? `${data.declaredPay.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} TND` : "Non renseignée", payKnown ? data.declaredPay : null, "declaredPay", "briefcase", `Montants des missions terminées, sans preuve de paiement${data.missingPay ? ` · ${data.missingPay} montant(s) non renseigné(s)` : ""}`],
    ["Missions disponibles", published, published, "available", "search", "À venir, publiées et sans candidature de votre part"],
  ];

  return <div className="wk-dashboard">
    <header className="wk-dashboard-hero"><div><span>À VOUS DE JOUER</span><h1>Bonjour, {user.firstName || user.name}</h1><p>Trouvez votre prochaine mission et suivez votre activité en toute simplicité.</p></div><Link className="rq-button rq-primary" href="/dashboard/travailleur/missions"><Icon name="search" size={17} />Trouver une mission</Link></header>
    <div className="rq-stats wk-stats">{stats.map(([label, value, rawValue, metric, icon, description]) => <DashboardStat key={metric} {...{ label, value, rawValue, metric, icon, description }} ratingCount={metric === "rating" ? data.reviewCount : undefined} />)}</div>
    <section className="wk-dashboard-upcoming"><header><span><Icon name="calendar" size={20} /></span><div><h2>Prochaines missions confirmées</h2><p>Vos missions acceptées à venir.</p></div></header><div className="wk-dashboard-upcoming-content">{data.upcoming.length ? data.upcoming.map(m => <Link key={m.id} className="rq-upcoming" href={`/dashboard/travailleur/candidatures/${m.applications[0].id}`}><span className="rq-date-tile"><strong>{m.date?.getUTCDate()}</strong>{m.date?.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span><div><h3>{m.title}</h3>{m.applications[0].recruitmentOrigin === "REPLACEMENT" && <span className="wk-replacement-label">Recruté par remplacement</span>}<p>{formatDate(m.date)} · {m.startTime}–{m.endTime} · {m.city || "Lieu à préciser"}</p></div><Icon name="arrow" size={15} /></Link>) : <div className="wk-dashboard-empty"><Icon name="calendar" size={20} /><span><strong>Aucune mission confirmée à venir</strong><small>Vos prochaines missions apparaîtront ici.</small></span></div>}</div></section>
    <div className="wk-profile-notice"><div><strong>{complete ? "Votre profil est prêt à vous présenter" : "Faites découvrir vos talents"}</strong><p>{complete ? "Gardez vos informations à jour pour recevoir les bonnes opportunités." : "Complétez votre ville, vos compétences et vos langues."}</p></div><Link className="rq-button" href="/dashboard/travailleur/profil">{complete ? "Voir mon profil" : "Compléter mon profil"}<Icon name="arrow" size={15} /></Link></div>
    <section className="wk-recommendations wk-dashboard-recommendations" aria-labelledby="dashboard-recommendations"><div className="rq-panel-heading"><div><span className="wk-aurora-kicker">MATCHING INTELLIGENT</span><h2 id="dashboard-recommendations">Missions recommandées pour vous</h2><p>Sélectionnées selon votre profil, vos indisponibilités déclarées et vos engagements existants.</p></div><Link className="rq-link" href="/dashboard/travailleur/missions">Voir toutes les missions <Icon name="arrow" size={14} /></Link></div>
      <MlRecoveryRefresh active={Boolean(recommendations.mlUnavailable) && recommendations.mlStatus !== "disabled"} />
      {recommendations.mlUnavailable && <p className="rq-notice">{recommendations.mlStatus === "disabled" ? "Les recommandations personnalisées ne sont pas activées. Les missions classiques restent accessibles." : recommendations.mlStatus === "loading" ? "Les modèles de recommandation sont en cours de chargement. Les résultats apparaîtront automatiquement." : "Le service de recommandations est temporairement indisponible. La reconnexion est automatique et les missions classiques restent accessibles."}</p>}
      {recommendations.length ? <div className="wk-dashboard-missions-grid">{recommendations.slice(0, 6).map(m => <MissionCard key={m.id} mission={m} match={m.match} dashboard />)}</div> : <div className="rq-panel"><EmptyState icon="search" title="Aucune recommandation compatible">Complétez votre profil ou revenez lorsque de nouvelles missions compatibles seront publiées.</EmptyState></div>}
    </section>
    <Link className="rq-quick" href="/dashboard/travailleur/candidatures"><span><Icon name="briefcase" /></span><div><strong>Suivre mes candidatures</strong><p>Consultez les réponses des recruteurs et l’évolution de vos candidatures.</p></div><Icon name="arrow" size={17} /></Link>
  </div>;
}
