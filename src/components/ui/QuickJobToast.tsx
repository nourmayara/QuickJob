"use client";
import { useEffect } from "react";
import SoftIcon from "@/components/SoftIcon";
export default function QuickJobToast({ message, type = "information", onClose, duration = 4500 }: { message: string; type?: "information" | "success" | "error" | "warning"; onClose: () => void; duration?: number }) {
  useEffect(() => { const timer = window.setTimeout(onClose, duration); return () => window.clearTimeout(timer); }, [duration, onClose]);
  return <div className="qj-toast" data-type={type} role={type === "error" ? "alert" : "status"}><SoftIcon name={type === "success" ? "check" : type === "error" ? "close" : type === "warning" ? "clock" : "document"} size={19} /><span>{message}</span><button type="button" aria-label="Fermer la notification" onClick={onClose}>×</button></div>;
}
