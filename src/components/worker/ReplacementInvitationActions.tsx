"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

export default function ReplacementInvitationActions({ offerId }: { offerId: number }) {
  const router = useRouter();
  const [decision, setDecision] = useState<"ACCEPTED" | "DECLINED" | null>(null), [pending, setPending] = useState(false), [error, setError] = useState("");
  const close = () => { if (!pending) { setDecision(null); setError(""); } };
  async function respond() {
    if (!decision || pending) return;
    setPending(true); setError("");
    try {
      const response = await fetch(`/api/remplacements/${offerId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: decision }) });
      const result = await response.json();
      if (!response.ok) { setError(result.error || "Cette invitation ne peut plus être traitée."); return; }
      if (decision === "ACCEPTED") { router.push("/dashboard/travailleur/finance"); router.refresh(); return; }
      setDecision(null); router.refresh();
    } catch { setError("Le serveur est indisponible. Réessayez."); }
    finally { setPending(false); }
  }
  const accepting = decision === "ACCEPTED";
  return <div className="wkr-actions"><button className="rq-button rq-primary" type="button" onClick={() => setDecision("ACCEPTED")}>Accepter le remplacement</button><button className="rq-button rq-danger" type="button" onClick={() => setDecision("DECLINED")}>Refuser</button><QuickJobDialog open={decision !== null} onClose={close} busy={pending} variant={accepting ? "confirmation" : "danger"} title={accepting ? "Accepter ce remplacement ?" : "Refuser cette invitation ?"} description={accepting ? "Votre sélection sera confirmée immédiatement." : "Le recruteur pourra inviter un autre travailleur."} actions={<><button type="button" className="rq-button" disabled={pending} onClick={close}>Annuler</button><button type="button" className={`rq-button ${accepting ? "rq-primary" : "rq-danger"}`} disabled={pending} onClick={() => void respond()}>{pending ? "Enregistrement…" : accepting ? "Confirmer et voir les contrats" : "Confirmer le refus"}</button></>}><p>{accepting ? "Aucune nouvelle validation du recruteur ne sera nécessaire. Les contrats électroniques devront ensuite être signés avant le démarrage de la mission." : "Cette décision ferme l’invitation et ne modifie pas vos candidatures classiques."}</p>{error && <p className="rq-error" role="alert">{error}</p>}</QuickJobDialog></div>;
}
