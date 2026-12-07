"use client";

import { useEffect, useRef, useState } from "react";

export default function HomeStoryClient({ mode = "role" }: { mode?: "role" | "journey" }) {
  const [role, setRole] = useState<"worker" | "recruiter">("worker");
  const [step, setStep] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mode !== "role") return;
    const node = root.current?.closest(".story-home") as HTMLElement | null;
    if (!node) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const move = (event: PointerEvent) => {
      if (reduced) return;
      node.style.setProperty("--px", `${(event.clientX / innerWidth - .5) * 18}px`);
      node.style.setProperty("--py", `${(event.clientY / innerHeight - .5) * 12}px`);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => removeEventListener("pointermove", move);
  }, [mode]);

  return <div ref={root} className="story-controls" data-role={role} data-step={step}>
    {mode === "role" ? <div className="story-role-switch" role="group" aria-label="Choisir l’aperçu de la plateforme">
      <button onClick={() => setRole("worker")} aria-pressed={role === "worker"}>Espace travailleur</button>
      <button onClick={() => setRole("recruiter")} aria-pressed={role === "recruiter"}>Espace recruteur</button>
    </div> : null}
    <div className="story-step-controls" role="group" aria-label="Explorer les étapes du parcours">
      {["S’inscrire","Candidater","Signer","Check-in","Check-out","Paiement"].map((label,index)=><button key={label} onClick={()=>setStep(index)} aria-pressed={step===index}><span>0{index+1}</span>{label}</button>)}
    </div>
  </div>;
}
