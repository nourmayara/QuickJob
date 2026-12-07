import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function AdminRecruiterDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/admin/recruteurs" label="Retour aux recruteurs" />{children}</>; }
