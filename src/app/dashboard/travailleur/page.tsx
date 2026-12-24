import Link from "next/link";
import { workerDashboardData } from "@/lib/dashboard-data";
import { requirePageRole } from "@/lib/authorization";
import { EmptyState } from "@/components/recruiter/ui";
import DashboardStat from "@/components/DashboardStat";
import Icon, { type IconName } from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import MissionCard from "@/components/worker/MissionCard";
import { recommendMissionsForWorker } from "@/lib/matching-service";
import MlRecoveryRefresh from "@/components/MlRecoveryRefresh";
import { LineChart, DonutChart } from "@/components/admin/DashboardCharts";
import "@/components/admin/admin-dashboard.css";

const statusLabels: Record<string, string> = { ACCEPTED: "Acceptées", PENDING: "En attente", REJECTED: "Refusées", CANCELLED: "Annulées" };
const statusColors: Record<string, string> = { ACCEPTED: "#31c98a", PENDING: "#ffcc32", REJECTED: "#fa7197", CANCELLED: "#39b8f6" };

export default async function WorkerDashboard() {
  const user = await requirePageRole(["TRAVAILLEUR"]);
  const [data, recommendations] = await Promise.all([workerDashboardData(user.id), recommendMissionsForWorker(user.id, 4)]);
  const { profile, published, applications, selected } = data;
  const complete = Boolean(profile.city?.trim() && profile.skills?.trim() && profile.languages?.trim());
  const profileFields = [profile.city, profile.skills, profile.languages].filter(value => value?.trim()).length;
  const profileProgress = Math.round(profileFields / 3 * 100);
  const payKnown = data.completed === 0 || data.missingPay < data.completed;
  const stats: [string, string | number, number | null, string, IconName, string][] = [
    ["Missions réalisées", data.completed, data.completed, "completed", "check", "Missions acceptées et terminées"],
    ["Candidatures", applications, applications, "applications", "briefcase", `${data.pending} en attente actuellement`],
    ["À venir", data.upcomingCount, data.upcomingCount, "upcoming", "calendar", `${selected} acceptée(s), toutes dates confondues`],
    ["Note moyenne", data.averageRating === null ? "Aucun avis" : `${data.averageRating.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} / 5`, data.averageRating, "rating", "star", `${data.reviewCount} évaluation(s) publiée(s)`],
    ["Rémunération déclarée", payKnown ? `${data.declaredPay.toLocaleString("fr-TN", { maximumFractionDigits: 3 })} TND` : "Non renseignée", payKnown ? data.declaredPay : null, "declaredPay", "briefcase", "Total des missions terminées"],
  ];
  const statusPoints = data.charts.statuses.map(group => ({ label: statusLabels[group.status] || group.status, value: group.count, color: statusColors[group.status] || "#a45bfa" }));

  return <div className="wk-dashboard">
    <header className="wk-dashboard-hero">
      <div className="wk-hero-copy"><span className="wk-hero-kicker">MON ESPACE QUICKJOB</span><h1>Bonjour, {user.firstName || user.name}</h1><p>Votre activité, vos prochaines missions et les meilleures opportunités réunies au même endroit.</p><div className="wk-hero-actions"><Link className="rq-button rq-primary" href="/dashboard/travailleur/missions"><Icon name="search" size={17} />Trouver une mission</Link><Link className="rq-button" href="/dashboard/travailleur/candidatures">Mes candidatures</Link></div></div>
      <div className="wk-hero-art" aria-hidden="true"><SoftIcon name="briefcase" size={66} /><SoftIcon name="star" size={34} tone="yellow" /><SoftIcon name="check" size={28} /></div>
      <div className="wk-hero-availability"><span className="wk-live-dot" />{published} mission{published > 1 ? "s" : ""} disponible{published > 1 ? "s" : ""}</div>
    </header>

    <div className="rq-stats wk-stats">{stats.map(([label, value, rawValue, metric, icon, description]) => <DashboardStat key={metric} {...{ label, value, rawValue, metric, icon, description }} ratingCount={metric === "rating" ? data.reviewCount : undefined} />)}</div>

    <div className="wk-dashboard-overview">
      <section className="wk-dashboard-panel wk-activity-panel"><div className="wk-panel-heading"><div><span className="wk-section-kicker">VOTRE ACTIVITÉ</span><h2>Candidatures sur 6 mois</h2><p>Uniquement les candidatures réellement envoyées.</p></div><SoftIcon name="chart" size={20} /></div><LineChart points={data.charts.applications} /></section>
      <section className="wk-dashboard-panel wk-status-panel"><div className="wk-panel-heading"><div><span className="wk-section-kicker">RÉPARTITION</span><h2>Statut des candidatures</h2><p>Vue d’ensemble de vos démarches.</p></div><SoftIcon name="briefcase" size={20} /></div><DonutChart points={statusPoints} label="Candidatures" /></section>
      <section className="wk-dashboard-panel wk-upcoming-panel"><div className="wk-panel-heading"><div><span className="wk-section-kicker">AGENDA</span><h2>Prochaines missions</h2><p>Vos missions confirmées à venir.</p></div><SoftIcon name="calendar" size={20} /></div><div className="wk-upcoming-list">{data.upcoming.length ? data.upcoming.map(m => <Link key={m.id} className="wk-upcoming-item" href={`/dashboard/travailleur/candidatures/${m.applications[0].id}`}><span className="rq-date-tile"><strong>{m.date?.getUTCDate()}</strong>{m.date?.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" })}</span><div><h3>{m.title}</h3>{m.applications[0].recruitmentOrigin === "REPLACEMENT" && <span className="wk-replacement-label">Remplacement</span>}<p>{m.startTime}–{m.endTime} · {m.city || "Lieu à préciser"}</p></div><Icon name="arrow" size={15} /></Link>) : <div className="wk-dashboard-empty"><SoftIcon name="calendar" size={19} /><span><strong>Aucune mission confirmée</strong><small>Vos prochaines missions apparaîtront ici.</small></span></div>}</div></section>
    </div>

    <section className="wk-profile-card"><div className="wk-profile-icon"><SoftIcon name="user" size={30} /></div><div className="wk-profile-copy"><span className="wk-section-kicker">PROFIL PROFESSIONNEL</span><strong>{complete ? "Votre profil est prêt à vous présenter" : "Donnez plus de force à votre profil"}</strong><p>{complete ? "Gardez vos informations à jour pour des recommandations toujours pertinentes." : "Renseignez votre ville, vos compétences et vos langues pour améliorer la pertinence des missions proposées."}</p></div><div className="wk-profile-progress" aria-label={`Profil renseigné à ${profileProgress} %`}><div><span style={{ width: `${profileProgress}%` }} /></div><strong>{profileProgress}%</strong></div><Link className="rq-button" href="/dashboard/travailleur/profil">{complete ? "Voir mon profil" : "Compléter mon profil"}<Icon name="arrow" size={15} /></Link></section>

    <section className="wk-recommendations wk-dashboard-recommendations" aria-labelledby="dashboard-recommendations"><div className="rq-panel-heading"><div><span className="wk-aurora-kicker">MATCHING INTELLIGENT</span><h2 id="dashboard-recommendations">Missions recommandées pour vous</h2><p>Compatibilité calculée à partir de votre profil et des contraintes réelles de chaque mission.</p></div><Link className="rq-link" href="/dashboard/travailleur/missions">Voir toutes les missions <Icon name="arrow" size={14} /></Link></div>
      <MlRecoveryRefresh active={Boolean(recommendations.mlUnavailable) && recommendations.mlStatus !== "disabled"} />
      {recommendations.mlUnavailable && <p className="rq-notice">{recommendations.mlStatus === "disabled" ? "Les recommandations personnalisées ne sont pas activées. Les missions classiques restent accessibles." : recommendations.mlStatus === "loading" ? "Les modèles de recommandation sont en cours de chargement. Les résultats apparaîtront automatiquement." : "Le service de recommandations est temporairement indisponible. La reconnexion est automatique et les missions classiques restent accessibles."}</p>}
      {recommendations.length ? <div className="wk-dashboard-missions-grid">{recommendations.slice(0, 6).map(m => <MissionCard key={m.id} mission={m} match={m.match} dashboard />)}</div> : <div className="wk-recommendations-empty"><EmptyState icon="search" title="Aucune recommandation compatible">Complétez votre profil ou revenez lorsque de nouvelles missions compatibles seront publiées.</EmptyState></div>}
    </section>
    <Link className="rq-quick wk-dashboard-quick" href="/dashboard/travailleur/candidatures"><span><SoftIcon name="briefcase" size={22} /></span><div><strong>Suivre mes candidatures</strong><p>Consultez les réponses des recruteurs et l’évolution de vos candidatures.</p></div><Icon name="arrow" size={17} /></Link>
  </div>;
}
