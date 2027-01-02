"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { CalendarData } from "@/lib/schedule-service";
import { availabilityInput, localParts, tunisToday } from "@/lib/schedule-time";
import Icon from "@/components/recruiter/Icon";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

type CalendarEvent = CalendarData["events"][number];
const labels: Record<string, string> = { AVAILABLE: "Disponible", UNAVAILABLE: "Indisponible", PENDING: "Candidature en attente", ACCEPTED: "Mission acceptée", COMPLETED: "Mission terminée" };

export default function WorkerCalendar({ data }: { data: CalendarData }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null), [editingId, setEditingId] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false), [deleting, setDeleting] = useState(false), [pending, setPending] = useState(false);
  const [error, setError] = useState(""), [saved, setSaved] = useState("");
  useEffect(() => {
    if (!modalOpen) return;
    const input = document.querySelector<HTMLInputElement>('.wk-calendar-modal-content input[name="date"]');
    if (input) input.min = tunisToday();
  }, [modalOpen]);
  useEffect(() => {
    const refreshWhenVisible = () => { if (document.visibilityState === "visible") router.refresh(); };
    const interval = window.setInterval(refreshWhenVisible, 30_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    window.addEventListener("focus", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      window.removeEventListener("focus", refreshWhenVisible);
    };
  }, [router]);
  const selected = data.events.find(e => e.id === selectedId);
  const editing = data.events.find(e => e.id === editingId);
  const [year, month] = data.month.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1));
  const monthTitle = firstDay.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate(), offset = (firstDay.getUTCDay() + 6) % 7;
  const monthLink = (delta: number) => `?month=${new Date(Date.UTC(year, month - 1 + delta, 1)).toISOString().slice(0, 7)}`;

  function openCreate() { setEditingId(null); setError(""); setSaved(""); setModalOpen(true); }
  function openEdit(event: CalendarEvent) { setEditingId(event.id); setError(""); setSaved(""); setModalOpen(true); }
  function closeModal() { if (!pending) { setModalOpen(false); setEditingId(null); setError(""); } }
  function select(event: CalendarEvent) { setSelectedId(event.id); setDeleting(false); setError(""); }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return;
    const form = event.currentTarget;
    const parsed = availabilityInput.safeParse(Object.fromEntries(new FormData(form)));
    setError(""); setSaved("");
    if (!parsed.success) { setError(parsed.error.issues[0].message); return; }
    setPending(true);
    try {
      const response = await fetch(`/api/travailleur/disponibilites${editing?.slotId ? `/${editing.slotId}` : ""}`, { method: editing?.slotId ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const result = await response.json();
      if (!response.ok) { setError(result.error || "Enregistrement impossible"); return; }
      setSaved("Créneau enregistré."); setEditingId(null); setModalOpen(false); form.reset(); router.refresh();
    } catch { setError("Connexion au serveur impossible. Réessayez."); }
    finally { setPending(false); }
  }

  async function remove() {
    if (!selected?.slotId || pending) return;
    setPending(true); setError(""); setSaved("");
    try {
      const response = await fetch(`/api/travailleur/disponibilites/${selected.slotId}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok) { setError(result.error || "Suppression impossible"); return; }
      setSelectedId(null); setEditingId(null); setDeleting(false); setSaved("Créneau supprimé."); router.refresh();
    } catch { setError("Connexion au serveur impossible. Réessayez."); }
    finally { setPending(false); }
  }

  return <div className="wk-calendar-page">
    {error && !modalOpen && <p className="rq-error" role="alert">{error}</p>}{saved && <p className="rq-success" role="status">{saved}</p>}
    {data.unscheduled > 0 && <p className="rq-notice">{data.unscheduled} candidature(s) sans horaires complets ne peuvent pas être positionnées. Consultez leur suivi dans Mes candidatures.</p>}
    <section className="wk-calendar-shell" aria-labelledby="calendar-month-title">
      <div className="wk-calendar-toolbar">
        <div className="wk-calendar-month-nav"><Link className="rq-button wk-calendar-arrow" href={monthLink(-1)} aria-label="Mois précédent">←</Link><h2 id="calendar-month-title">{monthTitle}</h2><Link className="rq-button wk-calendar-arrow" href={monthLink(1)} aria-label="Mois suivant">→</Link></div>
        <div className="wk-calendar-controls"><Link className="rq-button" href={`?month=${localParts(new Date()).date.slice(0, 7)}`}><Icon name="calendar" size={16} />Aujourd’hui</Link><form method="GET" key={data.month} className="wk-month-form"><label className="sr-only" htmlFor="calendar-month">Choisir un mois</label><input id="calendar-month" name="month" type="month" min="2000-01" max="2099-12" required defaultValue={data.month} onChange={event => event.currentTarget.form?.requestSubmit()} /></form><button type="button" className="rq-button rq-primary wk-calendar-create" onClick={openCreate}><Icon name="plus" size={17} />Déclarer un créneau</button></div>
      </div>
      <div className="wk-calendar-legend">{Object.entries(labels).map(([type, label]) => <span key={type} className={`wk-calendar-event ${type.toLowerCase()}`}>{label}</span>)}</div>
      <div className="wk-calendar-grid">{["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map(day => <div key={day} className="wk-calendar-weekday">{day}</div>)}{Array.from({ length: offset }, (_, i) => <div key={`blank-${i}`} className="wk-calendar-blank" />)}{Array.from({ length: days }, (_, i) => {
        const date = `${data.month}-${String(i + 1).padStart(2, "0")}`;
        const events = data.events.filter(e => e.date === date);
        const today = date === localParts(new Date()).date;
        const selectedDay = events.some(event => event.id === selectedId);
        return <section key={date} className={`wk-calendar-day${today ? " is-today" : ""}${selectedDay ? " is-selected" : ""}`} aria-label={date}><h2><time dateTime={date}>{i + 1}</time>{today && <span className="wk-calendar-today-label">Aujourd’hui</span>}<span className="wk-calendar-mobile-date"> {new Date(`${date}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", month: "long", timeZone: "UTC" })}</span></h2>{events.map(e => <button type="button" key={e.id} data-event-id={e.id} aria-pressed={e.id === selectedId} className={`wk-calendar-event ${e.type.toLowerCase()}`} onClick={() => select(e)}><strong>{e.startTime}–{e.endTime}</strong><span>{labels[e.type]} : {e.title}</span></button>)}{events.length === 0 && <small className="wk-calendar-empty">Aucun événement</small>}</section>;
      })}</div>
    </section>
    <QuickJobDialog open={Boolean(selected)} title="Détails de l’événement" description={selected ? labels[selected.type] : undefined} variant="information" size="wide" contentClassName="wk-event-dialog-content" onClose={() => !pending && setSelectedId(null)} busy={pending}>{selected && <div className="wk-event-detail"><div className={`wk-event-status ${selected.type.toLowerCase()}`}><span /><strong>{labels[selected.type]}</strong></div><h3>{selected.title}</h3><div className="wk-event-facts"><div><Icon name="calendar" size={18} /><span><small>Date</small><strong>{new Date(`${selected.date}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</strong></span></div><div><Icon name="clock" size={18} /><span><small>Horaire</small><strong>{selected.startTime}–{selected.endTime}</strong><b>Heure de Tunisie</b></span></div>{selected.note && <div className="wk-event-note"><Icon name="document" size={18} /><span><small>Informations</small><strong>{selected.note}</strong></span></div>}</div><div className="rq-detail-actions">{selected.href && <Link className="rq-button rq-primary" href={selected.href}>Voir la candidature et la mission</Link>}{selected.slotId && <><button disabled={pending} className="rq-button" onClick={() => openEdit(selected)}>Modifier ce créneau</button><button disabled={pending} className="rq-button rq-danger" onClick={() => setDeleting(true)}>Supprimer ce créneau</button></>}</div>{deleting && <div className="wk-event-delete"><p>Supprimer définitivement ce créneau ?</p><div><button className="rq-button rq-danger" disabled={pending} onClick={remove}>Confirmer</button><button className="rq-button" disabled={pending} onClick={() => setDeleting(false)}>Conserver</button></div></div>}</div>}</QuickJobDialog>
    <QuickJobDialog open={modalOpen} title={editing ? "Modifier mon créneau" : "Déclarer un créneau"} description="Ajoutez vos disponibilités pour vos prochaines missions." variant="information" size="wide" contentClassName="wk-calendar-modal-content" onClose={closeModal} busy={pending} actions={<><button type="button" className="rq-button" onClick={closeModal} disabled={pending}>Annuler</button><button type="submit" form="availability-form" className="rq-button rq-primary" disabled={pending}><Icon name="calendar" size={17} />{pending ? "Enregistrement…" : "Enregistrer le créneau"}</button></>}><form id="availability-form" key={editing ? `${editing.id}-${editing.startAt}-${editing.endAt}-${editing.type}` : "new"} className="rq-form wk-calendar-modal-form" onSubmit={submit} aria-busy={pending}><fieldset className="wk-fieldset" disabled={pending}><legend className="sr-only">Disponibilité</legend><div className="rq-form-grid"><label className="rq-field">Type<select name="kind" defaultValue={editing?.type || "AVAILABLE"} autoFocus><option value="AVAILABLE">Disponible</option><option value="UNAVAILABLE">Indisponible</option></select></label><label className="rq-field">Date<input name="date" type="date" min="2000-01-01" max="2099-12-31" required defaultValue={editing?.date || `${data.month}-01`} /></label><label className="rq-field">Début (Tunisie)<input name="startTime" type="time" required defaultValue={editing?.startTime || "09:00"} /></label><label className="rq-field">Fin (Tunisie)<input name="endTime" type="time" required defaultValue={editing?.endTime || "17:00"} /></label><label className="rq-field rq-span-2">Note personnelle (facultatif)<textarea name="note" maxLength={500} rows={4} placeholder="Ex. : Disponible toute la journée" defaultValue={editing?.note || ""} /></label></div></fieldset>{error && <p className="rq-error" role="alert">{error}</p>}</form></QuickJobDialog>
  </div>;
}
