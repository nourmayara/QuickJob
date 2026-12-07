"use client";
import { useState } from "react";
import Icon from "@/components/recruiter/Icon";
import { useRouter } from "next/navigation";
import QuickJobDialog from "@/components/ui/QuickJobDialog";

export default function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false), [error, setError] = useState(""), [open, setOpen] = useState(false);
  async function logout() {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error();
      setOpen(false); router.push("/login"); router.refresh();
    } catch { setError("Déconnexion impossible. Réessayez."); }
    finally { setLoading(false); }
  }
  return <div><button type="button" className="button" onClick={() => { setError(""); setOpen(true); }} disabled={loading}><Icon name="logout" size={17} />Se déconnecter</button>
    <QuickJobDialog open={open} title="Se déconnecter ?" description="Votre session QuickJob sera fermée sur cet appareil." variant="confirmation" onClose={() => !loading && setOpen(false)} busy={loading} actions={<><button type="button" className="rq-button" disabled={loading} onClick={() => setOpen(false)}>Rester connecté</button><button type="button" className="rq-button rq-primary" disabled={loading} onClick={() => void logout()}>{loading ? "Déconnexion…" : "Se déconnecter"}</button></>}>{error && <p className="rq-error" role="alert">{error}</p>}</QuickJobDialog>
  </div>;
}
