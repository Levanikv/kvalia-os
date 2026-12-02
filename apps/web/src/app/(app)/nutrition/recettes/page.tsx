import Link from "next/link";
import { listerRecettes, Repas } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { session } from "@/lib/session";
import { ListeRecettes } from "./ListeRecettes";

type Props = { searchParams: Promise<{ repas?: string }> };

/** Onglet Recettes : ses recettes (créées dans l'app ou par l'agent), favoris d'abord ; recherche, repas, « + » pour en créer une. */
export default async function Page({ searchParams }: Props) {
  const { supabase, user } = await session();
  const { repas } = await searchParams;
  const recettes = await listerRecettes(supabase, user.id);
  const initial = Repas.safeParse(repas);
  return (
    <ModuleFrame
      module="nutrition"
      surTitre={`${recettes.length} recette${recettes.length > 1 ? "s" : ""} · macros par portion`}
      titre="Mes recettes"
      action={
        <Link href="/nutrition/recettes/nouvelle" className="kv-iconbtn kv-iconbtn-primary" aria-label="Nouvelle recette">
          <Icon name="add" size={24} />
        </Link>
      }
    >
      <ListeRecettes recettes={recettes} repasInitial={initial.success ? initial.data : null} />
    </ModuleFrame>
  );
}
