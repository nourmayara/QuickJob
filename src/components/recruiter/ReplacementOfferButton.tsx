"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

export default function ReplacementOfferButton({ cancelledApplicationId, candidateId }: { cancelledApplicationId: number; candidateId: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false), [message, setMessage] = useState(""), [open, setOpen] = useState(false);
  async function propose() {
    if (pending) return;
    setPending(true); setMessage("");
    try {
      const response = await fetch("/api/recruteur/remplacements", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ cancelledApplicationId, candidateId }) });
      const data = await response.json();
      if (!response.ok) { setMessage(data.error || "Proposition impossible"); return; }
      setOpen(false); router.refresh();
    } catch { setMessage("Connexion impossible"); }
    finally { setPending(false); }
  }
  return <div className="rq-replacement-action"><button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => { setMessage(""); setOpen(true); }}>Envoyer une invitation</button><QuickJobDialog open={open} title="Inviter ce travailleur ?" description="Cette invitation est directe et distincte d’une candidature classique." variant="confirmation" busy={pending} onClose={() => !pending && setOpen(false)} actions={<><button type="button" className="rq-button" disabled={pending} onClick={() => setOpen(false)}>Annuler</button><button type="button" className="rq-button rq-primary" disabled={pending} onClick={() => void propose()}>{pending ? "Envoi…" : "Confirmer l’invitation"}</button></>}><p>Si le travailleur accepte, sa sélection est immédiatement confirmée, sans deuxième validation de votre part. Les contrats restent obligatoires avant la mission.</p>{message && <p className="rq-error" role="alert">{message}</p>}</QuickJobDialog></div>;
}
