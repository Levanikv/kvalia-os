"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  libelleDose,
  libelleJours,
  MOMENTS_PRISE,
  ORDRE_MOMENTS,
  REPERES_COMPLEMENTS,
  repereComplement,
  UNITES_DOSE,
  type EtatComplement,
  type MomentPrise,
  type UniteDose,
} from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { Toast } from "@/components/Toast";
import { creerComplementAction, modifierComplementAction, supprimerComplementAction } from "../actions";
import { CHAMP } from "../CreerAliment";

/**
 * « Ma posologie » : tous les compléments, rangés par moment de la journée ; un toucher ouvre la feuille (dose,
 * moment, jours, consigne, pause, suppression). À la saisie du nom, un complément courant (créatine, D3, K2…)
 * pré-remplit sa dose et son moment usuels — repères du noyau, modifiables.
 */
const BAS_TOAST = "calc(var(--page-tabbar-offset) + var(--tabbar-h) + var(--stack-sm))";

export function Posologie({ complements }: { complements: EtatComplement[] }) {
  const [edite, setEdite] = useState<EtatComplement | "nouveau" | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const groupes = ORDRE_MOMENTS.map((m) => ({ moment: m, liste: complements.filter((c) => c.moment === m) })).filter((g) => g.liste.length);

  return (
    <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Ma posologie">
      <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
        <h2 className="type-title-lg">Ma posologie</h2>
        <button type="button" onClick={() => setEdite("nouveau")} className="tap flex items-center gap-[var(--inline-xs)] type-label-md text-fg-link">
          <Icon name="add" size={18} /> Ajouter
        </button>
      </div>

      {complements.length === 0 ? (
        <button
          type="button"
          onClick={() => setEdite("nouveau")}
          className="flex items-center gap-[var(--inline-lg)] rounded-[var(--radius-card)] border border-dashed border-line-strong p-[var(--inset-md)] text-left"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
            <Icon name="pill" size={22} />
          </span>
          <span>
            <span className="block type-title-sm">Ajoute ton premier complément</span>
            <span className="block type-body-sm text-fg-secondary">
              Vitamine D3, K2, créatine, magnésium… Une dose, un moment, des jours : le récap du jour s’affiche sur l’accueil, à cocher d’un geste.
            </span>
          </span>
        </button>
      ) : (
        groupes.map((g) => (
          <div key={g.moment} className="flex flex-col gap-[var(--stack-xs)]">
            <span className="flex items-center gap-[var(--inline-sm)] px-[var(--inline-xs)] kv-overline">
              <Icon name={MOMENTS_PRISE[g.moment].icone} size={16} className="text-icon-tertiary" />
              {MOMENTS_PRISE[g.moment].libelle}
            </span>
            <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
              {g.liste.map((c) => (
                <li key={c.id} className="border-b border-line-subtle last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setEdite(c)}
                    className={`tap flex w-full items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)] text-left ${c.actif ? "" : "opacity-60"}`}
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
                      <Icon name="pill" size={20} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-[var(--inline-sm)]">
                        <span className="truncate type-title-sm">{c.nom}</span>
                        {!c.actif && <span className="kv-tag kv-tag-neutral shrink-0">En pause</span>}
                      </span>
                      <span className="block truncate kv-mono">{[c.libelle_dose, c.libelle_jours.toLowerCase(), c.note].filter(Boolean).join(" · ")}</span>
                    </span>
                    {c.serie > 1 && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 kv-mono" title="Jours tenus d’affilée">
                        <Icon name="local_fire_department" size={14} filled className="text-fg-brand" /> {c.serie} j
                      </span>
                    )}
                    <Icon name="chevron_right" size={20} className="text-icon-tertiary" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      {edite && (
        <EditeurComplement
          complement={edite === "nouveau" ? null : edite}
          onFermer={() => setEdite(null)}
          onFait={(message) => {
            setEdite(null);
            setToast(message);
          }}
        />
      )}
      <Toast message={toast} onFermer={() => setToast(null)} bas={BAS_TOAST} />
    </section>
  );
}

const JOURS: Array<[number, string, string]> = [
  [1, "L", "Lundi"],
  [2, "M", "Mardi"],
  [3, "M", "Mercredi"],
  [4, "J", "Jeudi"],
  [5, "V", "Vendredi"],
  [6, "S", "Samedi"],
  [0, "D", "Dimanche"],
];
const TOUS = [0, 1, 2, 3, 4, 5, 6];

function EditeurComplement({ complement, onFermer, onFait }: { complement: EtatComplement | null; onFermer: () => void; onFait: (message: string) => void }) {
  const router = useRouter();
  const [nom, setNom] = useState(complement?.nom ?? "");
  const [dose, setDose] = useState(complement?.dose == null ? "" : String(complement.dose));
  const [unite, setUnite] = useState<UniteDose | null>((complement?.unite as UniteDose | null) ?? null);
  const [moment, setMoment] = useState<MomentPrise>(complement?.moment ?? "libre");
  const [jours, setJours] = useState<number[]>(complement?.jours_semaine ?? TOUS);
  const [note, setNote] = useState(complement?.note ?? "");
  // Tant que la dose et le moment n'ont pas été réglés à la main, le repère du complément reconnu les remplit.
  const [regle, setRegle] = useState(complement !== null);
  const [confirmer, setConfirmer] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, start] = useTransition();

  const repere = repereComplement(nom);
  const doseNombre = dose.trim() === "" ? null : Number(dose.replace(",", "."));
  const doseValide = doseNombre === null || (Number.isFinite(doseNombre) && doseNombre > 0);
  const valide = nom.trim().length > 0 && jours.length > 0 && doseValide;

  const appliquer = (r: NonNullable<typeof repere>) => {
    setDose(String(r.dose));
    setUnite(r.unite);
    setMoment(r.moment);
  };
  const changerNom = (v: string) => {
    setNom(v);
    const r = repereComplement(v);
    if (r && !regle) appliquer(r);
  };
  const basculerJour = (j: number) => setJours((js) => (js.includes(j) ? js.filter((x) => x !== j) : [...js, j]));

  const lancer = (f: () => Promise<{ ok: true } | { ok: false; erreur: string }>, message: string) =>
    start(async () => {
      setErreur(null);
      const r = await f();
      if (!r.ok) return setErreur(r.erreur);
      router.refresh();
      onFait(message);
    });
  const enregistrer = () => {
    const entree = { nom: nom.trim(), dose: doseNombre, unite: doseNombre === null ? null : unite, moment, jours_semaine: jours, note: note.trim() || null };
    if (complement) lancer(() => modifierComplementAction({ id: complement.id, ...entree }), "Complément enregistré.");
    else lancer(() => creerComplementAction(entree), `« ${entree.nom} » ajouté au pilulier.`);
  };

  return (
    <BottomSheet
      ouvert
      onFermer={onFermer}
      titre={complement ? "Modifier le complément" : "Nouveau complément"}
      module="nutrition"
      pied={
        <button type="button" onClick={enregistrer} disabled={!valide || occupe} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block">
          <span className="kv-btn-label">{occupe ? "…" : complement ? "Enregistrer" : "Ajouter au pilulier"}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-[var(--stack-lg)] pt-[var(--stack-xs)]">
        {erreur && (
          <p role="alert" className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">
            {erreur}
          </p>
        )}

        {!complement && (
          <section className="flex flex-col gap-[var(--stack-xs)]">
            <span className="px-[var(--inline-xs)] type-title-sm">Courants</span>
            <div className="-mx-5 flex gap-[var(--inline-sm)] overflow-x-auto px-5 pb-1">
              {REPERES_COMPLEMENTS.map((r) => (
                <button
                  key={r.nom}
                  type="button"
                  aria-pressed={repere?.nom === r.nom}
                  onClick={() => {
                    setNom(r.nom);
                    appliquer(r);
                  }}
                  className={`kv-chip shrink-0 ${repere?.nom === r.nom ? "is-on" : ""}`}
                >
                  {r.nom}
                </button>
              ))}
            </div>
          </section>
        )}

        <label className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Complément</span>
          <input value={nom} onChange={(e) => changerNom(e.target.value)} maxLength={60} placeholder="Ex. Créatine, Vitamine D3, Magnésium" className={CHAMP} />
        </label>

        {repere && (
          <div className="flex gap-[var(--inline-md)] rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-sm)]">
            <Icon name="lightbulb" size={20} className="mt-0.5 shrink-0 text-fg-brand" />
            <div className="flex min-w-0 flex-col gap-[var(--stack-2xs)]">
              <span className="type-label-md">
                Repère usuel · {libelleDose(repere.dose, repere.unite)} · {MOMENTS_PRISE[repere.moment].libelle.toLowerCase()}
              </span>
              <span className="type-body-sm text-fg-secondary">{repere.conseil}</span>
              <span className="type-body-sm text-fg-tertiary">Repère d’étiquette, pas un avis médical : règle la dose comme tu l’entends.</span>
              {(dose !== String(repere.dose) || unite !== repere.unite || moment !== repere.moment) && (
                <button type="button" onClick={() => appliquer(repere)} className="tap self-start type-label-md text-fg-link">
                  Appliquer ce repère
                </button>
              )}
            </div>
          </div>
        )}

        <section className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Dose par prise</span>
          <div className="flex items-center gap-[var(--inline-sm)]">
            <div className="w-24 shrink-0">
              <input
                value={dose}
                onChange={(e) => {
                  setDose(e.target.value);
                  setRegle(true);
                }}
                inputMode="decimal"
                placeholder="—"
                aria-label="Dose"
                className={`${CHAMP} text-right tabular-nums`}
              />
            </div>
            <div className="-mr-5 flex min-w-0 flex-1 gap-[var(--inline-xs)] overflow-x-auto pr-5 pb-1" role="radiogroup" aria-label="Unité">
              {UNITES_DOSE.map((u) => (
                <button
                  key={u}
                  type="button"
                  role="radio"
                  aria-checked={unite === u}
                  onClick={() => {
                    setUnite(unite === u ? null : u);
                    setRegle(true);
                  }}
                  className={`kv-chip shrink-0 ${unite === u ? "is-on" : ""}`}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          {!doseValide && <span className="px-[var(--inline-xs)] type-body-sm text-feedback-danger-text">La dose doit être un nombre positif.</span>}
        </section>

        <section className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Quand</span>
          <div className="flex flex-wrap gap-[var(--inline-sm)]" role="radiogroup" aria-label="Moment de la prise">
            {ORDRE_MOMENTS.map((m) => (
              <button
                key={m}
                type="button"
                role="radio"
                aria-checked={moment === m}
                onClick={() => {
                  setMoment(m);
                  setRegle(true);
                }}
                className={`kv-chip ${moment === m ? "is-on" : ""}`}
              >
                <Icon name={MOMENTS_PRISE[m].icone} size={16} />
                {MOMENTS_PRISE[m].court}
              </button>
            ))}
          </div>
        </section>

        <section className="flex flex-col gap-[var(--stack-sm)]">
          <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
            <span className="type-title-sm">Quels jours</span>
            <span className="kv-mono">{jours.length ? libelleJours(jours) : "Choisis au moins un jour"}</span>
          </div>
          <div className="flex justify-between gap-[var(--inline-xs)]">
            {JOURS.map(([j, court, long]) => {
              const on = jours.includes(j);
              return (
                <button
                  key={j}
                  type="button"
                  aria-pressed={on}
                  aria-label={long}
                  onClick={() => basculerJour(j)}
                  className={`flex h-11 w-11 items-center justify-center rounded-full type-label-md ${
                    on ? "bg-action-primary text-fg-on-brand" : "border border-line-default text-fg-secondary"
                  }`}
                >
                  {court}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-[var(--inline-sm)]">
            <button type="button" aria-pressed={jours.length === 7} onClick={() => setJours(TOUS)} className={`kv-chip ${jours.length === 7 ? "is-on" : ""}`}>
              Tous les jours
            </button>
            <button
              type="button"
              aria-pressed={jours.length === 1}
              onClick={() => setJours([jours.find((j) => j !== 0) ?? 1])}
              className={`kv-chip ${jours.length === 1 ? "is-on" : ""}`}
            >
              Une fois par semaine
            </button>
          </div>
        </section>

        <label className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Consigne (facultatif)</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder="Ex. avec un repas, dans le shaker" className={CHAMP} />
        </label>

        {complement && (
          <section className="flex flex-col gap-[var(--stack-sm)] border-t border-line-subtle pt-[var(--stack-md)]">
            <button
              type="button"
              disabled={occupe}
              onClick={() =>
                lancer(
                  () => modifierComplementAction({ id: complement.id, actif: !complement.actif }),
                  complement.actif ? `« ${complement.nom} » en pause.` : `« ${complement.nom} » relancé.`,
                )
              }
              className="kv-btn kv-btn-secondary kv-btn-lg kv-btn-block"
            >
              <Icon name={complement.actif ? "pause" : "play_arrow"} size={20} />
              <span className="kv-btn-label">{complement.actif ? "Mettre en pause" : "Reprendre"}</span>
            </button>
            <button
              type="button"
              disabled={occupe}
              onClick={() => (confirmer ? lancer(() => supprimerComplementAction(complement.id), `« ${complement.nom} » supprimé.`) : setConfirmer(true))}
              className={`kv-btn kv-btn-lg kv-btn-block ${confirmer ? "kv-btn-danger" : "kv-btn-ghost text-feedback-danger-text"}`}
            >
              <Icon name="delete" size={20} />
              <span className="kv-btn-label">{confirmer ? "Confirmer : supprimer avec l’historique" : "Supprimer"}</span>
            </button>
            {confirmer && <p className="text-center type-body-sm text-fg-secondary">Pour garder l’historique, mets-le plutôt en pause.</p>}
          </section>
        )}
      </div>
    </BottomSheet>
  );
}
