"use client";
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import SoftIcon from "@/components/SoftIcon";
import Icon, { type IconName } from "@/components/recruiter/Icon";
import styles from "./QuickJobDialog.module.css";

export type DialogVariant = "confirmation" | "success" | "warning" | "error" | "danger" | "information" | "payment" | "contract" | "dispute";
const icons: Record<DialogVariant, IconName> = { confirmation: "check", success: "check", warning: "clock", error: "close", danger: "shield", information: "document", payment: "briefcase", contract: "document", dispute: "shield" };

export default function QuickJobDialog({ open, title, description, variant = "information", children, actions, onClose, closeLabel = "Fermer", busy = false, size = "default", contentClassName = "" }: {
  open: boolean; title: string; description?: ReactNode; variant?: DialogVariant; children?: ReactNode; actions?: ReactNode; onClose: () => void; closeLabel?: string; busy?: boolean; size?: "default" | "wide" | "large"; contentClassName?: string;
}) {
  const titleId = useId(), descriptionId = useId();
  const panel = useRef<HTMLDivElement>(null), previousFocus = useRef<HTMLElement | null>(null);
  const [rendered, setRendered] = useState(open), [closing, setClosing] = useState(false);
  useEffect(() => {
    if (open) {
      const timer = window.setTimeout(() => { setRendered(true); setClosing(false); }, 0);
      return () => window.clearTimeout(timer);
    }
    if (!rendered) return;
    const closingTimer = window.setTimeout(() => setClosing(true), 0);
    const removalTimer = window.setTimeout(() => { setRendered(false); setClosing(false); }, 180);
    return () => { window.clearTimeout(closingTimer); window.clearTimeout(removalTimer); };
  }, [open, rendered]);
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href]")?.focus());
    return () => { document.body.style.overflow = overflow; previousFocus.current?.focus({ preventScroll: true }); };
  }, [open]);
  if (!rendered || typeof document === "undefined") return null;
  function keyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && !busy) { event.preventDefault(); onClose(); }
    if (event.key !== "Tab") return;
    const focusable = [...(panel.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled),a[href],[tabindex]:not([tabindex='-1'])") ?? [])];
    const first = focusable[0], last = focusable.at(-1); if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }
  return createPortal(<div className={styles.backdrop} data-closing={closing} onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <div ref={panel} className={styles.dialog} data-variant={variant} data-size={size} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} onKeyDown={keyDown}>
      <header className={styles.header}><div className={styles.heading}><SoftIcon name={icons[variant]} size={24} /><div><h2 id={titleId}>{title}</h2>{description && <p id={descriptionId}>{description}</p>}</div></div><button type="button" className={styles.close} aria-label={closeLabel} disabled={busy} onClick={onClose}><Icon name="close" size={21} /></button></header>
      {children && <div className={`${styles.content} ${contentClassName}`.trim()}>{children}</div>}
      {actions && <footer className={styles.footer}>{actions}</footer>}
    </div>
  </div>, document.body);
}
