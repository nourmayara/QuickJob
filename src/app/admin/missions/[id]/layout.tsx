import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function AdminMissionDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/admin/missions" label="Retour aux missions" />{children}</>; }
