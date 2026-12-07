"use client";

import { useRouter } from "next/navigation";
import Icon from "@/components/recruiter/Icon";
import styles from "./BackButton.module.css";

export default function BackButton({ fallback, label = "Retour" }: { fallback: string; label?: string }) {
  const router = useRouter();
  function navigateBack() {
    let internalHistory = false;
    try {
      const referrer = document.referrer ? new URL(document.referrer) : null;
      internalHistory = Boolean(referrer && referrer.origin === window.location.origin && referrer.href !== window.location.href && window.history.length > 1);
    } catch { internalHistory = false; }
    if (internalHistory) router.back();
    else router.push(fallback);
  }
  return <button type="button" className={styles.back} onClick={navigateBack} aria-label={label}><span className={styles.icon} aria-hidden="true"><Icon name="arrow" size={17} /></span><span className={styles.label}>{label}</span></button>;
}
