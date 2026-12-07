import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function ReplacementDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/recruteur/candidatures" label="Retour aux candidatures" />{children}</>; }
