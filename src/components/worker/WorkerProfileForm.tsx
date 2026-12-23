"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { workerProfileSchema } from "@/lib/worker-validation";
import { escoSkills, normalizeSkill } from "@/lib/esco-skills";
import ProfileImageInput from "@/components/recruiter/ProfileImageInput";
import Icon from "@/components/recruiter/Icon";
import { ProfileIdentityCard, ProfileSection } from "@/components/profile/ProfileUI";

type SuggestedSkill = { skillId?: string; name: string; evidence?: string; confidence?: number; aboveThreshold?: boolean; source: "manual" | "ml" | "structured"; selected: boolean };
type SelectedSkill = { skillId?: string; name: string; source: "manual" | "ml" | "structured" };
type Profile = { avatarUrl: string | null; firstName: string; name: string; city: string | null; skills: string | null; experience: string | null; languages: string | null; bio: string | null; workerSkills: { source: string; skill: { name: string; aliases: string | null } }[] };

export default function WorkerProfileForm({ profile, ml1Enabled }: { profile: Profile; ml1Enabled: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false), [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(""), [analysisNotice, setAnalysisNotice] = useState(""), [saved, setSaved] = useState(false);
  const [experience, setExperience] = useState(profile.experience || ""), [skillQuery, setSkillQuery] = useState("");
  const [skills, setSkills] = useState<SelectedSkill[]>(() => {
    const structured = profile.workerSkills.map(item => ({ name: item.skill.name, skillId: item.skill.aliases || undefined, source: "structured" as const }));
    const legacy = (profile.skills || "").split(/[,;\n•]+/).map(name => name.trim()).filter(Boolean).map(name => ({ name, source: "structured" as const }));
    return [...new Map([...legacy, ...structured].map(item => [normalizeSkill(item.name), item])).values()];
  });
  const [suggestions, setSuggestions] = useState<SuggestedSkill[]>([]);
  const selectedCount = useMemo(() => suggestions.filter(item => item.selected && item.name.trim()).length, [suggestions]);
  const matchingSkills = useMemo(() => {
    const query = normalizeSkill(skillQuery); if (!query) return [];
    const selected = new Set(skills.flatMap(item => [item.skillId || "", normalizeSkill(item.name)]));
    return escoSkills.filter(skill => !selected.has(skill.id) && !selected.has(normalizeSkill(skill.name)) && normalizeSkill(`${skill.name} ${skill.category}`).includes(query)).slice(0, 8);
  }, [skillQuery, skills]);
  const profileFields = [profile.firstName, profile.name, profile.city, profile.languages, profile.avatarUrl, skills.length, profile.experience, profile.bio];
  const [completion, setCompletion] = useState(() => Math.round(profileFields.filter(value => String(value ?? "").trim()).length / profileFields.length * 100));

  function updateCompletion(form: HTMLFormElement) { const data = new FormData(form); const fields = ["firstName", "name", "city", "languages", "avatarUrl", "skills", "experience", "bio"].map(name => String(data.get(name) ?? "").trim()); setCompletion(Math.round(fields.filter(Boolean).length / fields.length * 100)); }
  function addSkill(skill: (typeof escoSkills)[number]) { if (skills.some(item => item.skillId === skill.id || normalizeSkill(item.name) === normalizeSkill(skill.name))) return; setSkills(current => [...current, { skillId: skill.id, name: skill.name, source: "manual" }]); setSkillQuery(""); setSaved(false); }
  function removeSkill(skill: SelectedSkill) { const key = skill.skillId || normalizeSkill(skill.name); setSkills(current => current.filter(item => (item.skillId || normalizeSkill(item.name)) !== key)); setSaved(false); }
  async function analyzeExperience() {
    if (!ml1Enabled || analyzing) return; setError(""); setAnalysisNotice(""); setAnalyzing(true);
    try { const response = await fetch("/api/travailleur/competences/analyser", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ experience }) }); const data = await response.json(); if (!response.ok) { setError(data.error || "Analyse impossible"); return; } const incoming: SuggestedSkill[] = data.skills.map((item: { skillId: string; name: string; confidence: number; aboveThreshold: boolean; source: "ml" }) => ({ ...item, selected: item.aboveThreshold })); setSuggestions(current => [...new Map([...current, ...incoming].map(item => [normalizeSkill(item.name), item])).values()]); setAnalysisNotice(data.notice || `${incoming.length} compétence(s) proposée(s). Vérifiez-les avant l’enregistrement.`); }
    catch { setError("Connexion au service d’analyse impossible. Veuillez réessayer."); } finally { setAnalyzing(false); }
  }
  function updateSuggestion(index: number, patch: Partial<SuggestedSkill>) { setSaved(false); setSuggestions(items => items.map((item, current) => current === index ? { ...item, ...patch } : item)); }
  function removeSuggestion(index: number) { setSaved(false); setSuggestions(items => items.filter((_, current) => current !== index)); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return; setSaved(false); setError("");
    const skillsText = skills.map(item => item.name).join(", "); const parsed = workerProfileSchema.safeParse({ ...Object.fromEntries(new FormData(event.currentTarget)), skills: skillsText, experience }); if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    const confirmed = suggestions.filter(item => item.selected && item.name.trim()).map(item => ({ name: item.name.trim(), skillId: item.skillId, evidence: item.evidence, source: item.source })); const selectedSkills = [...new Map([...skills, ...confirmed].map(item => [normalizeSkill(item.name), item])).values()].slice(0, 30); setPending(true);
    try { const response = await fetch("/api/travailleur/profil", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...parsed.data, selectedSkills }) }); const data = await response.json(); if (!response.ok) { setError(data.error || "Enregistrement impossible"); return; } setSkills(data.workerSkills.map((item: { skill: { name: string; aliases: string | null } }) => ({ name: item.skill.name, skillId: item.skill.aliases || undefined, source: "structured" as const }))); setSuggestions([]); setSaved(true); router.refresh(); }
    catch { setError("Connexion au serveur impossible. Veuillez réessayer."); } finally { setPending(false); }
  }

  const fullName = `${profile.firstName} ${profile.name}`.trim();
  return <form className="rq-form qj-profile-form qj-worker-profile" onSubmit={submit} onChange={event => { const form = event.currentTarget; setSaved(false); requestAnimationFrame(() => updateCompletion(form)); }} aria-busy={pending}>
    <ProfileIdentityCard avatarUrl={profile.avatarUrl} name={fullName} role="Travailleur" completion={completion} details={<><span>{profile.city || "Ville à renseigner"}</span><span>{profile.languages || "Langues à renseigner"}</span></>} />
    <fieldset disabled={pending} className="wk-fieldset"><legend className="sr-only">Profil professionnel</legend>
      <ProfileSection title="Informations professionnelles" icon="people"><div className="rq-form-grid"><label className="rq-field">Prénom<input name="firstName" required maxLength={80} autoComplete="given-name" defaultValue={profile.firstName} /></label><label className="rq-field">Nom<input name="name" required minLength={2} maxLength={80} autoComplete="family-name" defaultValue={profile.name} /></label><label className="rq-field">Ville<input name="city" required maxLength={100} autoComplete="address-level2" defaultValue={profile.city || ""} placeholder="Ex. Tunis" /></label><label className="rq-field">Langues<input name="languages" required maxLength={1000} defaultValue={profile.languages || ""} placeholder="Ex. Arabe, français, anglais" /></label><ProfileImageInput initialValue={profile.avatarUrl} label="Photo (facultatif)" /></div></ProfileSection>
      <div className="qj-profile-split"><ProfileSection title="Compétences et expérience" icon="briefcase"><div className="rq-form-grid">
        <div className="rq-field rq-span-2 wk-esco-field"><span>Rechercher une compétence ESCO</span><div className="wk-esco-search"><Icon name="search" size={17} /><input type="search" role="combobox" value={skillQuery} onChange={event => setSkillQuery(event.target.value)} placeholder="Ex. Accueil client, Excel, préparation de commandes" autoComplete="off" aria-autocomplete="list" aria-controls="worker-skill-options" aria-expanded={matchingSkills.length > 0} /></div>{matchingSkills.length > 0 && <ul id="worker-skill-options" className="wk-esco-options" role="listbox">{matchingSkills.map(skill => <li key={skill.id}><button type="button" role="option" aria-selected="false" onClick={() => addSkill(skill)}><span>{skill.name}</span><small>{skill.category}</small></button></li>)}</ul>}<small>Recherchez par nom ou catégorie, puis sélectionnez une ou plusieurs compétences.</small></div>
        <div className="rq-span-2 wk-my-skills"><strong>Mes compétences</strong>{skills.length ? <div className="wk-selected-skills">{skills.map(skill => <span key={skill.skillId || normalizeSkill(skill.name)}>{skill.name}<button type="button" onClick={() => removeSkill(skill)} aria-label={`Supprimer ${skill.name}`}>×</button></span>)}</div> : <p>Aucune compétence sélectionnée.</p>}<input type="hidden" name="skills" value={skills.map(item => item.name).join(", ")} /></div>
        <label className="rq-field rq-span-2" htmlFor="worker-experience">Expériences professionnelles (facultatif)<textarea id="worker-experience" name="experience" maxLength={5000} value={experience} onChange={event => setExperience(event.target.value)} placeholder="Décrivez vos postes, missions, tâches et leur durée." /></label>
      </div></ProfileSection><aside className="qj-profile-ai-card"><span>✦ Assistant compétences</span><h2>Valorisez votre expérience</h2><p>{ml1Enabled ? "Le modèle expérimental propose des compétences sans les ajouter automatiquement. Vous gardez le dernier mot." : "Les suggestions automatiques sont temporairement désactivées. La saisie manuelle reste disponible."}</p><button type="button" className="rq-button wk-ai-button" onClick={analyzeExperience} disabled={!ml1Enabled || analyzing || pending}>{analyzing ? "Analyse en cours…" : ml1Enabled ? "Analyser mon expérience" : "Suggestions indisponibles"}</button>{analysisNotice && <p className="wk-analysis-notice" role="status">{analysisNotice}</p>}</aside></div>
      {ml1Enabled && suggestions.length > 0 && <ProfileSection title="Compétences proposées" icon="check" description={`${selectedCount} sélectionnée(s)`}><div className="wk-skill-review" aria-label="Compétences proposées"><div className="wk-skill-badges">{suggestions.map((item, index) => <div className={`wk-skill-badge ${item.selected ? "is-selected" : ""}`} key={`${normalizeSkill(item.name)}-${index}`}><label className="wk-skill-choice"><input type="checkbox" checked={item.selected} onChange={event => updateSuggestion(index, { selected: event.target.checked })} /><span className="sr-only">Sélectionner</span></label><input aria-label={`Modifier la compétence ${item.name}`} value={item.name} maxLength={60} onChange={event => { const match = escoSkills.find(skill => normalizeSkill(skill.name) === normalizeSkill(event.target.value)); updateSuggestion(index, { name: event.target.value, skillId: match?.id }); }} /><button type="button" onClick={() => removeSuggestion(index)} aria-label={`Refuser la suggestion ${item.name}`}>×</button>{item.source === "ml" && <small>{typeof item.confidence === "number" ? `Score ${Math.round(item.confidence * 100)} % · ` : ""}{item.aboveThreshold ? "au-dessus du seuil" : "sous le seuil · non présélectionnée"}</small>}</div>)}</div></div></ProfileSection>}
      <ProfileSection title="À propos de vous" icon="document"><label className="rq-field">Présentation personnelle (facultatif)<textarea name="bio" maxLength={3000} defaultValue={profile.bio || ""} placeholder="Présentez-vous en quelques mots aux recruteurs…" /></label></ProfileSection>
    </fieldset>{error && <p className="rq-error" role="alert">{error}</p>}{saved && <p className="rq-success" role="status">Votre profil professionnel et vos compétences ont été enregistrés.</p>}<div className="rq-form-actions qj-profile-save"><button className="rq-button rq-primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer mon profil"}</button></div>
  </form>;
}
