import type { ReactNode } from "react";
import BackButton from "@/components/ui/BackButton";
export default function WorkerApplicationDetailLayout({ children }: { children: ReactNode }) { return <><BackButton fallback="/dashboard/travailleur/candidatures" label="Retour aux candidatures" />{children}</>; }
