"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { marquerFavoriAction } from "./actions";

/** L'étoile des favoris (aliment, recette, repas enregistré) : bascule tout de suite, l'outil `marquer_favori` suit. */
type Props = { genre: "aliment" | "recette" | "repas"; id: string; favori: boolean; nom: string; onChange?: (favori: boolean) => void };

export function Etoile({ genre, id, favori, nom, onChange }: Props) {
  const router = useRouter();
  const [actif, setActif] = useState(favori);
  const [occupe, start] = useTransition();
  return (
    <button
      type="button"
      disabled={occupe}
      aria-pressed={actif}
      aria-label={actif ? `Retirer ${nom} des favoris` : `Mettre ${nom} en favori`}
      onClick={() => {
        const voulu = !actif;
        setActif(voulu);
        start(async () => {
          const r = await marquerFavoriAction(genre, id, voulu);
          if (!r.ok) return setActif(!voulu);
          onChange?.(voulu);
          router.refresh();
        });
      }}
      className={`kv-iconbtn shrink-0 ${actif ? "text-fg-brand" : "text-icon-tertiary"}`}
    >
      <Icon name="star" filled={actif} size={22} />
    </button>
  );
}
