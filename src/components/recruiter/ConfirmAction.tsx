"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

export default function ConfirmAction({ endpoint, data, label, title, description, danger = false, primary = false, className = "" }: { endpoint: string; data: Record<string, unknown>; label: string; title: string; description: string; danger?: boolean; primary?: boolean; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  function close() { if (!pending) setOpen(false); }
  async function confirm() {
    if (pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
      const result = await response.json();
      if (!response.ok) { setError(result.error ?? "Action impossible"); return; }
      setOpen(false); router.refresh();
    } catch { setError("Le serveur est indisponible. Réessayez."); }
    finally { setPending(false); }
  }
  return <>
    <button type="button" className={`rq-button ${danger ? "rq-danger" : primary ? "rq-primary" : ""} ${className}`.trim()} onClick={() => { setOpen(true); setError(""); }}>{label}</button>
    <QuickJobDialog open={open} title={title} description={description} variant={danger ? "danger" : "confirmation"} onClose={close} busy={pending}
      actions={<><button type="button" className="rq-button" disabled={pending} onClick={close}>Revenir</button><button type="button" className={`rq-button ${danger ? "rq-danger" : "rq-primary"}`} disabled={pending} onClick={() => void confirm()}>{pending ? "Enregistrement…" : "Confirmer"}</button></>}>
      {error && <p className="rq-error" role="alert">{error}</p>}
    </QuickJobDialog>
  </>;
}
