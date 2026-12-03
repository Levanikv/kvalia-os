import { listerComplements } from "@kvalia/core";
import { ModuleFrame } from "@/components/ModuleFrame";
import { RealtimeRefresh } from "@/components/RealtimeRefresh";
import { aujourdhui, session } from "@/lib/session";
import { dateLongue } from "../../sport/lib";
import { Pilulier } from "../Pilulier";
import { Posologie } from "./Posologie";

export const metadata = { title: "Pilulier · Nutrition" };

/**
 * Onglet Pilulier (Nutrition) : en haut ce qu'il y a à prendre aujourd'hui, à cocher ; en dessous sa posologie —
 * chaque complément avec sa dose, son moment et ses jours, rangés du matin au coucher. On ajoute, on modifie, on met
 * en pause dans une feuille. C'est une option : sans complément, l'écran explique et propose d'ajouter le premier.
 */
export default async function Page() {
  const { supabase, user } = await session();
  const auj = aujourdhui();
  const complements = await listerComplements(supabase, user.id, auj);
  return (
    <ModuleFrame module="nutrition" surTitre={dateLongue(auj)} titre="Pilulier">
      <RealtimeRefresh tables={["complements", "complements_prises"]} />
      <div className="cascade flex flex-col gap-[var(--stack-xl)]">
        <Pilulier complements={complements} jour={auj} modifiable gerer={false} />
        <Posologie complements={complements} />
      </div>
    </ModuleFrame>
  );
}
