import { redirect } from "next/navigation";
import { chargerModeles, dureeModele, parametresSport } from "@kvalia/core";
import { aujourdhui, session } from "@/lib/session";
import { ChoixSeance } from "./ChoixSeance";

export const metadata = { title: "S’entraîner aujourd’hui · Sport" };

/**
 * « S'entraîner aujourd'hui » (plein écran) : on lance une de ses séances (outil planifier_seance_perso, une fois).
 * On arrive ensuite sur la séance, prête à démarrer. Une séance en cours reprend la main ; une séance du programme
 * prévue aujourd'hui est rappelée, pas remplacée.
 */
export default async function Page() {
  const { supabase, user } = await session();
  const auj = aujourdhui();
  const [params, modeles, { data: duJour }] = await Promise.all([
    parametresSport(supabase, user.id),
    chargerModeles(supabase, user.id),
    supabase.from("seances").select("id, titre, type, etat, programme_id").eq("jour", auj).neq("type", "boxe").order("created_at"),
  ]);
  const seances = duJour ?? [];
  const enCours = seances.find((s) => s.etat === "en_cours");
  if (enCours) redirect(`/sport/seance/${enCours.id}`);
  const prevue = seances.find((s) => s.etat === "prevue");

  return (
    <ChoixSeance
      aujourdhui={auj}
      modeles={Object.values(modeles).map((m) => ({
        id: m.id,
        nom: m.nom,
        nb: m.exercices.length,
        duree: dureeModele(m.exercices, params.effort_s_par_serie),
      }))}
      auProgramme={prevue?.programme_id ? { id: prevue.id, titre: prevue.titre ?? "Séance" } : null}
      proposition={prevue && !prevue.programme_id ? { id: prevue.id, titre: prevue.titre ?? "Séance" } : null}
    />
  );
}
