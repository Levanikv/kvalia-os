"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ACTIVITES, kcalActivite } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { Toast } from "@/components/Toast";
import { ajouterActiviteAction } from "./actions";

/**
 * « J'ai fait autre chose » : sous la séance du jour, noter une activité en plus du programme (sac de frappe,
 * shadow boxing, course…) avec sa durée (outil `ajouter_activite`). Elle arrive comme une séance déjà faite, ses
 * calories comptent dans la journée, et on peut la garder dans « Mes séances ». Ses activités récentes passent en
 * tête, avec leur dernière durée : on les renote en deux gestes.
 */
type Recente = { nom: string; type: string; duree_min: number };
type Props = { jour: string; aujourdhui: string; poids: number; recentes: Recente[] };

const DUREES = [10, 15, 20, 30, 45, 60];
const BAS_TOAST = "calc(var(--page-tabbar-offset) + var(--tabbar-h) + var(--stack-md))";
const nf = (n: number) => n.toLocaleString("fr-FR");

export function ActiviteEnPlus({ jour, aujourdhui, poids, recentes }: Props) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const [nom, setNom] = useState("");
  const [libre, setLibre] = useState(false);
  const [duree, setDuree] = useState(15);
  const [garder, setGarder] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [occupe, start] = useTransition();

  // Ses activités d'abord, puis les courantes qu'il n'a pas encore notées.
  const choix = [...recentes.map((r) => r.nom), ...ACTIVITES.map((a) => a.nom).filter((n) => !recentes.some((r) => r.nom === n))];
  const kcal = nom.trim() ? kcalActivite(nom.trim(), duree, poids) : 0;
  const choisir = (n: string) => {
    setLibre(false);
    setNom(n);
    const derniere = recentes.find((r) => r.nom === n);
    if (derniere) setDuree(derniere.duree_min);
  };
  const ajouter = () =>
    start(async () => {
      setErreur(null);
      const r = await ajouterActiviteAction({ nom: nom.trim(), duree_min: duree, jour, enregistrer: garder });
      if (!r.ok) return setErreur(r.erreur);
      setOuvert(false);
      setToast(`${r.valeur.nom} · ${nf(r.valeur.duree_min)} min · ${nf(r.valeur.kcal)} kcal brûlées`);
      router.refresh();
    });

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setNom("");
          setLibre(false);
          setGarder(false);
          setErreur(null);
          setOuvert(true);
        }}
        className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block border border-line-default"
      >
        <Icon name="add" size={20} />
        <span className="kv-btn-label">{jour === aujourdhui ? "J’ai fait autre chose aujourd’hui" : "Ajouter une activité ce jour-là"}</span>
      </button>

      <BottomSheet
        ouvert={ouvert}
        onFermer={() => setOuvert(false)}
        titre="Activité en plus"
        module="sport"
        pied={
          <button type="button" disabled={occupe || !nom.trim()} onClick={ajouter} className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
            <span className="kv-btn-label">{occupe ? "…" : nom.trim() ? `Ajouter · ${nf(duree)} min · ≈ ${nf(kcal)} kcal` : "Choisis une activité"}</span>
          </button>
        }
      >
        <div className="flex flex-col gap-[var(--stack-lg)] pt-[var(--stack-xs)]">
          {erreur && (
            <p className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">{erreur}</p>
          )}

          <div className="flex flex-col gap-[var(--stack-sm)]">
            <p className="px-[var(--inline-xs)] type-title-sm">Quoi ?</p>
            <div className="flex flex-wrap gap-[var(--inline-sm)]" role="radiogroup" aria-label="Activité">
              {choix.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={!libre && nom === n}
                  onClick={() => choisir(n)}
                  className={`kv-chip ${!libre && nom === n ? "is-on" : ""}`}
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                role="radio"
                aria-checked={libre}
                onClick={() => {
                  setLibre(true);
                  setNom("");
                }}
                className={`kv-chip ${libre ? "is-on" : ""}`}
              >
                Autre…
              </button>
            </div>
            {libre && (
              <input
                value={nom}
                onChange={(e) => setNom(e.target.value)}
                maxLength={60}
                autoFocus
                placeholder="Padel, escalade, foot…"
                aria-label="Nom de l’activité"
                className="h-[var(--control-lg)] w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring"
              />
            )}
          </div>

          <div className="flex flex-col gap-[var(--stack-sm)]">
            <p className="px-[var(--inline-xs)] type-title-sm">Combien de temps ?</p>
            <div className="flex items-center justify-between rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-xs)]">
              <button
                type="button"
                onClick={() => setDuree(Math.max(1, duree - (duree <= 15 ? 1 : 5)))}
                className="kv-iconbtn bg-surface-container-default"
                aria-label="Moins longtemps"
              >
                <Icon name="remove" size={20} />
              </button>
              <span className="flex items-baseline gap-[var(--inline-xs)]">
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={300}
                  value={duree || ""}
                  onChange={(e) => setDuree(Math.max(0, Math.min(300, Math.round(Number(e.target.value) || 0))))}
                  onFocus={(e) => e.target.select()}
                  style={{ width: `${Math.max(2, String(duree).length) + 0.5}ch` }}
                  className="bg-transparent text-right type-display-md tabular-nums outline-none"
                  aria-label="Durée en minutes"
                />
                <span className="type-title-md text-fg-secondary">min</span>
              </span>
              <button
                type="button"
                onClick={() => setDuree(Math.min(300, duree + (duree < 15 ? 1 : 5)))}
                className="kv-iconbtn bg-surface-container-default"
                aria-label="Plus longtemps"
              >
                <Icon name="add" size={20} />
              </button>
            </div>
            <div className="flex flex-wrap gap-[var(--inline-sm)]" role="group" aria-label="Durées courantes">
              {DUREES.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={duree === d}
                  onClick={() => setDuree(d)}
                  className={`kv-chip tabular-nums ${duree === d ? "is-on" : ""}`}
                >
                  {d} min
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={garder}
            onClick={() => setGarder(!garder)}
            className={`kv-switch w-full justify-between bg-surface-container-default ${garder ? "is-on" : ""}`}
          >
            <span className="text-left">
              <span className="block type-title-sm">Garder dans Mes séances</span>
              <span className="block type-body-sm text-fg-secondary">Pour la planifier ou la relancer au chrono une autre fois.</span>
            </span>
            <span className="kv-switch-track">
              <span className="kv-switch-thumb" />
            </span>
          </button>
        </div>
      </BottomSheet>
      <Toast message={toast} onFermer={() => setToast(null)} bas={BAS_TOAST} />
    </>
  );
}
