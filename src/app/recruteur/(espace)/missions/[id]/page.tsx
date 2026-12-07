import { ownedMission } from "@/lib/recruiter-data";
import { Badge, formatDate } from "@/components/recruiter/ui";
import MissionActions from "@/components/recruiter/MissionActions";
import BackButton from "@/components/ui/BackButton";
import SoftIcon from "@/components/SoftIcon";
import Icon from "@/components/recruiter/Icon";
import { categoryIcon } from "@/components/category-icon";
import "./mission-detail.css";

export default async function MissionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const m = await ownedMission((await params).id);
  const hasEngagements = m.applications.some(({ engagement }) => engagement && engagement.status !== "CANCELLED");
  const skills = m.skills?.split(/[,;\n]/).map(skill => skill.trim()).filter(Boolean) ?? [];
  const location = [m.address, m.city].filter(Boolean).join(", ") || "Non renseigné";
  const pay = m.pay === null ? "Non renseignée" : `${m.pay.toLocaleString("fr-TN")} TND`;
  return <div className="rmd-page">
    <BackButton fallback="/recruteur/missions" label="Retour aux missions" />
    <section className="rmd-hero" aria-labelledby="mission-title"><div className="rmd-hero-main"><SoftIcon name={categoryIcon(m.category)} tone="yellow" size={42} /><div className="rmd-hero-copy"><p>MISSION #{m.id} · {m.category || "Catégorie non renseignée"}</p><h1 id="mission-title">{m.title}</h1><span>Créée le {formatDate(m.createdAt)}</span></div></div><div className="rmd-hero-actions"><Badge status={m.status} /></div></section>
    <section className="rmd-stats" aria-label="Indicateurs de la mission"><article className="rmd-stat rmd-stat-pay"><SoftIcon name="briefcase" tone="yellow" size={27} /><div><span>Rémunération</span><strong>{pay}</strong><small>Par travailleur</small></div></article><article className="rmd-stat rmd-stat-capacity"><SoftIcon name="people" tone="sky" size={27} /><div><span>Places occupées</span><strong>{m.applications.length} <i>/ {m.capacity}</i></strong><small>{Math.max(0, m.capacity - m.applications.length)} place(s) disponible(s)</small></div></article><article className="rmd-stat rmd-stat-applications"><SoftIcon name="document" tone="glass" size={27} /><div><span>Candidatures</span><strong>{m._count.applications}</strong><small>Reçues pour cette mission</small></div></article></section>
    <div className="rmd-content-grid">
      <section className="rmd-card rmd-practical" aria-labelledby="practical-title"><header><SoftIcon name="calendar" tone="sky" size={24} /><div><p>ORGANISATION</p><h2 id="practical-title">Informations pratiques</h2></div></header><dl><div><dt><Icon name="calendar" size={17} />Date</dt><dd>{formatDate(m.date)}</dd></div><div><dt><Icon name="clock" size={17} />Horaires <small>· Tunisie</small></dt><dd>{m.startTime || "—"} – {m.endTime || "—"}</dd></div><div className="rmd-location"><dt><Icon name="pin" size={17} />Localisation</dt><dd>{location}</dd></div><div><dt><Icon name="briefcase" size={17} />Rémunération</dt><dd>{pay}</dd></div></dl></section>
      <section className="rmd-card rmd-description" aria-labelledby="description-title"><header><SoftIcon name="document" tone="glass" size={24} /><div><p>LA MISSION</p><h2 id="description-title">Description</h2></div></header><p className="rmd-description-text">{m.description}</p></section>
      <section className="rmd-card rmd-profile" aria-labelledby="profile-title"><header><SoftIcon name="user" tone="yellow" size={24} /><div><p>PROFIL IDÉAL</p><h2 id="profile-title">Profil recherché</h2></div></header><div className="rmd-experience"><span>Expérience souhaitée</span><p>{m.experience || "Non précisée"}</p></div><div className="rmd-skills"><span>Compétences souhaitées</span>{skills.length ? <ul>{skills.map((skill, index) => <li key={`${skill}-${index}`}><Icon name="check" size={14} />{skill}</li>)}</ul> : <p>Non renseignées</p>}</div></section>
    </div>
    <section className="rmd-actions" aria-label="Actions sur la mission"><div><p>ACTIONS DE LA MISSION</p><span>Gérez cette mission selon son état actuel.</span></div><MissionActions id={m.id} status={m.status} hasEngagements={hasEngagements} /></section>
  </div>;
}
