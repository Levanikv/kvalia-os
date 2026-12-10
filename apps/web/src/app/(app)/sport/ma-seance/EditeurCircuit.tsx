"use client";
import { useState } from "react";
import { resumeCircuit, tabata, type Circuit, type EtapeCircuit } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { formatChrono } from "../lib";
import { Reglage } from "./EditeurSeance";

/**
 * Éditeur d'un circuit (ADR 0026) : les étapes dans l'ordre — chacune au temps ou aux répétitions —, puis le
 * nombre de tours et les repos (entre deux étapes, entre deux tours). « Tabata » règle tout d'un geste : 8 tours de
 * 20 s, 10 s de repos. Les règles (déroulé, durée) sont dans le noyau (`circuit.ts`).
 */
const SUGGESTIONS = [
  "Corde à sauter",
  "Pompes",
  "Burpees",
  "Squats",
  "Fentes",
  "Mountain climbers",
  "Jumping jacks",
  "Gainage",
  "Abdos",
  "Sac de frappe",
  "Shadow boxing",
  "Sprint",
];
const CHAMP =
  "h-[var(--control-lg)] w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring";

export const CIRCUIT_VIDE: Circuit = { etapes: [], tours: 3, repos_exercice_s: 15, repos_tour_s: 60, preparation_s: 10 };

export function EditeurCircuit({ circuit, onChange }: { circuit: Circuit; onChange: (c: Circuit) => void }) {
  const [nom, setNom] = useState("");
  const maj = (p: Partial<Circuit>) => onChange({ ...circuit, ...p });
  const majEtape = (i: number, p: Partial<EtapeCircuit>) => maj({ etapes: circuit.etapes.map((e, k) => (k === i ? { ...e, ...p } : e)) });
  const ajouter = (n: string) => {
    const propre = n.trim();
    if (!propre || circuit.etapes.length >= 20) return;
    // Même réglage que l'étape précédente : on enchaîne les ajouts sans tout re-régler.
    const modele = circuit.etapes.at(-1);
    maj({ etapes: [...circuit.etapes, { nom: propre.slice(0, 60), mode: modele?.mode ?? "duree", valeur: modele?.valeur ?? 30 }] });
    setNom("");
  };
  const deplacer = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= circuit.etapes.length) return;
    const c = [...circuit.etapes];
    [c[i], c[j]] = [c[j], c[i]];
    maj({ etapes: c });
  };
  const restantes = SUGGESTIONS.filter((s) => !circuit.etapes.some((e) => e.nom === s));

  return (
    <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Circuit">
      <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
        <h2 className="type-title-lg">Circuit</h2>
        {circuit.etapes.length > 0 && <span className="kv-mono">{resumeCircuit(circuit)}</span>}
      </div>

      <ol className="flex flex-col gap-[var(--stack-sm)]">
        {circuit.etapes.map((e, i) => {
          const pas = e.mode === "duree" ? (e.valeur < 30 ? 5 : e.valeur < 120 ? 10 : 30) : e.valeur < 20 ? 1 : 5;
          return (
            <li
              key={i}
              className="flex flex-col gap-[var(--stack-sm)] rounded-[var(--radius-tile)] border border-line-subtle bg-surface-container-default p-[var(--inset-sm)]"
            >
              <div className="flex items-center gap-[var(--inline-sm)]">
                <span className="kv-mono w-6 shrink-0 text-center">{String(i + 1).padStart(2, "0")}</span>
                <input
                  value={e.nom}
                  onChange={(ev) => majEtape(i, { nom: ev.target.value.slice(0, 60) })}
                  aria-label={`Étape ${i + 1}`}
                  className="min-w-0 flex-1 bg-transparent type-title-sm outline-none"
                />
                <button type="button" onClick={() => deplacer(i, -1)} disabled={i === 0} className="kv-iconbtn" aria-label="Monter">
                  <Icon name="arrow_upward" size={18} />
                </button>
                <button type="button" onClick={() => deplacer(i, 1)} disabled={i === circuit.etapes.length - 1} className="kv-iconbtn" aria-label="Descendre">
                  <Icon name="arrow_downward" size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => maj({ etapes: circuit.etapes.filter((_, k) => k !== i) })}
                  className="kv-iconbtn"
                  aria-label={`Retirer ${e.nom}`}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-[var(--inline-sm)]">
                <div
                  className="flex items-center justify-center gap-[var(--inline-xs)] rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-xs)]"
                  role="radiogroup"
                  aria-label="Au temps ou aux répétitions"
                >
                  {(
                    [
                      ["duree", "Temps"],
                      ["reps", "Reps"],
                    ] as const
                  ).map(([m, l]) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={e.mode === m}
                      onClick={() => e.mode !== m && majEtape(i, { mode: m, valeur: m === "duree" ? 30 : 10 })}
                      className={`kv-chip flex-1 justify-center ${e.mode === m ? "is-on" : ""}`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <Reglage
                  label={e.mode === "duree" ? "Durée" : "Répétitions"}
                  valeur={e.mode === "duree" ? formatChrono(e.valeur) : String(e.valeur)}
                  moins={() => majEtape(i, { valeur: Math.max(e.mode === "duree" ? 5 : 1, e.valeur - pas) })}
                  plus={() => majEtape(i, { valeur: Math.min(e.mode === "duree" ? 3600 : 500, e.valeur + pas) })}
                />
              </div>
            </li>
          );
        })}
      </ol>

      {circuit.etapes.length < 20 && (
        <div className="flex flex-col gap-[var(--stack-sm)]">
          <form
            className="flex gap-[var(--inline-sm)]"
            onSubmit={(ev) => {
              ev.preventDefault();
              ajouter(nom);
            }}
          >
            <input
              value={nom}
              onChange={(ev) => setNom(ev.target.value)}
              maxLength={60}
              placeholder="Ajouter une étape : pompes, corde à sauter…"
              aria-label="Nouvelle étape"
              enterKeyHint="done"
              className={CHAMP}
            />
            <button type="submit" disabled={!nom.trim()} className="kv-iconbtn kv-iconbtn-primary shrink-0" aria-label="Ajouter l’étape">
              <Icon name="add" size={22} />
            </button>
          </form>
          <div className="flex flex-wrap gap-[var(--inline-sm)]" aria-label="Étapes courantes">
            {restantes.slice(0, 8).map((s) => (
              <button key={s} type="button" onClick={() => ajouter(s)} className="kv-chip">
                <Icon name="add" size={16} /> {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-[var(--inline-sm)]">
        <Reglage
          label="Tours"
          valeur={String(circuit.tours)}
          moins={() => maj({ tours: Math.max(1, circuit.tours - 1) })}
          plus={() => maj({ tours: Math.min(50, circuit.tours + 1) })}
        />
        <Reglage
          label="Repos étape"
          valeur={formatChrono(circuit.repos_exercice_s)}
          moins={() => maj({ repos_exercice_s: Math.max(0, circuit.repos_exercice_s - 5) })}
          plus={() => maj({ repos_exercice_s: Math.min(600, circuit.repos_exercice_s + 5) })}
        />
        <Reglage
          label="Repos tour"
          valeur={formatChrono(circuit.repos_tour_s)}
          moins={() => maj({ repos_tour_s: Math.max(0, circuit.repos_tour_s - (circuit.repos_tour_s <= 30 ? 5 : 15)) })}
          plus={() => maj({ repos_tour_s: Math.min(900, circuit.repos_tour_s + (circuit.repos_tour_s < 30 ? 5 : 15)) })}
        />
      </div>
      <button
        type="button"
        onClick={() => {
          const t = tabata();
          maj({
            tours: t.tours,
            repos_exercice_s: t.repos_exercice_s,
            repos_tour_s: t.repos_tour_s,
            etapes: circuit.etapes.map((e) => ({ ...e, mode: "duree" as const, valeur: 20 })),
          });
        }}
        className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block"
      >
        <Icon name="timer" size={20} />
        <span className="kv-btn-label">Régler en Tabata · 8 × 20 s / 10 s</span>
      </button>
    </section>
  );
}
