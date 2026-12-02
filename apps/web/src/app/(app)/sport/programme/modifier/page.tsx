import { redirect } from "next/navigation";
import { aujourdhui, session } from "@/lib/session";
import { donneesProgramme } from "../donnees";
import { EditeurProgramme } from "../EditeurProgramme";

export const metadata = { title: "Modifier le programme · Sport" };

/**
 * Modifier le programme actif (sans en recréer un) : nom, semaine type jour par jour (mes séances), nombre de
 * semaines, à partir de quand — ou l'arrêter. Outils du noyau : modifier_programme, arreter_programme.
 */
export default async function Page() {
  const { supabase, user } = await session();
  const d = await donneesProgramme(supabase, user.id);
  if (!d.prog) redirect("/sport/programme/nouveau");
  const semaines = (d.prog.rythme as { semaines?: number } | null)?.semaines ?? d.params.semaines;
  return (
    <EditeurProgramme
      programme={{ nom: d.prog.nom, debut: d.prog.debut }}
      remplace={false}
      initial={{ nom: d.prog.nom, semaines, seances: d.semaineType }}
      modeles={d.modeles}
      aujourdhui={aujourdhui()}
    />
  );
}
