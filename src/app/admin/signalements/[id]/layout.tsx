import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function AdminReportDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/admin/signalements" label="Retour aux signalements" />{children}</>; }
