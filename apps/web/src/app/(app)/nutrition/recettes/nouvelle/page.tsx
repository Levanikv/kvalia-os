import Link from "next/link";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { EditeurRecette } from "../EditeurRecette";

/** Nouvelle recette : nom, repas, portions, ingrédients (aliments + grammes) ou macros à la main, étapes. */
export default function Page() {
  return (
    <ModuleFrame
      module="nutrition"
      titre="Nouvelle recette"
      gauche={
        <Link href="/nutrition/recettes" className="kv-iconbtn" aria-label="Retour aux recettes">
          <Icon name="chevron_left" size={24} />
        </Link>
      }
    >
      <EditeurRecette />
    </ModuleFrame>
  );
}
