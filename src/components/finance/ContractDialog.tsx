"use client";

import { useState, type ReactNode } from "react";
import QuickJobDialog from "@/components/ui/QuickJobDialog";
import Icon from "@/components/recruiter/Icon";

export default function ContractDialog({ mission, status, children, actions }: { mission: string; status: string; children: ReactNode; actions: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="rq-button qa-admin-action" aria-haspopup="dialog" onClick={() => setOpen(true)}><Icon name="eye" size={16} />Voir le contrat</button>
    <QuickJobDialog open={open} title="Contrat électronique" description={<span className="qf-contract-dialog-heading"><span>{mission}</span><strong>{status}</strong></span>} variant="contract" size="large" contentClassName="qf-contract-dialog-content" onClose={() => setOpen(false)} actions={<>{actions}<button type="button" className="rq-button rq-primary" onClick={() => setOpen(false)}>Fermer</button></>}>
      <div className="qf-contract-document" tabIndex={0} role="region" aria-label="Contenu du contrat">{children}</div>
    </QuickJobDialog>
  </>;
}
