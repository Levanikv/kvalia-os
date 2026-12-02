import type { SupabaseClient } from "@supabase/supabase-js";
import { chargerModeles, dureeModele, parametresSport, programmeActifDetail, type Database } from "@kvalia/core";

/** Ce qu'il faut à l'éditeur de programme : mes séances, la semaine type en cours et le programme actif. */
export async function donneesProgramme(db: SupabaseClient<Database>, userId: string) {
  const [params, modeles, prog] = await Promise.all([parametresSport(db, userId), chargerModeles(db, userId), programmeActifDetail(db, userId)]);
  return {
    /** Programme actif (nom, début, semaines, `manuel` = créé avec ses séances) ou `null`. */
    prog,
    semaineType: (prog?.semaine_type ?? []).map((x) => ({ jour: x.jour, modele_id: x.modele_id })),
    modeles: Object.values(modeles).map((m) => ({
      id: m.id,
      nom: m.nom,
      type: m.type as string,
      nb: m.exercices.length,
      duree: dureeModele(m.exercices, params.effort_s_par_serie),
    })),
  };
}
