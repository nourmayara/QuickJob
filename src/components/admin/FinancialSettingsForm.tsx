"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { calculateEngagementAmounts, formatDinars, parseCommissionBps } from "@/lib/financial-amounts";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

type Settings = { commissionBps: number; paymentHours: number; revision: number };

export default function FinancialSettingsForm({ settings }: { settings: Settings }) {
  const [saved, setSaved] = useState(false);
  return <>
    {saved && <p className="rq-notice mx-6 mt-4" role="status">Paramètres financiers enregistrés.</p>}
    <SettingsEditor key={settings.revision} settings={settings} onSaved={setSaved} />
  </>;
}

function SettingsEditor({ settings, onSaved }: { settings: Settings; onSaved: (saved: boolean) => void }) {
  const router = useRouter();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [rate, setRate] = useState(String(settings.commissionBps / 100));
  const [paymentHours, setPaymentHours] = useState(settings.paymentHours);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const commissionBps = parseCommissionBps(rate);
  const current = calculateEngagementAmounts(50_000, settings.commissionBps);
  const preview = commissionBps === null ? null : calculateEngagementAmounts(50_000, commissionBps);

  function confirm(event: FormEvent) {
    event.preventDefault();
    if (commissionBps === null || pending) return;
    setConfirmOpen(true);
  }

  async function save() {
    if (commissionBps === null || pending) return;
    setConfirmOpen(false);
    setPending(true);
    onSaved(false);
    setMessage("");
    try {
      const response = await fetch("/api/admin/finance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commissionBps, paymentHours, revision: settings.revision }),
      });
      if (!response.ok) {
        const result = await response.json();
        setMessage(result.error ?? "Enregistrement impossible.");
        return;
      }
      onSaved(true);
      router.refresh();
    } catch {
      setMessage("Connexion impossible. Réessayez.");
    } finally {
      setPending(false);
    }
  }

  return <form className="rq-form qf-admin-settings" onSubmit={confirm} aria-busy={pending}>
    <div className="rq-form-grid">
      <label className="rq-field">Commission QuickJob
        <span className="qf-input-unit"><input inputMode="decimal" value={rate} onChange={event => setRate(event.target.value)} required /><b>%</b></span>
      </label>
      <label className="rq-field">Délai après le Check-out
        <span className="qf-input-unit"><input type="number" min={1} max={8760} required value={paymentHours} onChange={event => setPaymentHours(event.target.valueAsNumber || 0)} /><b>heures</b></span>
      </label>
    </div>
    <div className="rq-notice qf-commission-preview" aria-live="polite">
      <div><strong>Aperçu sur une rémunération de {formatDinars(current.workerMillimes)}</strong>
        <p>Commission actuelle {settings.commissionBps / 100} % · {formatDinars(current.commissionMillimes)}</p>
        {preview ? <>
          <p>Nouvelle commission {formatDinars(preview.commissionMillimes)} · Total recruteur {formatDinars(preview.totalMillimes)}</p>
          <p>Rémunération du travailleur {formatDinars(preview.workerMillimes)}</p>
        </> : <p>Saisissez un taux compris entre 0 et 100 % avec deux décimales au maximum.</p>}
      </div>
    </div>
    {message && <p className="rq-error" role="alert">{message}</p>}
    <div className="qf-settings-actions"><button className="rq-button rq-primary" disabled={pending || commissionBps === null}>{pending ? "Enregistrement…" : "Enregistrer les modifications"}</button></div>
    <QuickJobDialog open={confirmOpen} title="Appliquer les nouveaux paramètres ?" description="Cette modification affectera les futurs calculs financiers." variant="payment" onClose={() => !pending && setConfirmOpen(false)} busy={pending} actions={<><button type="button" className="rq-button" disabled={pending} onClick={() => setConfirmOpen(false)}>Annuler</button><button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => void save()}>Confirmer</button></>}>
      <p>Taux de {commissionBps === null ? "" : commissionBps / 100} %, délai de paiement de {paymentHours} h après le Check-out.</p>
    </QuickJobDialog>
  </form>;
}
