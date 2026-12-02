"use client";
import { useState, useTransition } from "react";
import type { AlimentSortie } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { creerAlimentAction } from "./actions";

/** Feuille « Créer un aliment » : le nom et les valeurs de l'étiquette pour 100 g, la portion usuelle si on veut. */
type Props = { ouvert: boolean; nomInitial?: string; onFermer: () => void; onCree: (a: AlimentSortie) => void };

export const CHAMP =
  "h-[var(--control-lg)] w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring";
const nombre = (t: string) => Number(t.replace(",", "."));

export function CreerAliment({ ouvert, nomInitial = "", onFermer, onCree }: Props) {
  const [v, setV] = useState({ nom: nomInitial, marque: "", kcal: "", prot: "", gluc: "", lip: "", portion_g: "", portion_nom: "" });
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, start] = useTransition();
  const champ = (k: keyof typeof v) => ({ value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) });
  const valide = v.nom.trim().length > 0 && v.kcal !== "" && nombre(v.kcal) >= 0;
  const creer = () =>
    start(async () => {
      setErreur(null);
      const portion = nombre(v.portion_g);
      const r = await creerAlimentAction({
        nom: v.nom.trim(),
        marque: v.marque.trim() || null,
        kcal: nombre(v.kcal),
        prot: nombre(v.prot) || 0,
        gluc: nombre(v.gluc) || 0,
        lip: nombre(v.lip) || 0,
        ...(portion > 0 ? { portion_g: portion, portion_nom: v.portion_nom.trim() || null } : {}),
      });
      if (!r.ok) return setErreur("Vérifie les valeurs : elles sont pour 100 g (calories de 0 à 900, macros de 0 à 100).");
      onCree(r.valeur);
    });

  return (
    <BottomSheet
      ouvert={ouvert}
      onFermer={onFermer}
      titre="Créer un aliment"
      pleine
      module="nutrition"
      pied={
        <button type="button" disabled={!valide || occupe} onClick={creer} className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
          <span className="kv-btn-label">{occupe ? "…" : "Créer l’aliment"}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-[var(--stack-md)] pt-[var(--stack-xs)]">
        {erreur && (
          <p className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">{erreur}</p>
        )}
        <label className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Nom</span>
          <input {...champ("nom")} maxLength={200} placeholder="Ex. Skyr nature" className={CHAMP} />
        </label>
        <label className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Marque (facultatif)</span>
          <input {...champ("marque")} maxLength={80} className={CHAMP} />
        </label>
        <p className="px-[var(--inline-xs)] kv-overline">Pour 100 g</p>
        <div className="grid grid-cols-2 gap-[var(--inline-md)]">
          {(
            [
              ["kcal", "Calories (kcal)"],
              ["prot", "Protéines (g)"],
              ["gluc", "Glucides (g)"],
              ["lip", "Lipides (g)"],
            ] as const
          ).map(([k, nom]) => (
            <label key={k} className="flex flex-col gap-[var(--stack-xs)]">
              <span className="px-[var(--inline-xs)] type-title-sm">{nom}</span>
              <input {...champ(k)} type="text" inputMode="decimal" placeholder="0" className={CHAMP} />
            </label>
          ))}
        </div>
        <p className="px-[var(--inline-xs)] kv-overline">Portion usuelle (facultatif)</p>
        <div className="grid grid-cols-2 gap-[var(--inline-md)]">
          <label className="flex flex-col gap-[var(--stack-xs)]">
            <span className="px-[var(--inline-xs)] type-title-sm">Poids (g)</span>
            <input {...champ("portion_g")} type="text" inputMode="decimal" placeholder="150" className={CHAMP} />
          </label>
          <label className="flex flex-col gap-[var(--stack-xs)]">
            <span className="px-[var(--inline-xs)] type-title-sm">Nom</span>
            <input {...champ("portion_nom")} maxLength={40} placeholder="1 pot" className={CHAMP} />
          </label>
        </div>
      </div>
    </BottomSheet>
  );
}
