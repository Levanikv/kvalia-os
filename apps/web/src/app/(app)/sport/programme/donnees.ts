import type { SupabaseClient } from "@supabase/supabase-js";
import { chargerModeles, dureeModele, parametresSport, type Database } from "@kvalia/core";

/** Ce qu'il faut à l'éditeur de programme : mes séances, la semaine type en cours et le programme actif. */
export async function donneesProgramme(db: SupabaseClient<Database>, userId: string) {
  const [params, modeles, { data: prog }] = await Promise.all([
    parametresSport(db, userId),
    chargerModeles(db, userId),
    db.from("programmes").select("id, nom, debut, fin, rythme").eq("actif", true).maybeSingle(),
  ]);
  return {
    params,
    prog,
    semaineType: params.seances_perso.filter((x) => modeles[x.modele_id]),
    modeles: Object.values(modeles).map((m) => ({
      id: m.id,
      nom: m.nom,
      type: m.type as string,
      nb: m.exercices.length,
      duree: dureeModele(m.exercices, params.effort_s_par_serie),
    })),
  };
}
