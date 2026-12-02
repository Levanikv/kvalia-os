import Link from "next/link";
import { SOURCE_EXERCICES, parametresSport, poidsActuel } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { session } from "@/lib/session";
import { FormulaireSport } from "./FormulaireSport";

/** Réglages Sport : façon de s'entraîner, durée, profil, matériel, poids. Le programme se crée dans Sport › Programme. */
export default async function Page() {
  const { supabase, user } = await session();
  const params = await parametresSport(supabase, user.id);
  const [{ poids, source }, { data: prog }, { data: materiels }] = await Promise.all([
    poidsActuel(supabase, user.id, params),
    supabase.from("programmes").select("id, nom, debut, fin").eq("actif", true).maybeSingle(),
    supabase.from("exercices_ref").select("equipement").eq("source", SOURCE_EXERCICES).not("equipement", "is", null).limit(3000),
  ]);
  const compteMateriel = new Map<string, number>();
  for (const m of materiels ?? []) compteMateriel.set(m.equipement!, (compteMateriel.get(m.equipement!) ?? 0) + 1);

  return (
    <ModuleFrame
      module="reglages"
      titre="Sport"
      sousTitre="Ta façon de t’entraîner, ton profil, ton matériel"
      gauche={
        <Link href="/reglages" className="tap flex w-10 items-center justify-center rounded-full" aria-label="Retour">
          <Icon name="arrow_back" size={24} />
        </Link>
      }
    >
      <Link
        href={prog ? "/sport/programme/modifier" : "/sport/programme/nouveau"}
        className="tap mt-2 flex items-center justify-between rounded-lg bg-surface-brand-subtle px-4 text-sm font-medium"
        data-module="sport"
      >
        <span className="flex items-center gap-2">
          <Icon name="bolt" size={20} filled className="text-fg-brand" /> {prog ? "Modifier mon programme" : "Créer mon programme"}
        </span>
        <Icon name="chevron_right" size={18} className="text-fg-tertiary" />
      </Link>
      <FormulaireSport
        initial={params}
        poids={{ valeur: poids, source }}
        programme={prog ? { nom: prog.nom, debut: prog.debut, fin: prog.fin } : null}
        materiels={[...compteMateriel.entries()].sort((a, b) => b[1] - a[1])}
      />
    </ModuleFrame>
  );
}
