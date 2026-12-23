"use client";

import { Children, isValidElement, useState, type ReactNode } from "react";
import Icon from "@/components/recruiter/Icon";
import styles from "@/app/admin/finance/finance.module.css";

type RowProps = { "data-search"?: string; "data-role"?: string; "data-status"?: string; "data-dispute"?: string };

export default function AdminContractTable({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState(() => {
    if (typeof window === "undefined") return "";
    const storedQuery = sessionStorage.getItem("quickjob:finance-contract-query") ?? "";
    sessionStorage.removeItem("quickjob:finance-contract-query");
    return storedQuery;
  });
  const [party, setParty] = useState("");
  const [status, setStatus] = useState("");
  const [dispute, setDispute] = useState("");
  const [page, setPage] = useState(1);
  const rows = Children.toArray(children);
  const normalized = query.trim().toLocaleLowerCase("fr").normalize("NFD").replace(/\p{Diacritic}/gu, "");
  const filtered = rows.filter(row => {
    if (!isValidElement<RowProps>(row)) return false;
    const props = row.props;
    return (!party || props["data-role"] === party) && (!status || props["data-status"] === status) &&
      (!dispute || props["data-dispute"] === dispute) && (!normalized || (props["data-search"] ?? "").includes(normalized));
  });
  const pageCount = Math.max(1, Math.ceil(filtered.length / 10));
  const current = Math.min(page, pageCount);
  const visible = filtered.slice((current - 1) * 10, current * 10);
  const change = (setter: (value: string) => void, value: string) => { setter(value); setPage(1); };

  return <div className={styles.contractTableShell}>
    <div className={styles.contractToolbar}>
      <label className={`${styles.contractSearch} qj-filter-field qj-filter-search`}><span>Rechercher</span><div><Icon name="search" size={17} /><input type="search" value={query} placeholder="Mission, engagement, référence ou partie" onChange={event => change(setQuery, event.target.value)} /></div></label>
      <label><span>Rôle</span><select value={party} onChange={event => change(setParty, event.target.value)}><option value="">Tous</option><option value="RECRUTEUR">Recruteur</option><option value="TRAVAILLEUR">Travailleur</option></select></label>
      <label><span>Signature</span><select value={status} onChange={event => change(setStatus, event.target.value)}><option value="">Tous</option><option value="SIGNED">Signés</option><option value="PENDING">À accepter</option><option value="EXPIRED">Expirés / annulés</option></select></label>
      <label><span>Litige</span><select value={dispute} onChange={event => change(setDispute, event.target.value)}><option value="">Tous</option><option value="OPEN">Ouvert</option><option value="NONE">Aucun</option></select></label>
    </div>
    <div className={styles.contractResult}>{filtered.length} contrat{filtered.length > 1 ? "s" : ""}</div>
    <div className={styles.contractTable} role="table" aria-label="Contrats électroniques">
      <div className={styles.contractTableHead} role="row"><span>Mission et partie</span><span>Signature</span><span>Litige</span><span>Action</span></div>
      <div role="rowgroup">{visible}</div>
    </div>
    {!filtered.length && <p className={styles.empty}>Aucun contrat ne correspond aux filtres.</p>}
    {pageCount > 1 && <nav className={styles.pagination} aria-label="Pagination des contrats"><button className="rq-button" type="button" disabled={current === 1} onClick={() => setPage(value => value - 1)}>Précédent</button><span>Page {current} sur {pageCount}</span><button className="rq-button" type="button" disabled={current === pageCount} onClick={() => setPage(value => value + 1)}>Suivant</button></nav>}
  </div>;
}
