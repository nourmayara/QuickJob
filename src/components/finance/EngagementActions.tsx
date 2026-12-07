"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

type Action = "check-in" | "check-out" | "cancel" | "dispute" | "resolve" | "report-check-out-problem";
type Command = Action;
const labels: Record<Command, string> = {
  "check-in": "Confirmer l’arrivée (Check-in)", "check-out": "Effectuer le Check-out", "report-check-out-problem": "Signaler un problème",
  cancel: "Annuler l’engagement", dispute: "Ouvrir un litige", resolve: "Enregistrer la décision",
};

export default function EngagementActions({ id, action, mission, lateCheckOut = false }: { id: number; action: Action; mission?: string; lateCheckOut?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [reporting, setReporting] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState("");
  async function execute(command: Command, fields: Record<string, FormDataEntryValue> = {}) {
    if (pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/finance/engagements/${id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...fields, action: command }) });
      if (response.ok) { setOpen(false); router.refresh(); return; }
      const result = await response.json(); setError(result.error ?? "Action impossible.");
    } catch { setError("Connexion impossible. Réessayez."); }
    setPending(false);
  }
  function submit(event: FormEvent<HTMLFormElement>, command: Command) { event.preventDefault(); void execute(command, Object.fromEntries(new FormData(event.currentTarget))); }
  const close = () => { if (!pending) setOpen(false); };

  if (action === "check-out") return <div className="mt-3">
    <button type="button" className="rq-button rq-primary qf-checkout-button" disabled={pending} onClick={() => { setReporting(false); setError(""); setOpen(true); }}>{labels[action]}</button>
    <QuickJobDialog open={open} title={reporting ? "Signaler un problème" : "Confirmer le Check-out"} description={reporting ? mission : "Le Check-out représente la validation définitive de la mission."} variant={reporting ? "dispute" : "confirmation"} contentClassName={reporting ? "qf-dispute-dialog-content" : ""} onClose={close} busy={pending}>
      <form className={reporting ? "qf-dispute-form" : "space-y-3"} onSubmit={event => submit(event, reporting ? "report-check-out-problem" : "check-out")}>
        {reporting ? <label className="rq-field">Décrivez le problème<textarea name="reason" minLength={10} maxLength={3000} required autoFocus /></label> : <p>Confirmez-vous que le travailleur a terminé sa mission et que le travail a été correctement réalisé ?</p>}
        {error && <p role="alert" className="rq-error">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2"><button type="button" className="rq-button" disabled={pending} onClick={close}>Annuler</button>{!reporting && <button type="button" className="rq-button" disabled={pending} onClick={() => { setError(""); setReporting(true); }}>{labels["report-check-out-problem"]}</button>}<button className={`rq-button rq-primary ${reporting ? "qf-dispute-confirm" : "qf-checkout-button"}`} disabled={pending}>{pending ? "Enregistrement…" : reporting ? "Ouvrir le litige" : "Confirmer le Check-out"}</button></div>
      </form>
    </QuickJobDialog>
  </div>;

  if (action === "dispute") return <div className="qf-action-wrap">
    <button type="button" className="rq-button" disabled={pending} onClick={() => { setError(""); setOpen(true); }}>{labels.dispute}</button>
    <QuickJobDialog open={open} title="Ouvrir un litige" description={mission ?? `Engagement #${id}`} variant="dispute" contentClassName="qf-dispute-dialog-content" onClose={close} busy={pending}>
      <form onSubmit={event => submit(event, "dispute")} className="qf-dispute-form"><label className="rq-field">Motif du litige<textarea name="reason" minLength={10} maxLength={3000} required autoFocus placeholder="Décrivez précisément le problème rencontré…" /></label>{error && <p role="alert" className="rq-error">{error}</p>}<div className="flex justify-end gap-2"><button type="button" className="rq-button" disabled={pending} onClick={close}>Annuler</button><button className="rq-button rq-primary qf-dispute-confirm" disabled={pending}>{pending ? "Enregistrement…" : "Confirmer le litige"}</button></div></form>
    </QuickJobDialog>
  </div>;

  if (action === "report-check-out-problem") return <div className="qf-action-wrap">
    <button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => { setError(""); setOpen(true); }}>Signaler le Check-out tardif</button>
    <QuickJobDialog open={open} title="Signaler un Check-out tardif" description={mission ?? `Engagement #${id}`} variant="dispute" onClose={close} busy={pending}>
      <form onSubmit={event => submit(event, "report-check-out-problem")} className="space-y-3"><p>Cette demande sera examinée uniquement par un administrateur. Le paiement restera bloqué jusqu’à sa décision.</p><label className="rq-field">Justification<textarea name="reason" minLength={10} maxLength={3000} required autoFocus placeholder="Expliquez pourquoi le Check-out n’a pas pu être réalisé dans le délai autorisé…" /></label>{error && <p role="alert" className="rq-error">{error}</p>}<div className="flex justify-end gap-2"><button type="button" className="rq-button" disabled={pending} onClick={close}>Annuler</button><button className="rq-button rq-primary" disabled={pending}>{pending ? "Envoi…" : "Envoyer la demande"}</button></div></form>
    </QuickJobDialog>
  </div>;

  if (action === "cancel") return <div className="mt-3">
    <button type="button" className="rq-button rq-danger" disabled={pending} onClick={() => { setError(""); setOpen(true); }}>{labels.cancel}</button>
    <QuickJobDialog open={open} title="Annuler cet engagement ?" description="Cette action modifie définitivement le suivi de la mission." variant="danger" onClose={close} busy={pending} actions={<><button type="button" className="rq-button" disabled={pending} onClick={close}>Revenir</button><button type="button" className="rq-button rq-danger" disabled={pending} onClick={() => void execute("cancel")}>{pending ? "Annulation…" : "Confirmer l’annulation"}</button></>}>{error && <p role="alert" className="rq-error">{error}</p>}</QuickJobDialog>
  </div>;

  if (action === "check-in") return <div className="mt-3">
    <button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => { setError(""); setOpen(true); }}>{labels[action]}</button>
    <QuickJobDialog open={open} title="Confirmer le Check-in ?" description="Confirmez votre arrivée sur le lieu de la mission." variant="confirmation" onClose={close} busy={pending} actions={<><button type="button" className="rq-button" disabled={pending} onClick={close}>Annuler</button><button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => void execute("check-in")}>{pending ? "Enregistrement…" : "Confirmer le Check-in"}</button></>}>{error && <p role="alert" className="rq-error">{error}</p>}</QuickJobDialog>
  </div>;

  return <form onSubmit={event => submit(event, action)} className="mt-3 space-y-2">
    <label className="rq-field">Décision<select name="decision">{lateCheckOut ? <><option value="VALIDATE_LATE_CHECKOUT">Valider le Check-out tardif</option><option value="REJECT_LATE_CHECKOUT">Refuser le Check-out tardif</option></> : <><option value="RESUME">Reprendre le parcours</option><option value="NO_WORK">Clore pour absence de prestation</option></>}</select></label>
    <label className="rq-field">Motif<textarea name="reason" minLength={10} maxLength={3000} required /></label>
    <button className="rq-button" disabled={pending}>{pending ? "Enregistrement…" : labels[action]}</button>{error && <p role="alert" className="rq-error">{error}</p>}
  </form>;
}
