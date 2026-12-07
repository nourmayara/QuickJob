import {requirePageRole} from "@/lib/authorization";
import AdminShell from "@/components/admin/AdminShell";
import { expirePendingApplications } from "@/lib/application-expiration";
import "../recruteur/recruiter.css";
import "./admin.css";
import "../premium-dashboard.css";
import "../floating-shell.css";
export const metadata={title:"Vérification des recruteurs | QuickJob",robots:{index:false,follow:false}};
export default async function AdminLayout({children}:{children:React.ReactNode}){await requirePageRole(["ADMIN"]);await expirePendingApplications();return <AdminShell>{children}</AdminShell>;}
