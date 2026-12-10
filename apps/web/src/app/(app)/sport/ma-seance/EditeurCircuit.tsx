"use client";
import { useState } from "react";
import { reposApres, resumeCircuit, tabata, type Circuit, type EtapeCircuit } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { formatChrono } from "../lib";

/**
 * Éditeur d'un circuit (ADR 0026), présenté comme le minuteur se joue : une **pile** de blocs, de haut en bas —
 * préparation, puis le tour (chaque étape, et le repos qui la suit), puis le repos entre les tours. Chaque bloc se
 * touche pour se régler dans une feuille : nom, temps ou répétitions, durée, ordre. Le repos entre les étapes est le
 * même partout tant qu'on ne le règle pas étape par étape. Les règles (déroulé, durée) sont dans le noyau.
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
const MAX_ETAPES = 20;

export const CIRCUIT_VIDE: Circuit = { etapes: [], tours: 3, repos_exercice_s: 15, repos_tour_s: 60, preparation_s: 10 };

/** Ce qu'on règle dans la feuille ; `i = null` : une étape en cours d'ajout, pas encore dans le circuit. */
type Cible = { g: "prep" } | { g: "etape"; i: number | null } | { g: "repos"; i: number } | { g: "repos_tour" };

const pasDuree = (v: number) => (v < 30 ? 5 : v < 120 ? 10 : 30);
const temps = (s: number) => (s > 0 ? formatChrono(s) : "Aucun");
const cibleEtape = (e: EtapeCircuit) => (e.mode === "duree" ? formatChrono(e.valeur) : `${e.valeur} reps`);

export function EditeurCircuit({ circuit, onChange }: { circuit: Circuit; onChange: (c: Circuit) => void }) {
  const [cible, setCible] = useState<Cible | null>(null);
  // L'étape de la feuille : un brouillon tant qu'elle est neuve ; son nom, tant qu'on le tape (jamais vide dans le circuit).
  const [neuve, setNeuve] = useState<EtapeCircuit>({ nom: "", mode: "duree", valeur: 30 });
  const [nom, setNom] = useState("");
  const maj = (p: Partial<Circuit>) => onChange({ ...circuit, ...p });
  const majEtape = (i: number, p: Partial<EtapeCircuit>) => maj({ etapes: circuit.etapes.map((e, k) => (k === i ? { ...e, ...p } : e)) });
  const nb = circuit.etapes.length;
  const memeRepos = circuit.etapes.every((e) => e.repos_s == null);

  function ouvrirEtape(i: number | null) {
    // Une nouvelle étape reprend le réglage de la précédente : on enchaîne les ajouts sans tout re-régler.
    const modele = circuit.etapes.at(-1);
    if (i === null) setNeuve({ nom: "", mode: modele?.mode ?? "duree", valeur: modele?.valeur ?? 30 });
    setNom(i === null ? "" : circuit.etapes[i].nom);
    setCible({ g: "etape", i });
  }
  function changer(p: Partial<EtapeCircuit>) {
    if (cible?.g !== "etape") return;
    if (cible.i === null) setNeuve((e) => ({ ...e, ...p }));
    else majEtape(cible.i, p);
  }
  function nommer(n: string) {
    const v = n.slice(0, 60);
    setNom(v);
    if (cible?.g === "etape" && cible.i === null) setNeuve((e) => ({ ...e, nom: v }));
    else if (v.trim()) changer({ nom: v });
  }
  function deplacer(i: number, d: -1 | 1) {
    const j = i + d;
    if (j < 0 || j >= nb) return;
    const c = [...circuit.etapes];
    [c[i], c[j]] = [c[j], c[i]];
    maj({ etapes: c });
    setCible({ g: "etape", i: j });
  }
  function dupliquer(i: number) {
    if (nb >= MAX_ETAPES) return;
    maj({ etapes: [...circuit.etapes.slice(0, i + 1), { ...circuit.etapes[i] }, ...circuit.etapes.slice(i + 1)] });
    setCible({ g: "etape", i: i + 1 });
  }
  function retirer(i: number) {
    setCible(null);
    maj({ etapes: circuit.etapes.filter((_, k) => k !== i) });
  }
  function fermer() {
    // Une étape neuve n'entre dans le circuit que nommée.
    if (cible?.g === "etape" && cible.i === null && neuve.nom.trim() && nb < MAX_ETAPES)
      maj({ etapes: [...circuit.etapes, { ...neuve, nom: neuve.nom.trim() }] });
    setCible(null);
  }
  function reglerRepos(i: number, v: number) {
    if (memeRepos) maj({ repos_exercice_s: v });
    else majEtape(i, { repos_s: v });
  }
  function reglerTabata() {
    const t = tabata();
    maj({
      tours: t.tours,
      repos_exercice_s: t.repos_exercice_s,
      repos_tour_s: t.repos_tour_s,
      etapes: circuit.etapes.map(({ nom, exercice_id }) => ({ nom, exercice_id, mode: "duree" as const, valeur: 20 })),
    });
  }

  const etape = cible?.g === "etape" ? (cible.i === null ? neuve : circuit.etapes[cible.i]) : undefined;
  const rang = cible?.g === "etape" ? cible.i : null;
  const titre =
    cible?.g === "prep"
      ? "Préparation"
      : cible?.g === "repos_tour"
        ? "Repos entre les tours"
        : cible?.g === "repos"
          ? "Repos"
          : etape?.nom.trim() || "Nouvelle étape";

  return (
    <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Minuteur">
      <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
        <h2 className="type-title-lg">Minuteur</h2>
        {nb > 0 && <span className="kv-mono">{resumeCircuit(circuit)}</span>}
      </div>

      <div className="flex flex-col gap-[var(--stack-xs)]">
        <Bloc
          icone="hourglass_top"
          label="Préparation"
          detail="avant le départ"
          valeur={temps(circuit.preparation_s)}
          onClick={() => setCible({ g: "prep" })}
        />

        {/* Le tour : ses étapes et les repos qui les séparent, répété N fois. */}
        <div className="overflow-hidden rounded-[var(--radius-tile)] border border-line-default bg-surface-container-default">
          <div className="flex items-center gap-[var(--inline-md)] border-b border-line-subtle py-[var(--inset-xs)] pl-[var(--inset-md)] pr-[var(--inset-xs)]">
            <Icon name="repeat" size={20} className="shrink-0 text-icon-brand" />
            <span className="min-w-0 flex-1">
              <span className="block type-title-sm">Tours</span>
              <span className="block kv-mono">le tour est répété</span>
            </span>
            <button
              type="button"
              onClick={() => maj({ tours: Math.max(1, circuit.tours - 1) })}
              disabled={circuit.tours <= 1}
              className="kv-iconbtn"
              aria-label="Un tour de moins"
            >
              <Icon name="remove" size={20} />
            </button>
            <span className="w-9 text-center type-title-lg tabular-nums" aria-live="polite">
              ×{circuit.tours}
            </span>
            <button
              type="button"
              onClick={() => maj({ tours: Math.min(50, circuit.tours + 1) })}
              disabled={circuit.tours >= 50}
              className="kv-iconbtn"
              aria-label="Un tour de plus"
            >
              <Icon name="add" size={20} />
            </button>
          </div>

          <ol>
            {circuit.etapes.map((e, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => ouvrirEtape(i)}
                  className="tap flex min-h-[var(--control-xl)] w-full items-center gap-[var(--inline-md)] px-[var(--inset-md)] text-left"
                >
                  <span className="kv-mono w-5 shrink-0">{String(i + 1).padStart(2, "0")}</span>
                  <span className="min-w-0 flex-1 truncate type-title-sm">{e.nom || "Sans nom"}</span>
                  <span className="shrink-0 type-title-sm tabular-nums text-fg-brand">{cibleEtape(e)}</span>
                  <Icon name="chevron_right" size={18} className="shrink-0 text-icon-tertiary" />
                </button>
                {i < nb - 1 && (
                  <button
                    type="button"
                    onClick={() => setCible({ g: "repos", i })}
                    className="tap flex min-h-[var(--control-md)] w-full items-center gap-[var(--inline-md)] border-y border-line-subtle bg-surface-container-sunken px-[var(--inset-md)] text-left"
                    aria-label={`Repos après ${e.nom} : ${temps(reposApres(circuit, i))}`}
                  >
                    <Icon name="pause" size={16} className="w-5 shrink-0 text-icon-tertiary" />
                    <span className="min-w-0 flex-1 type-body-sm text-fg-secondary">{reposApres(circuit, i) > 0 ? "Repos" : "On enchaîne"}</span>
                    {reposApres(circuit, i) > 0 && (
                      <span className="shrink-0 type-label-lg tabular-nums text-fg-secondary">{formatChrono(reposApres(circuit, i))}</span>
                    )}
                    <Icon name="chevron_right" size={18} className="shrink-0 text-icon-tertiary" />
                  </button>
                )}
              </li>
            ))}
          </ol>

          {nb < MAX_ETAPES && (
            <button
              type="button"
              onClick={() => ouvrirEtape(null)}
              className={`tap flex min-h-[var(--control-xl)] w-full items-center gap-[var(--inline-md)] px-[var(--inset-md)] text-left text-fg-brand ${nb ? "border-t border-line-subtle" : ""}`}
            >
              <Icon name="add" size={20} className="w-5 shrink-0" />
              <span className="type-title-sm">{nb ? "Ajouter une étape" : "Ajouter la première étape"}</span>
            </button>
          )}
        </div>

        {circuit.tours > 1 && (
          <Bloc
            icone="self_improvement"
            label="Repos entre les tours"
            detail={`${circuit.tours - 1} fois`}
            valeur={temps(circuit.repos_tour_s)}
            onClick={() => setCible({ g: "repos_tour" })}
          />
        )}
      </div>

      {nb > 0 && (
        <button type="button" onClick={reglerTabata} className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
          <Icon name="timer" size={20} />
          <span className="kv-btn-label">Régler en Tabata · 8 × 20 s / 10 s</span>
        </button>
      )}

      <BottomSheet
        ouvert={cible !== null}
        onFermer={fermer}
        titre={titre}
        module="sport"
        pied={
          <button
            type="button"
            onClick={fermer}
            disabled={cible?.g === "etape" && cible.i === null && !neuve.nom.trim()}
            className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block"
          >
            <span className="kv-btn-label">{cible?.g === "etape" && cible.i === null ? "Ajouter" : "OK"}</span>
          </button>
        }
      >
        {cible?.g === "prep" && (
          <Valeur
            valeur={circuit.preparation_s}
            affiche={temps(circuit.preparation_s)}
            unite="avant le premier effort"
            min={0}
            max={60}
            pas={5}
            raccourcis={[0, 5, 10, 15, 30]}
            libelle={temps}
            onChange={(v) => maj({ preparation_s: v })}
          />
        )}

        {cible?.g === "repos_tour" && (
          <Valeur
            valeur={circuit.repos_tour_s}
            affiche={temps(circuit.repos_tour_s)}
            unite="entre deux tours"
            min={0}
            max={900}
            pas={circuit.repos_tour_s < 30 ? 5 : 15}
            raccourcis={[0, 30, 60, 90, 120, 180]}
            libelle={temps}
            onChange={(v) => maj({ repos_tour_s: v })}
          />
        )}

        {cible?.g === "repos" && (
          <div className="flex flex-col gap-[var(--stack-lg)]">
            <Valeur
              valeur={reposApres(circuit, cible.i)}
              affiche={temps(reposApres(circuit, cible.i))}
              unite={memeRepos ? "entre toutes les étapes" : `après ${circuit.etapes[cible.i]?.nom ?? "cette étape"}`}
              min={0}
              max={600}
              pas={5}
              raccourcis={[0, 10, 15, 20, 30, 45, 60]}
              libelle={temps}
              onChange={(v) => reglerRepos(cible.i, v)}
            />
            {nb > 2 && (
              <button
                type="button"
                role="switch"
                aria-checked={memeRepos}
                onClick={() => {
                  const v = reposApres(circuit, cible.i);
                  // Même repos partout : celui-ci devient le repos du circuit. Sinon, chaque étape garde le sien.
                  if (memeRepos) maj({ etapes: circuit.etapes.map((e) => ({ ...e, repos_s: circuit.repos_exercice_s })) });
                  else maj({ repos_exercice_s: v, etapes: circuit.etapes.map((e) => ({ ...e, repos_s: null })) });
                }}
                className={`kv-switch w-full justify-between bg-surface-container-default ${memeRepos ? "is-on" : ""}`}
              >
                <span className="text-left">
                  <span className="block type-label-lg">Même repos partout</span>
                  <span className="block kv-mono">{memeRepos ? "un seul réglage pour le tour" : "chaque repos se règle à part"}</span>
                </span>
                <span className="kv-switch-track">
                  <span className="kv-switch-thumb" />
                </span>
              </button>
            )}
          </div>
        )}

        {cible?.g === "etape" && etape && (
          <div className="flex flex-col gap-[var(--stack-lg)]">
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <input
                value={nom}
                onChange={(ev) => nommer(ev.target.value)}
                placeholder="Pompes, corde à sauter…"
                aria-label="Nom de l’étape"
                enterKeyHint="done"
                className="h-[var(--control-lg)] w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring"
              />
              {!nom.trim() && (
                <div className="flex flex-wrap gap-[var(--inline-sm)]" aria-label="Étapes courantes">
                  {SUGGESTIONS.filter((s) => !circuit.etapes.some((e) => e.nom === s)).map((s) => (
                    <button key={s} type="button" onClick={() => nommer(s)} className="kv-chip">
                      {s}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-[var(--inline-sm)]" role="radiogroup" aria-label="Au temps ou aux répétitions">
              {(
                [
                  ["duree", "Au temps", "timer"],
                  ["reps", "Aux répétitions", "tag"],
                ] as const
              ).map(([m, l, ic]) => (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={etape.mode === m}
                  onClick={() => etape.mode !== m && changer({ mode: m, valeur: m === "duree" ? 30 : 10 })}
                  className={`kv-chip justify-center ${etape.mode === m ? "is-on" : ""}`}
                >
                  <Icon name={ic} size={16} /> {l}
                </button>
              ))}
            </div>

            {etape.mode === "duree" ? (
              <Valeur
                valeur={etape.valeur}
                affiche={formatChrono(etape.valeur)}
                unite="d’effort"
                min={5}
                max={3600}
                pas={pasDuree(etape.valeur)}
                raccourcis={[20, 30, 45, 60, 90, 120]}
                libelle={formatChrono}
                onChange={(v) => changer({ valeur: v })}
              />
            ) : (
              <Valeur
                valeur={etape.valeur}
                affiche={String(etape.valeur)}
                unite="répétitions, puis « Fait »"
                min={1}
                max={500}
                pas={etape.valeur < 20 ? 1 : 5}
                raccourcis={[5, 10, 15, 20, 30, 50]}
                libelle={String}
                onChange={(v) => changer({ valeur: v })}
              />
            )}

            {rang !== null && (
              <div className="grid grid-cols-4 gap-[var(--inline-sm)] border-t border-line-subtle pt-[var(--stack-md)]">
                <Geste icone="arrow_upward" label="Monter" onClick={() => deplacer(rang, -1)} inactif={rang === 0} />
                <Geste icone="arrow_downward" label="Descendre" onClick={() => deplacer(rang, 1)} inactif={rang === nb - 1} />
                <Geste icone="content_copy" label="Dupliquer" onClick={() => dupliquer(rang)} inactif={nb >= MAX_ETAPES} />
                <Geste icone="delete" label="Retirer" onClick={() => retirer(rang)} />
              </div>
            )}
          </div>
        )}
      </BottomSheet>
    </section>
  );
}

/** Un bloc de la pile hors du tour (préparation, repos entre les tours) : une ligne qui se touche. */
function Bloc({ icone, label, detail, valeur, onClick }: { icone: string; label: string; detail: string; valeur: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="tap flex min-h-[var(--control-xl)] w-full items-center gap-[var(--inline-md)] rounded-[var(--radius-tile)] border border-line-subtle bg-surface-container-sunken px-[var(--inset-md)] text-left"
    >
      <Icon name={icone} size={20} className="shrink-0 text-icon-secondary" />
      <span className="min-w-0 flex-1">
        <span className="block type-title-sm">{label}</span>
        <span className="block kv-mono">{detail}</span>
      </span>
      <span className="shrink-0 type-title-sm tabular-nums">{valeur}</span>
      <Icon name="chevron_right" size={18} className="shrink-0 text-icon-tertiary" />
    </button>
  );
}

/** Le réglage d'une valeur dans la feuille : la valeur en grand entre − et +, et les valeurs courantes d'un tap. */
function Valeur({
  valeur,
  affiche,
  unite,
  min,
  max,
  pas,
  raccourcis,
  libelle,
  onChange,
}: {
  valeur: number;
  affiche: string;
  unite: string;
  min: number;
  max: number;
  pas: number;
  raccourcis: number[];
  libelle: (v: number) => string;
  onChange: (v: number) => void;
}) {
  const borne = (v: number) => Math.min(max, Math.max(min, v));
  return (
    <div className="flex flex-col gap-[var(--stack-md)]">
      <div className="flex items-center justify-between gap-[var(--inline-md)]">
        <button
          type="button"
          onClick={() => onChange(borne(valeur - pas))}
          disabled={valeur <= min}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-line-default bg-surface-container-default disabled:opacity-40"
          aria-label="Moins"
        >
          <Icon name="remove" size={24} />
        </button>
        <span className="flex min-w-0 flex-col items-center" aria-live="polite">
          <span className="type-display-md tabular-nums">{affiche}</span>
          <span className="kv-mono">{unite}</span>
        </span>
        <button
          type="button"
          onClick={() => onChange(borne(valeur + pas))}
          disabled={valeur >= max}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-line-default bg-surface-container-default disabled:opacity-40"
          aria-label="Plus"
        >
          <Icon name="add" size={24} />
        </button>
      </div>
      <div className="flex flex-wrap justify-center gap-[var(--inline-sm)]" role="radiogroup" aria-label="Valeurs courantes">
        {raccourcis.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={valeur === r}
            onClick={() => onChange(r)}
            className={`kv-chip ${valeur === r ? "is-on" : ""}`}
          >
            {libelle(r)}
          </button>
        ))}
      </div>
    </div>
  );
}

function Geste({ icone, label, onClick, inactif }: { icone: string; label: string; onClick: () => void; inactif?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={inactif}
      className="tap flex flex-col items-center gap-[var(--stack-2xs)] rounded-[var(--radius-input)] py-[var(--inset-xs)] text-fg-secondary disabled:opacity-40"
    >
      <Icon name={icone} size={20} />
      <span className="type-label-md">{label}</span>
    </button>
  );
}
