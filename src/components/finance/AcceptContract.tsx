"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import QuickJobDialog from "@/components/ui/QuickJobDialog";
import SignaturePad from "./SignaturePad";

type ContractProof = { reference: string; contentHash: string; nonce: string | null; consentText: string; consentVersion: string; integrity: boolean; templateVersion: string };
export default function AcceptContract({ reference }: { reference: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false), [pending, setPending] = useState(false), [loading, setLoading] = useState(false), [confirming, setConfirming] = useState(false);
  const [proof, setProof] = useState<ContractProof | null>(null), [signature, setSignature] = useState<string | null>(null), [consent, setConsent] = useState(false), [message, setMessage] = useState("");
  async function show() {
    setOpen(true); setLoading(true); setMessage(""); setSignature(null); setConsent(false); setConfirming(false);
    try { const response = await fetch(`/api/finance/contracts/${reference}`, { cache: "no-store" }); const result = await response.json(); if (!response.ok) setMessage(result.error ?? "Chargement impossible."); else setProof(result); }
    catch { setMessage("Connexion impossible. Réessayez."); } finally { setLoading(false); }
  }
  async function sign() {
    if (!proof?.nonce || !signature || !consent || pending) return;
    setPending(true); setMessage("");
    try {
      const response = await fetch(`/api/finance/contracts/${reference}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ nonce: proof.nonce, contentHash: proof.contentHash, consentAccepted: true, consentVersion: proof.consentVersion, signatureDataUrl: signature }) });
      const result = await response.json();
      if (!response.ok) setMessage(result.error ?? "Signature impossible.");
      else { setOpen(false); router.refresh(); return; }
    } catch { setMessage("Connexion impossible. Réessayez."); } finally { setPending(false); setConfirming(false); }
  }
  const ready = !!proof?.nonce && proof.integrity && !!signature && consent && !loading && !pending;
  return <><button type="button" className="rq-button rq-primary" onClick={() => void show()}>Signer le contrat</button><QuickJobDialog open={open} title="Signer le contrat électronique" description={`Référence ${reference}`} variant="contract" size="large" contentClassName="qf-signature-dialog" onClose={() => !pending && setOpen(false)} busy={pending} actions={<><button type="button" className="rq-button" disabled={pending} onClick={() => setOpen(false)}>Annuler</button><button type="button" className="rq-button rq-primary" disabled={!ready} onClick={() => setConfirming(true)}>Signer le contrat</button></>}>
    {loading ? <p className="qf-signature-loading" aria-busy="true">Chargement sécurisé du contrat…</p> : proof && <div className="qf-signature-flow"><section className="qf-proof-card"><strong>Contrat prêt à signer</strong><span>Version {proof.templateVersion}</span><small>SHA-256 · {proof.contentHash}</small></section><SignaturePad disabled={pending} onChange={setSignature} /><label className="qf-consent"><input type="checkbox" checked={consent} disabled={pending} onChange={event => setConsent(event.target.checked)} /><span>{proof.consentText}</span></label><p className="qf-proof-note">Votre identité authentifiée, l’empreinte du contrat, ce consentement et l’heure serveur seront associés définitivement à la signature.</p></div>}
    {message && <p className="rq-error" role="alert">{message}</p>}
  </QuickJobDialog><QuickJobDialog open={confirming} title="Confirmer la signature définitive ?" description="Après validation, votre signature ne pourra plus être modifiée ou remplacée." variant="warning" onClose={() => !pending && setConfirming(false)} busy={pending} actions={<><button className="rq-button" disabled={pending} onClick={() => setConfirming(false)}>Revenir au dessin</button><button className="rq-button rq-primary" disabled={pending} onClick={() => void sign()}>{pending ? "Signature en cours…" : "Confirmer et signer"}</button></>}>{message && <p className="rq-error" role="alert">{message}</p>}<p>Le PDF signé sera généré, vérifié et archivé avant que l’opération soit déclarée terminée.</p></QuickJobDialog></>;
}
