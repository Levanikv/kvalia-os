"use client";
import Link from "next/link";
import { useState } from "react";
import { LIBELLES_REPAS, REPAS, type RecetteSortie, type Repas } from "@kvalia/core";
import { ChampRecherche } from "@/components/ChampRecherche";
import { Icon } from "@/components/Icon";
import { Puces } from "@/components/Puces";
import { Etoile } from "../Etoile";
import { CarteRecette } from "./CarteRecette";

/** Liste de ses recettes : la recherche, une rangée de puces (le repas), favoris d'abord. Chaque recette a son étoile. */
type Props = { recettes: RecetteSortie[]; repasInitial: Repas | null };

export function ListeRecettes({ recettes, repasInitial }: Props) {
  const [q, setQ] = useState("");
  const [repas, setRepas] = useState<Repas | null>(repasInitial);
  const t = q.trim().toLowerCase();
  const visibles = recettes.filter((r) => !t || r.nom.toLowerCase().includes(t)).filter((r) => !repas || !r.repas.length || r.repas.includes(repas));

  if (recettes.length === 0)
    return (
      <div className="flex flex-col gap-[var(--stack-md)]">
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-[var(--inset-lg)] text-center type-body-sm text-fg-secondary">
          Aucune recette : crée la première. Tu donnes ses ingrédients, l’app calcule les calories et les macros par portion.
        </p>
        <Link href="/nutrition/recettes/nouvelle" className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
          <Icon name="add" size={20} />
          <span className="kv-btn-label">Nouvelle recette</span>
        </Link>
      </div>
    );

  return (
    <div className="flex flex-col gap-[var(--stack-md)]">
      <ChampRecherche valeur={q} onChange={setQ} placeholder="Chercher une recette" label="Chercher une recette" />
      <Puces label="Repas" items={REPAS.map((r) => ({ cle: r, label: LIBELLES_REPAS[r] }))} actif={repas} onChoisir={setRepas} />
      {visibles.length === 0 ? (
        <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-[var(--inset-lg)] text-center type-body-sm text-fg-secondary">
          Aucune recette pour ces filtres. Retire-en un.
        </p>
      ) : (
        <ul className="flex flex-col gap-[var(--stack-sm)]">
          {visibles.map((r) => (
            <li key={r.id}>
              <CarteRecette
                recette={r}
                href={`/nutrition/recettes/${r.id}${repas ? `?repas=${repas}` : ""}`}
                etiquette={r.utilisations > 0 ? `Notée ${r.utilisations} fois` : undefined}
                action={<Etoile key={`${r.id}-${r.favori}`} genre="recette" id={r.id} favori={r.favori} nom={r.nom} />}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
