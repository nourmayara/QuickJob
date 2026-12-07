import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function AdminUserDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/admin/utilisateurs" label="Retour aux utilisateurs" />{children}</>; }
