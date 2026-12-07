"use client";

import { useRef, useState, type FormEvent } from "react";
import { CardElement, Elements, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";
import { useRouter } from "next/navigation";
import Icon from "@/components/recruiter/Icon";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

const key = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripe = key?.startsWith("pk_test_") ? loadStripe(key) : null;

function CheckoutForm({ id, amount }: { id: number; amount: string }) {
  const client = useStripe();
  const elements = useElements();
  const router = useRouter();
  const lock = useRef(false);
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [message, setMessage] = useState("");

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const card = elements?.getElement(CardElement);
    if (!client || !card || lock.current || submitted) return;
    lock.current = true;
    setPending(true);
    setMessage("");
    try {
      const response = await fetch("/api/create-payment-intent", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ engagementId: id }),
      });
      const result = await response.json();
      if (!response.ok) { setMessage(result.error ?? "Paiement indisponible."); return; }
      const confirmation = await client.confirmCardPayment(result.clientSecret, result.requiresAction ? undefined : { payment_method: { card } });
      if (confirmation.error) { setMessage(confirmation.error.message ?? "Paiement refusé. Réessayez."); return; }
      setSubmitted(true);
      setMessage("Paiement envoyé. Le suivi sera actualisé après la confirmation sécurisée du serveur.");
      router.refresh();
    } catch { setMessage("Connexion impossible. Réessayez."); }
    finally { lock.current = false; setPending(false); }
  }

  return <form className="qf-payment-form" onSubmit={pay} aria-busy={pending}>
    <label><span>Informations de carte</span><div className="qf-stripe-card"><CardElement options={{ style: { base: { color: "#163568", fontFamily: "inherit", fontSize: "16px", "::placeholder": { color: "#7890b2" } }, invalid: { color: "#b4233c" } } }} /></div></label>
    <button className="rq-button rq-primary qf-pay-button" disabled={!client || pending || submitted}><Icon name="shield" size={17} />{pending ? "Vérification…" : submitted ? "Paiement transmis" : `Payer ${amount}`}</button>
    {message && <p role="status" className="qf-payment-message" data-state={submitted ? "success" : "error"}>{message}</p>}
  </form>;
}

export default function StripeCheckout({ id, amount, workerAmount, commissionAmount }: { id: number; amount: string; workerAmount?: string; commissionAmount?: string }) {
  const [open, setOpen] = useState(false);
  if (!stripe) return <p className="qf-payment-unavailable">Le paiement de test nécessite une clé publique Stripe de test.</p>;
  return <>
    <button type="button" className="rq-button rq-primary qf-open-payment" onClick={() => setOpen(true)}><Icon name="shield" size={16} />Payer avec Stripe</button>
    <QuickJobDialog open={open} title="Paiement sécurisé" description="Stripe · environnement de test" variant="payment" size="wide" contentClassName="qf-payment-dialog-content" onClose={() => setOpen(false)}>
      <div className="qf-payment-shell">
        <div className="qf-payment-mode"><Icon name="shield" size={18} /><div><strong>Mode test Stripe</strong><span>Aucun débit bancaire réel ne sera effectué.</span></div></div>
        <div className="qf-payment-summary"><div><span>Rémunération</span><strong>{workerAmount ?? amount}</strong></div>{commissionAmount && <div><span>Commission QuickJob</span><strong>{commissionAmount}</strong></div>}<div className="qf-payment-total"><span>Montant total</span><strong>{amount}</strong></div></div>
        <Elements stripe={stripe}><CheckoutForm id={id} amount={amount} /></Elements>
      </div>
    </QuickJobDialog>
  </>;
}
