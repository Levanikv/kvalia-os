import { aujourdhui, session } from "@/lib/session";
import { donneesProgramme } from "../donnees";
import { EditeurProgramme } from "../EditeurProgramme";

export const metadata = { title: "Nouveau programme · Sport" };

/**
 * Nouveau programme (plein écran, depuis l'onglet Programme) : un nom, mes séances posées sur la semaine, un nombre
 * de semaines, un premier jour. Rien n'est généré. Outil du noyau : creer_programme.
 */
export default async function Page() {
  const { supabase, user } = await session();
  const d = await donneesProgramme(supabase, user.id);
  return (
    <EditeurProgramme
      programme={null}
      remplace={!!d.prog}
      initial={{ nom: "", semaines: 8, seances: d.prog ? [] : d.semaineType }}
      modeles={d.modeles}
      aujourdhui={aujourdhui()}
    />
  );
}
