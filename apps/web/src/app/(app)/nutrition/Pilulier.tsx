"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { pilulierDuJour, type EtatComplement, type MomentPrise } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { Toast } from "@/components/Toast";
import { noterComplementAction } from "./actions";

/**
 * Le pilulier du jour : les compléments à prendre, rangés par moment (matin → coucher), chacun dans une gélule
 * qu'on touche pour la cocher. Le même bloc sert sur la Home, l'accueil Sport, l'accueil Nutrition et l'onglet
 * Pilulier ; il ne s'affiche pas quand il n'y a rien à prendre ce jour-là. Règles : packages/core/src/complements.ts.
 */
type Props = {
  /** Tous les compléments (état du jour) : seuls ceux `du_jour` sont montrés. */
  complements: EtatComplement[];
  jour: string;
  /** Faux pour un jour à venir : on regarde, on ne coche pas. */
  modifiable: boolean;
  /** Lien « Gérer » vers l'onglet Pilulier (pas sur l'onglet lui-même). */
  gerer?: boolean;
};

const BAS_TOAST = "calc(var(--page-tabbar-offset) + var(--tabbar-h) + var(--stack-sm))";

export function Pilulier({ complements, jour, modifiable, gerer = true }: Props) {
  const router = useRouter();
  const [, start] = useTransition();
  const [pris, poser] = useOptimistic(new Map(complements.map((c) => [c.id, c.pris])), (m: Map<string, boolean>, maj: Array<[string, boolean]>) => {
    const n = new Map(m);
    for (const [id, v] of maj) n.set(id, v);
    return n;
  });
  const [toast, setToast] = useState<string | null>(null);

  const p = pilulierDuJour(complements.map((c) => ({ ...c, pris: pris.get(c.id) ?? c.pris })));
  if (p.total === 0) return null;

  const noter = (maj: Array<[string, boolean]>, entree: { complement_id?: string; moment?: MomentPrise; pris: boolean }) =>
    start(async () => {
      poser(maj);
      const r = await noterComplementAction({ ...entree, jour });
      if (!r.ok) setToast(r.erreur);
      else if (r.valeur.pris === r.valeur.total && entree.pris) setToast("Pilulier du jour : tout est pris.");
      router.refresh();
    });

  return (
    <section data-module="nutrition" className="flex flex-col gap-[var(--stack-sm)]" aria-label="Pilulier du jour">
      <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
        <h2 className="type-title-lg">
          Pilulier{" "}
          <span className={`kv-mono ${p.pris === p.total ? "text-feedback-success-text" : ""}`}>
            {p.pris}/{p.total}
          </span>
        </h2>
        {gerer && (
          <Link href="/nutrition/complements" className="type-label-md text-fg-link">
            Gérer
          </Link>
        )}
      </div>
      <div className="flex flex-col rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
        {p.groupes.map((g) => {
          const reste = g.complements.filter((c) => !c.pris);
          return (
            <div key={g.moment} className="flex flex-col gap-[var(--stack-sm)] border-b border-line-subtle p-[var(--inset-md)] last:border-b-0">
              <div className="flex items-center justify-between gap-[var(--inline-md)]">
                <span className="flex items-center gap-[var(--inline-sm)] kv-overline">
                  <Icon name={g.icone} size={16} className="text-icon-tertiary" />
                  {g.court}
                </span>
                {modifiable && g.complements.length > 1 && reste.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      noter(
                        reste.map((c) => [c.id, true]),
                        { moment: g.moment, pris: true },
                      )
                    }
                    className="tap type-label-md text-fg-link"
                  >
                    Tout prendre
                  </button>
                )}
              </div>
              <ul className="flex flex-wrap gap-[var(--inline-sm)]">
                {g.complements.map((c) => (
                  <li key={c.id} className="min-w-0 max-w-full">
                    <button
                      type="button"
                      disabled={!modifiable}
                      aria-pressed={c.pris}
                      aria-label={`${c.nom}${c.libelle_dose ? `, ${c.libelle_dose}` : ""} : ${c.pris ? "pris, toucher pour décocher" : "à prendre"}`}
                      title={c.note ?? undefined}
                      onClick={() => noter([[c.id, !c.pris]], { complement_id: c.id, pris: !c.pris })}
                      className={`tap flex max-w-full items-center gap-[var(--inline-sm)] rounded-full border py-[var(--inset-2xs)] pl-[var(--inset-2xs)] pr-[var(--inset-md)] text-left transition-colors disabled:cursor-default ${
                        c.pris ? "border-transparent bg-action-primary text-fg-on-brand" : "border-line-default bg-surface-container-default text-fg-primary"
                      }`}
                    >
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                          c.pris ? "bg-surface-container-default text-fg-brand" : "bg-surface-container-brand-subtle text-fg-brand"
                        }`}
                      >
                        <Icon name={c.pris ? "check" : "pill"} size={18} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate type-label-lg">{c.nom}</span>
                        {c.libelle_dose && (
                          <span className={`block type-body-sm tabular-nums ${c.pris ? "opacity-80" : "text-fg-secondary"}`}>{c.libelle_dose}</span>
                        )}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      <Toast message={toast} onFermer={() => setToast(null)} bas={BAS_TOAST} />
    </section>
  );
}
