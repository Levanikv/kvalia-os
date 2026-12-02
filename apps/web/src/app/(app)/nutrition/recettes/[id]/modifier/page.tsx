import Link from "next/link";
import { notFound } from "next/navigation";
import { listerRecettes } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { session } from "@/lib/session";
import { EditeurRecette } from "../../EditeurRecette";

type Props = { params: Promise<{ id: string }> };

/** Modifier une recette (mêmes champs que la création) ou la supprimer. */
export default async function Page({ params }: Props) {
  const { id } = await params;
  const { supabase, user } = await session();
  const recette = (await listerRecettes(supabase, user.id)).find((r) => r.id === id);
  if (!recette) notFound();
  return (
    <ModuleFrame
      module="nutrition"
      titre="Modifier la recette"
      gauche={
        <Link href={`/nutrition/recettes/${id}`} className="kv-iconbtn" aria-label="Retour à la recette">
          <Icon name="chevron_left" size={24} />
        </Link>
      }
    >
      <EditeurRecette recette={recette} />
    </ModuleFrame>
  );
}
