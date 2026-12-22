"use client";

import { useState, type ReactNode } from "react";
import type { IconName } from "@/components/recruiter/Icon";
import SoftIcon from "@/components/SoftIcon";
import styles from "@/app/admin/finance/finance.module.css";

type Tab = { id: string; label: string; icon: IconName; content: ReactNode; count?: number };

export default function FinancialTabs({ tabs }: { tabs: Tab[] }) {
  const [active, setActive] = useState(tabs[0]?.id ?? "");
  const selected = tabs.find(tab => tab.id === active) ?? tabs[0];
  return <>
    <div className={styles.tabScroller}>
      <nav className={styles.navigation} aria-label="Sections de la gestion financière" role="tablist">
        {tabs.map(tab => <button key={tab.id} type="button" role="tab" id={`tab-${tab.id}`}
          aria-selected={selected?.id === tab.id} aria-controls={`panel-${tab.id}`} onClick={() => setActive(tab.id)}>
          <SoftIcon name={tab.icon} size={16} /><span>{tab.label}</span>
          {tab.count !== undefined && <small>{tab.count}</small>}
        </button>)}
      </nav>
    </div>
    {selected && <section key={selected.id} className={styles.tabPanel} role="tabpanel"
      id={`panel-${selected.id}`} aria-labelledby={`tab-${selected.id}`} tabIndex={0}>{selected.content}</section>}
  </>;
}
