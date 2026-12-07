"use client";
import Icon from "@/components/recruiter/Icon";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { recruiterProfileSchema } from "@/lib/recruiter-validation";
import ProfileImageInput from "./ProfileImageInput";
import { ProfileIdentityCard, ProfileSection } from "@/components/profile/ProfileUI";
type Profile = { address: string | null; name: string; firstName: string; email: string; phone: string; city: string | null; companyName: string | null; sector: string | null; bio: string | null; avatarUrl: string | null };
export default function ProfileForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const profileFields = [profile.firstName, profile.name, profile.companyName, profile.sector, profile.address, profile.city, profile.phone, profile.email, profile.bio, profile.avatarUrl];
  const [completion, setCompletion] = useState(() => Math.round(profileFields.filter(value => String(value ?? "").trim()).length / profileFields.length * 100));
  function updateCompletion(form: HTMLFormElement) {
    const data = new FormData(form);
    const fields = ["firstName", "name", "companyName", "sector", "address", "city", "phone", "avatarUrl", "bio"].map(name => String(data.get(name) ?? "").trim());
    fields.push(profile.email.trim());
    setCompletion(Math.round(fields.filter(Boolean).length / fields.length * 100));
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    setSaved(false); setError("");
    const parsed = recruiterProfileSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setPending(true);
    try {
      const response = await fetch("/api/recruteur/profil", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Enregistrement impossible"); return; }
      setSaved(true); router.refresh();
    } catch { setError("Connexion au serveur impossible. Réessayez."); }
    finally { setPending(false); }
  }
  const fullName = `${profile.firstName} ${profile.name}`.trim();
  return <form className="rq-form qj-profile-form qj-recruiter-profile" onSubmit={submit} onChange={event => { const form = event.currentTarget; setSaved(false); requestAnimationFrame(() => updateCompletion(form)); }} aria-busy={pending}><ProfileIdentityCard avatarUrl={profile.avatarUrl} name={profile.companyName || fullName} role="Recruteur" completion={completion} details={<><span>{profile.city || "Ville à renseigner"}</span><span>{profile.sector || "Secteur à renseigner"}</span></>} />
    <fieldset disabled={pending} className="wk-fieldset"><legend className="sr-only">Informations professionnelles</legend>
      <div className="qj-profile-columns"><ProfileSection title="Identité et activité" icon="people"><div className="rq-form-grid"><label className="rq-field">Prénom<input name="firstName" defaultValue={profile.firstName} required maxLength={80} autoComplete="given-name" /></label><label className="rq-field">Nom<input name="name" defaultValue={profile.name} required minLength={2} maxLength={80} autoComplete="family-name" /></label><label className="rq-field">Nom de l’entreprise (facultatif)<input name="companyName" defaultValue={profile.companyName || ""} maxLength={160} autoComplete="organization" /></label><label className="rq-field">Secteur d’activité<input required name="sector" defaultValue={profile.sector || ""} maxLength={100} placeholder="Ex. Restauration, événementiel…" /></label><ProfileImageInput initialValue={profile.avatarUrl} label="Logo ou photo (facultatif)" /></div></ProfileSection>
      <ProfileSection title="Coordonnées" icon="pin"><div className="rq-form-grid"><label className="rq-field rq-span-2">Adresse<input name="address" required minLength={3} maxLength={250} autoComplete="street-address" defaultValue={profile.address || ""} /></label><label className="rq-field">Ville<input name="city" defaultValue={profile.city || ""} maxLength={100} autoComplete="address-level2" /></label><label className="rq-field">Téléphone<input name="phone" type="tel" defaultValue={profile.phone} required maxLength={20} autoComplete="tel" /></label><label className="rq-field rq-span-2 qj-profile-email">Email<input type="email" value={profile.email} readOnly /><small>La modification de l’email nécessite une vérification et n’est pas encore disponible.</small></label></div></ProfileSection></div>
      <ProfileSection title="Présentation de votre activité" icon="document"><label className="rq-field">Présentation<textarea required name="bio" defaultValue={profile.bio || ""} maxLength={3000} placeholder="Présentez votre entreprise et les missions que vous proposez…" /></label></ProfileSection>
    </fieldset>{error && <p role="alert" className="rq-error">{error}</p>}{saved && <p role="status" className="rq-success">Votre profil a été enregistré.</p>}<div className="rq-form-actions qj-profile-save"><button disabled={pending} className="rq-button rq-primary"><Icon name="check" size={18} />{pending ? "Enregistrement…" : "Enregistrer mon profil"}</button></div>
  </form>;
}
