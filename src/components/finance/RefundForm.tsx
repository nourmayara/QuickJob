"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import QuickJobDialog from "@/components/ui/QuickJobDialog";
import QuickJobToast from "@/components/ui/QuickJobToast";

export default function RefundForm({ id, existingReason }: { id: string; existingReason?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reason, setReason] = useState("");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setReason(String(new FormData(event.currentTarget).get("reason") ?? "")); setMessage(""); setConfirmOpen(true);
  }
  async function refund() {
    if (busy) return;
    setBusy(true);
    try {
      const response = await fetch("/api/admin/finance/refunds", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ paymentId: id, reason }) });
      const result = await response.json();
      setMessage(response.ok ? "Demande envoyée. Confirmation du webhook en attente." : result.error ?? "Remboursement indisponible.");
      if (response.ok) { setConfirmOpen(false); router.refresh(); }
    } catch { setMessage("Connexion impossible. Réessayez."); }
    finally { setBusy(false); }
  }
  return <>
    <form onSubmit={submit} className="mt-4 space-y-2">
      <label className="rq-field">Motif du remboursement intégral<textarea name="reason" required minLength={10} maxLength={3000} defaultValue={existingReason} readOnly={Boolean(existingReason)} /></label>
      <button className="rq-button" disabled={busy}>{busy ? "Envoi…" : existingReason ? "Réessayer la demande" : "Rembourser en mode test"}</button>
    </form>
    <QuickJobDialog open={confirmOpen} title="Confirmer le remboursement" description="Cette action lance un remboursement intégral en mode test. Vérifiez le motif avant de continuer." variant="danger" onClose={() => !busy && setConfirmOpen(false)} busy={busy}
      actions={<><button type="button" className="rq-button" disabled={busy} onClick={() => setConfirmOpen(false)}>Annuler</button><button type="button" className="rq-button rq-danger" disabled={busy} onClick={() => void refund()}>{busy ? "Envoi…" : "Confirmer le remboursement"}</button></>}>
      <p><strong>Motif :</strong> {reason}</p>{message && <p className="rq-error" role="alert">{message}</p>}
    </QuickJobDialog>
    {message && !confirmOpen && <QuickJobToast message={message} type="success" onClose={() => setMessage("")} />}
  </>;
}
