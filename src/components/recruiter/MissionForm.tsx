"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { missionFormSchema } from "@/lib/recruiter-validation";
import { formatDinars } from "@/lib/financial-amounts";
import Icon from "./Icon";
import { tunisToday } from "@/lib/schedule-time";
import SoftIcon from "@/components/SoftIcon";
import { categoryIcon } from "@/components/category-icon";

export type MissionFormValues = { id: number; title: string; description: string; category: string | null; city: string | null; address: string | null; date: string; startTime: string | null; endTime: string | null; pay: number | null; capacity: number; skills: string | null; experience: string | null; status: string };
export default function MissionForm({ mission, categories, premium = false }: { mission?: MissionFormValues; categories: string[]; premium?: boolean }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [pay, setPay] = useState(String(mission?.pay ?? ""));
  const [capacity, setCapacity] = useState(String(mission?.capacity ?? 1));
  const [estimate, setEstimate] = useState<{ commissionBps: number; commissionMillimes: number; missionTotalMillimes: number } | null>(null);
  const [estimateError, setEstimateError] = useState(false);
  const [preview, setPreview] = useState({ title: mission?.title || "Votre prochaine mission", category: mission?.category || "Catégorie", city: mission?.city || "Ville à préciser", date: mission?.date || "", startTime: mission?.startTime || "", endTime: mission?.endTime || "", skills: mission?.skills || "" });
  useEffect(() => {
    if (mission && mission.status !== "DRAFT") return;
    if (pay === "" || Number(pay) < 0 || Number(pay) > 1_000_000 ||
        !Number.isInteger(Number(capacity)) || Number(capacity) < 1 || Number(capacity) > 1000) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/recruteur/finance/estimation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pay: Number(pay), capacity: Number(capacity) }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        const result = await response.json();
        if (!controller.signal.aborted) setEstimate(result);
      } catch {
        if (!controller.signal.aborted) setEstimateError(true);
      }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mission, pay, capacity]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const mode = submitter?.value === "DRAFT" ? "DRAFT" : "PUBLISHED";
    const parsed = missionFormSchema.safeParse({ ...values, pay: Number(values.pay), capacity: Number(values.capacity), status: mode });
    if (!parsed.success) { setError(parsed.error.issues.map(i => i.message).join(" · ")); return; }
    setError(""); setPending(true);
    const payload: Record<string, unknown> = { ...parsed.data };
    if (mission && mission.status !== "DRAFT") delete payload.status;
    try {
      const response = await fetch(mission ? `/api/missions/${mission.id}` : "/api/missions", { method: mission ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Enregistrement impossible"); return; }
      router.push(`/recruteur/missions/${mission?.id ?? result.id}`);
    } catch { setError("Connexion au serveur impossible. Réessayez."); }
    finally { setPending(false); }
  }
  const formEvents = { onInput: (event: FormEvent<HTMLFormElement>) => {
    const values = new FormData(event.currentTarget);
    setPreview({ title: String(values.get("title") || "Votre prochaine mission"), category: String(values.get("category") || "Catégorie"), city: String(values.get("city") || "Ville à préciser"), date: String(values.get("date") || ""), startTime: String(values.get("startTime") || ""), endTime: String(values.get("endTime") || ""), skills: String(values.get("skills") || "") });
  }, onChange: (event: FormEvent<HTMLFormElement>) => {
    const input: EventTarget = event.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.name !== "pay" && input.name !== "capacity") return;
    setEstimate(null);
    setEstimateError(false);
    if (input.name === "pay") setPay(input.value);
    else setCapacity(input.value);
  }};
  if (premium) return <form className="rq-form rq-publish-form" onSubmit={submit} aria-busy={pending} {...formEvents}>
    <div className="rq-publish-layout"><div className="rq-publish-sections">
      <div className="rq-publish-notice"><Icon name="shield" size={18} /><span>Les dates et horaires suivent le fuseau de la Tunisie. La rémunération est indiquée par travailleur et par mission.</span></div>
      <fieldset disabled={pending} className="rq-publish-fieldset"><legend className="sr-only">Informations de la mission</legend>
        <section className="rq-publish-card rq-publish-general"><header><SoftIcon name="document" tone="sky" size={23} /><div><span>01</span><h2>Informations générales</h2><p>Présentez clairement le besoin et son contexte.</p></div></header><div className="rq-form-grid"><label className="rq-field rq-span-2">Titre de la mission<input name="title" required minLength={3} maxLength={160} defaultValue={mission?.title} placeholder="Ex. Serveurs pour un événement" /></label><label className="rq-field">Catégorie<select name="category" required defaultValue={mission?.category || ""}><option value="" disabled>Choisir une catégorie</option>{categories.map(c => <option key={c}>{c}</option>)}</select></label><label className="rq-field rq-span-2">Description<textarea name="description" required minLength={10} maxLength={10000} defaultValue={mission?.description} placeholder="Présentez les tâches, le contexte et les conditions de la mission…" /></label></div></section>
        <div className="rq-publish-pair"><section className="rq-publish-card"><header><SoftIcon name="pin" tone="yellow" size={23} /><div><span>02</span><h2>Localisation</h2><p>Indiquez le lieu exact de la mission.</p></div></header><div className="rq-form-grid"><label className="rq-field">Ville<input name="city" required maxLength={100} defaultValue={mission?.city || ""} placeholder="Ex. Tunis" /></label><label className="rq-field rq-span-2">Adresse<input name="address" required minLength={3} maxLength={250} defaultValue={mission?.address || ""} placeholder="Adresse exacte du lieu de la mission" /></label></div></section>
        <section className="rq-publish-card"><header><SoftIcon name="calendar" tone="sky" size={23} /><div><span>03</span><h2>Planification</h2><p>Définissez une journée et ses horaires.</p></div></header><div className="rq-form-grid"><label className="rq-field">Date<input name="date" type="date" min={tunisToday()} required defaultValue={mission?.date} /></label><label className="rq-field">Nombre de travailleurs<input name="capacity" type="number" required min={1} max={1000} step={1} defaultValue={mission?.capacity ?? 1} /></label><label className="rq-field">Heure de début<input name="startTime" type="time" required defaultValue={mission?.startTime || ""} /></label><label className="rq-field">Heure de fin<input name="endTime" type="time" required defaultValue={mission?.endTime || ""} /><small>Début et fin le même jour.</small></label></div></section></div>
        <div className="rq-publish-pair"><section className="rq-publish-card"><header><SoftIcon name="user" tone="glass" size={23} /><div><span>04</span><h2>Profil recherché</h2><p>Précisez les compétences utiles.</p></div></header><div className="rq-form-grid"><label className="rq-field rq-span-2">Compétences souhaitées<input name="skills" maxLength={1000} defaultValue={mission?.skills || ""} placeholder="Ex. Service, accueil, travail en équipe" /></label><label className="rq-field rq-span-2">Expérience souhaitée (facultatif)<textarea name="experience" maxLength={2000} defaultValue={mission?.experience || ""} placeholder="Précisez l’expérience utile pour cette mission…" /></label></div></section>
        <section className="rq-publish-card rq-publish-pay"><header><SoftIcon name="briefcase" tone="yellow" size={23} /><div><span>05</span><h2>Rémunération</h2><p>Montant total par travailleur.</p></div></header><label className="rq-field">Rémunération (TND)<input name="pay" type="number" required min={0} max={1000000} step="0.001" defaultValue={mission?.pay ?? ""} placeholder="0.000" /></label>{(!mission || mission.status === "DRAFT") && <div className="rq-publish-estimate" aria-live="polite">{estimate ? <span>Coût estimé : <strong>{formatDinars(estimate.missionTotalMillimes)}</strong><small>Commission {estimate.commissionBps / 100} % · {formatDinars(estimate.commissionMillimes)} par travailleur</small></span> : <span>{estimateError ? "Estimation temporairement indisponible." : "Renseignez le montant pour obtenir l’estimation réelle."}</span>}</div>}</section></div>
      </fieldset>
      {error && <p className="rq-error" role="alert">{error}</p>}
    </div><aside className="rq-publish-preview"><div className="rq-preview-sticky"><header><span>APERÇU EN DIRECT</span><h2>Votre mission</h2><p>Voici comment les informations principales seront présentées.</p></header><article className="rq-preview-mission"><div className="rq-preview-category"><SoftIcon name={categoryIcon(preview.category)} tone="yellow" size={25} /><span>{preview.category}</span></div><h3>{preview.title}</h3><div className="rq-preview-facts"><span><Icon name="pin" size={16} />{preview.city}</span><span><Icon name="calendar" size={16} />{preview.date ? new Date(`${preview.date}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "Date à préciser"}</span><span><Icon name="clock" size={16} />{preview.startTime && preview.endTime ? `${preview.startTime} – ${preview.endTime}` : "Horaires à préciser"}</span><span><Icon name="people" size={16} />{capacity || "1"} travailleur(s)</span></div>{preview.skills && <div className="rq-preview-skills">{preview.skills.split(/[,;]/).filter(Boolean).slice(0, 4).map((skill, index) => <span key={`${skill}-${index}`}>{skill.trim()}</span>)}</div>}<footer><div><small>Par travailleur</small><strong>{pay ? `${Number(pay).toLocaleString("fr-TN")} TND` : "— TND"}</strong></div><span>Brouillon</span></footer></article><div className="rq-preview-total"><span>Budget total estimé</span><strong>{estimate ? formatDinars(estimate.missionTotalMillimes) : "À calculer"}</strong><small>Calculé par le service financier QuickJob.</small></div></div></aside></div>
    <div className="rq-form-actions rq-publish-actions"><Link href="/recruteur/missions" className="rq-button"><Icon name="arrow" size={16} />Revenir aux missions</Link>{(!mission || mission.status === "DRAFT") && <button type="submit" value="DRAFT" className="rq-button" disabled={pending}>Enregistrer en brouillon</button>}<button type="submit" value="PUBLISHED" className="rq-button rq-primary" disabled={pending}><Icon name="plus" size={17} />{pending ? "Enregistrement…" : "Publier la mission"}</button></div>
  </form>;
  return <form className="rq-form" onSubmit={submit} aria-busy={pending} {...formEvents}>
    <div className="rq-notice"><Icon name="shield" size={17} /><span>Décrivez précisément votre besoin. Les dates et horaires sont ceux de la Tunisie ; la rémunération est exprimée par travailleur et par mission.</span></div>
    <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: 0 }}><legend className="sr-only">Informations de la mission</legend><div className="rq-form-grid">
      <label className="rq-field rq-span-2">Titre de la mission<input name="title" required minLength={3} maxLength={160} defaultValue={mission?.title} placeholder="Ex. Serveurs pour un événement" /></label>
      <label className="rq-field rq-span-2">Description<textarea name="description" required minLength={10} maxLength={10000} defaultValue={mission?.description} placeholder="Présentez les tâches, le contexte et les conditions de la mission…" /></label>
      <label className="rq-field">Catégorie<select name="category" required defaultValue={mission?.category || ""}><option value="" disabled>Choisir une catégorie</option>{categories.map(c => <option key={c}>{c}</option>)}{mission?.category && mission.status !== "DRAFT" && !categories.includes(mission.category) && <option>{mission.category}</option>}</select></label>
      <label className="rq-field">Ville<input name="city" required maxLength={100} defaultValue={mission?.city || ""} placeholder="Ex. Tunis" /></label>
      <label className="rq-field rq-span-2">Adresse<input name="address" required minLength={3} maxLength={250} defaultValue={mission?.address || ""} placeholder="Adresse exacte du lieu de la mission" /></label>
      <label className="rq-field">Date<input name="date" type="date" min={tunisToday()} required defaultValue={mission?.date} /></label>
      <label className="rq-field">Nombre de travailleurs<input name="capacity" type="number" required min={1} max={1000} step={1} defaultValue={mission?.capacity ?? 1} /></label>
      <label className="rq-field">Heure de début<input name="startTime" type="time" required defaultValue={mission?.startTime || ""} /></label>
      <label className="rq-field">Heure de fin<input name="endTime" type="time" required defaultValue={mission?.endTime || ""} /><small>La mission commence et se termine le même jour.</small></label>
      <label className="rq-field">Rémunération (TND)<input name="pay" type="number" required min={0} max={1000000} step="0.001" defaultValue={mission?.pay ?? ""} placeholder="0.000" /><small>Montant total par travailleur.</small></label>
      <label className="rq-field">Compétences souhaitées<input name="skills" maxLength={1000} defaultValue={mission?.skills || ""} placeholder="Ex. Service, accueil, travail en équipe" /></label>
      <label className="rq-field rq-span-2">Expérience souhaitée (facultatif)<textarea name="experience" maxLength={2000} defaultValue={mission?.experience || ""} placeholder="Précisez l’expérience utile pour cette mission…" /></label>
    </div></fieldset>
    {(!mission || mission.status === "DRAFT") && <div className="rq-notice" aria-live="polite">
      {estimate ? <span>Coût estimé pour {capacity} travailleur(s) · {formatDinars(estimate.missionTotalMillimes)}. Commission de {estimate.commissionBps / 100} %, soit {formatDinars(estimate.commissionMillimes)} par travailleur.</span> :
        <span>{estimateError ? "Estimation temporairement indisponible." : "Renseignez la rémunération et le nombre de travailleurs pour estimer le coût."}</span>}
    </div>}
    {error && <p className="rq-error" role="alert">{error}</p>}
    <div className="rq-form-actions"><Link href="/recruteur/missions" className="rq-button">Revenir aux missions</Link>{(!mission || mission.status === "DRAFT") && <button type="submit" value="DRAFT" className="rq-button" disabled={pending}>Enregistrer en brouillon</button>}<button type="submit" value="PUBLISHED" className="rq-button rq-primary" disabled={pending}><Icon name={mission && mission.status !== "DRAFT" ? "check" : "plus"} size={17} />{pending ? "Enregistrement…" : mission && mission.status !== "DRAFT" ? "Enregistrer les modifications" : "Publier la mission"}</button></div>
  </form>;
}
