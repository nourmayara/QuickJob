"use client";

import { useEffect, useRef, useState } from "react";

export default function HomeStoryClient({ mode = "role" }: { mode?: "role" | "journey" }) {
  const [role, setRole] = useState<"worker" | "recruiter">("worker");
  const [step, setStep] = useState(0);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = root.current?.closest(".story-home") as HTMLElement | null;
    if (!node) return;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.classList.add("story-ready");

    const sections = Array.from(node.querySelectorAll<HTMLElement>("main > section"));
    const reveals = Array.from(node.querySelectorAll<HTMLElement>(
      ".story-kicker, .story-section-head > *, .story-intro-grid > *, .story-mission-card, .story-orbit article, .journey-node, .matching-points > span, .category-marquee a, .story-final > div:last-child"
    ));
    reveals.forEach((element, index) => {
      element.classList.add("story-reveal-item");
      element.style.setProperty("--reveal-order", String(index % 6));
    });

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          (entry.target as HTMLElement).classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    }, { rootMargin: "0px 0px -10%", threshold: .12 });
    reveals.forEach(element => observer.observe(element));

    let frame = 0;
    const updateScroll = () => {
      frame = 0;
      const viewport = innerHeight || 1;
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - viewport);
      const pageProgress = Math.min(1, scrollY / maxScroll);
      node.style.setProperty("--story-progress", String(pageProgress));
      node.classList.toggle("is-scrolled", scrollY > 24);
      sections.forEach(section => {
        const rect = section.getBoundingClientRect();
        const progress = Math.min(1, Math.max(0, (viewport - rect.top) / (viewport + rect.height)));
        section.style.setProperty("--section-progress", String(progress));
      });
      const hero = node.querySelector<HTMLElement>(".story-hero");
      if (hero) node.style.setProperty("--hero-progress", String(Math.min(1, Math.max(0, -hero.getBoundingClientRect().top / viewport))));
      const journey = node.querySelector<HTMLElement>(".story-journey");
      if (journey) {
        const rect = journey.getBoundingClientRect();
        const stage = journey.querySelector<HTMLElement>(".journey-stage");
        const stageRect = stage?.getBoundingClientRect() ?? rect;
        const stickyTop = Math.max(92, Math.min(118, viewport * .13));
        const stickyTravel = Math.max(1, stageRect.height - viewport + 24);
        const progress = Math.min(1, Math.max(0, (stickyTop - stageRect.top) / stickyTravel));
        journey.style.setProperty("--journey-progress", String(progress));
        if (!reduced && stageRect.top < stickyTop && stageRect.bottom > stickyTop) setStep(Math.min(5, Math.floor(progress * 6)));
      }
    };
    const requestUpdate = () => { if (!frame) frame = requestAnimationFrame(updateScroll); };
    updateScroll();
    addEventListener("scroll", requestUpdate, { passive: true });
    addEventListener("resize", requestUpdate, { passive: true });

    const move = (event: PointerEvent) => {
      if (reduced) return;
      node.style.setProperty("--px", `${(event.clientX / innerWidth - .5) * 18}px`);
      node.style.setProperty("--py", `${(event.clientY / innerHeight - .5) * 12}px`);
    };
    addEventListener("pointermove", move, { passive: true });
    return () => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
      removeEventListener("scroll", requestUpdate);
      removeEventListener("resize", requestUpdate);
      removeEventListener("pointermove", move);
      node.classList.remove("story-ready");
    };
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
