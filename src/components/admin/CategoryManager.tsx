"use client";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Icon, { type IconName } from "@/components/recruiter/Icon";
import QuickJobDialog from "@/components/ui/QuickJobDialog";
type Category = { id: number; name: string; active: boolean; usage: number };
const categoryIcons: IconName[] = ["layers", "briefcase", "store", "monitor", "truck", "utensils", "settings", "calendar"];
export default function CategoryManager({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Category | null>(null), [open, setOpen] = useState(false), [pending, setPending] = useState(false), [error, setError] = useState(""), [saved, setSaved] = useState(false);
  const show = (category: Category | null) => { setSelected(category); setError(""); setSaved(false); setOpen(true); };
  const close = () => { if (!pending) { setOpen(false); setSelected(null); setError(""); } };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (pending) return; const form = event.currentTarget, data = new FormData(form); setPending(true); setError(""); setSaved(false);
    try { const response = await fetch(`/api/admin/categories${selected ? `/${selected.id}` : ""}`, { method: selected ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: data.get("name"), active: data.get("active") === "on", ...(selected ? { expectedName: selected.name, expectedActive: selected.active } : {}) }) }); const result = await response.json(); if (!response.ok) { setError(result.error || "Enregistrement impossible"); return; } setSaved(true); setOpen(false); setSelected(null); router.refresh(); }
    catch { setError("Connexion au serveur impossible"); } finally { setPending(false); }
  }
  return <><div className="qa-category-toolbar"><button className="rq-button rq-primary" onClick={() => show(null)}><Icon name="plus" size={17} />Nouvelle catégorie</button></div>
    {saved && <p className="rq-success" role="status">Catégorie enregistrée.</p>}
    <div className="qa-table qa-admin-table qa-category-table"><table><thead><tr><th>Catégorie</th><th>Statut</th><th>Missions associées</th><th>Action</th></tr></thead><tbody>{categories.map((category, index) => <tr key={category.id}><td><div className="qa-admin-primary"><span className={`qa-category-icon qa-category-icon-${index % 4}`}><Icon name={categoryIcons[index % categoryIcons.length]} size={19} /></span><strong>{category.name}</strong></div></td><td><span className={`qa-user-badge ${category.active ? "qa-account-active" : "qa-account-suspended"}`}><i />{category.active ? "Active" : "Inactive"}</span></td><td><span className="qa-admin-count">{category.usage}</span></td><td><button className="qa-admin-action" onClick={() => show(category)}><Icon name="edit" size={16} />Modifier</button></td></tr>)}</tbody></table>{categories.length === 0 && <div className="qa-admin-empty"><Icon name="layers" size={25} /><p>Aucune catégorie correspondante.</p></div>}</div>
    <QuickJobDialog open={open} title={selected ? "Modifier la catégorie" : "Nouvelle catégorie"} description="Conservez un libellé court et explicite." variant="information" onClose={close} busy={pending} contentClassName="qa-category-dialog-content" actions={<><button type="button" className="rq-button" onClick={close} disabled={pending}>Annuler</button><button type="submit" form="category-form" className="rq-button rq-primary" disabled={pending}>{pending ? "Enregistrement…" : "Enregistrer"}</button></>}><form id="category-form" key={selected ? `${selected.id}-${selected.name}-${selected.active}` : "new"} onSubmit={submit}><label className="rq-field">Nom de la catégorie<input autoFocus name="name" required minLength={2} maxLength={100} defaultValue={selected?.name || ""} disabled={pending} /></label><label className="qa-category-check"><input type="checkbox" name="active" defaultChecked={selected?.active ?? true} disabled={pending} />Catégorie active</label><p className="rq-subtle">Renommer actualise le libellé existant. Désactiver empêche les nouvelles utilisations sans supprimer les missions.</p>{error && <p className="rq-error" role="alert">{error}</p>}</form></QuickJobDialog>
  </>;
}
