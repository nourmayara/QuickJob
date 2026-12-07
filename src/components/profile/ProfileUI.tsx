import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { Avatar } from "@/components/recruiter/ui";
import SoftIcon from "@/components/SoftIcon";
import type { IconName } from "@/components/recruiter/Icon";
import "./profile-premium.css";

export function ProfileIdentityCard({ avatarUrl, name, role, details, completion }: { avatarUrl: string | null; name: string; role: string; details?: ReactNode; completion?: number }) {
  const safeCompletion = Math.max(0, Math.min(100, completion ?? 0));
  return <section className="qj-profile-identity">
    <div className="qj-profile-avatar">{avatarUrl ? <Image unoptimized src={avatarUrl} alt={`Photo de ${name}`} width={108} height={108} /> : <Avatar name={name} />}</div>
    <div className="qj-profile-identity-copy"><div><h2>{name}</h2><span>{role}</span></div>{details && <div className="qj-profile-identity-details">{details}</div>}</div>
    {completion !== undefined && <div className="qj-profile-completion" aria-label={`Profil complété à ${safeCompletion} %`}><div className="qj-profile-ring" style={{ "--profile-progress": `${safeCompletion * 3.6}deg` } as CSSProperties}><strong>{safeCompletion}%</strong></div><span><b>Profil complété</b><small>{safeCompletion === 100 ? "Votre profil est prêt à être présenté." : "Complétez les informations manquantes."}</small></span></div>}
    {completion !== undefined && <div className="qj-profile-decoration" aria-hidden="true"><SoftIcon name={role === "Travailleur" ? "people" : "document"} size={42} /><i /><i /></div>}
  </section>;
}

export function ProfileSection({ title, description, className = "", icon, children }: { title: string; description?: string; className?: string; icon?: IconName; children: ReactNode }) {
  return <section className={`qj-profile-section ${className}`}><header><div className="qj-profile-section-heading">{icon && <SoftIcon name={icon} size={20} />}<h2>{title}</h2></div>{description && <p>{description}</p>}</header><div className="qj-profile-section-body">{children}</div></section>;
}
