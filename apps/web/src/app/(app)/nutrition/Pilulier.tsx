"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { pilulierDuJour, type EtatComplement, type MomentPrise } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { Toast } from "@/components/Toast";
import { noterComplementAction } from "./actions";

/**
 * Le pilulier du jour, compact : une ligne de titre (compte, jauge, « Gérer ») et **une seule rangée de gélules qui
 * défile**, les moments (matin → coucher) séparés par une petite icône. On touche une gélule pour la cocher. Tout
 * pris : le bloc se replie sur sa ligne de titre (on le rouvre d'un geste). Le même bloc sert sur la Home, l'accueil
 * Sport, l'accueil Nutrition et l'onglet Pilulier ; il ne s'affiche pas quand il n'y a rien à prendre ce jour-là.
 * Règles : packages/core/src/complements.ts.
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
  const [deplie, setDeplie] = useState(false);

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

  const toutPris = p.pris === p.total;
  const plie = toutPris && !deplie;

  return (
    <section
      data-module="nutrition"
      className="flex flex-col gap-[var(--stack-sm)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default py-[var(--inset-sm)]"
      aria-label="Pilulier du jour"
    >
      <div className="flex items-center gap-[var(--inline-md)] px-[var(--inset-md)]">
        <button
          type="button"
          onClick={() => setDeplie(!deplie)}
          disabled={!toutPris}
          aria-expanded={!plie}
          className="flex min-w-0 flex-1 items-center gap-[var(--inline-md)] text-left disabled:cursor-default"
        >
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${toutPris ? "bg-action-primary text-icon-on-brand" : "bg-surface-container-brand-subtle text-fg-brand"}`}
          >
            <Icon name={toutPris ? "check" : "pill"} size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-[var(--inline-sm)]">
              <span className="type-title-sm">Pilulier</span>
              <span className="kv-mono tabular-nums">
                {p.pris}/{p.total}
              </span>
            </span>
            {toutPris ? (
              <span className="block type-body-sm text-fg-secondary">Tout est pris{plie ? "" : " · toucher une gélule pour corriger"}</span>
            ) : (
              <span className="kv-progress-track mt-[var(--stack-2xs)] block" aria-hidden>
                <span className="kv-progress-fill block bg-action-primary" style={{ width: `${(p.pris / p.total) * 100}%` }} />
              </span>
            )}
          </span>
        </button>
        {gerer && (
          <Link href="/nutrition/complements" className="tap shrink-0 type-label-md text-fg-link">
            Gérer
          </Link>
        )}
      </div>

      {!plie && (
        <ul className="puces flex items-center gap-[var(--inline-sm)] overflow-x-auto px-[var(--inset-md)]">
          {p.groupes.flatMap((g) => [
            <li key={`moment-${g.moment}`} className="flex shrink-0 items-center" title={g.court}>
              {modifiable && g.complements.some((c) => !c.pris) && g.complements.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    noter(
                      g.complements.filter((c) => !c.pris).map((c) => [c.id, true]),
                      { moment: g.moment, pris: true },
                    )
                  }
                  aria-label={`${g.court} : tout prendre`}
                  className="tap flex h-9 w-9 items-center justify-center rounded-full bg-surface-container-sunken text-icon-secondary"
                >
                  <Icon name={g.icone} size={18} />
                </button>
              ) : (
                <span className="flex h-9 w-9 items-center justify-center text-icon-tertiary" aria-label={g.court} role="img">
                  <Icon name={g.icone} size={18} />
                </span>
              )}
            </li>,
            ...g.complements.map((c) => (
              <li key={c.id} className="shrink-0">
                <button
                  type="button"
                  disabled={!modifiable}
                  aria-pressed={c.pris}
                  aria-label={`${c.nom}${c.libelle_dose ? `, ${c.libelle_dose}` : ""}, ${g.court.toLowerCase()} : ${c.pris ? "pris, toucher pour décocher" : "à prendre"}`}
                  title={c.note ?? undefined}
                  onClick={() => noter([[c.id, !c.pris]], { complement_id: c.id, pris: !c.pris })}
                  className={`tap flex h-9 items-center gap-[var(--inline-xs)] rounded-full border px-[var(--inset-sm)] transition-colors disabled:cursor-default ${
                    c.pris ? "border-transparent bg-action-primary text-fg-on-brand" : "border-line-default bg-surface-container-default text-fg-primary"
                  }`}
                >
                  {c.pris && <Icon name="check" size={16} />}
                  <span className="max-w-[9rem] truncate type-label-md">{c.nom}</span>
                  {c.libelle_dose && <span className={`type-body-sm tabular-nums ${c.pris ? "opacity-80" : "text-fg-secondary"}`}>{c.libelle_dose}</span>}
                </button>
              </li>
            )),
          ])}
        </ul>
      )}
      <Toast message={toast} onFermer={() => setToast(null)} bas={BAS_TOAST} />
    </section>
  );
}
