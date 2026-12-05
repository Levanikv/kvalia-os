import Link from "next/link";
import {
  derniersRepas,
  journalDuJour,
  LIBELLES_REPAS,
  listerAlimentsFavoris,
  listerRecettes,
  listerRepasEnregistres,
  REPAS,
  Repas,
  repasDuMoment,
} from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { aujourdhui, session } from "@/lib/session";
import { dateLongue, jourDepuis, jourRelatif } from "../../sport/lib";
import { alimentsRecents, lienAjout } from "../donnees";
import { AjouterRepas } from "./AjouterRepas";
import { ChoixRepas } from "./ChoixRepas";

type Props = { searchParams: Promise<{ repas?: string; jour?: string }> };

/**
 * « Ajouter à un repas » (plein écran, ouvert par le « + » d'un repas ou celui de la barre) : on choisit le repas,
 * puis d'où vient ce qu'on mange — **Favoris** (ses aliments, recettes et repas à l'étoile), **Aliments** (recherche,
 * scan, photo, saisie rapide, récents, création d'un aliment), **Recettes** (les siennes) ou **Repas** (ses repas
 * enregistrés, notés d'un geste). Une seule recherche couvre les quatre. Noter ne quitte pas l'écran : on enchaîne,
 * puis « Terminé » (barre fixe) ramène au journal. Rien n'est proposé par l'app. Un jour futur est ramené à aujourd'hui.
 */
export default async function Page({ searchParams }: Props) {
  const { supabase, user } = await session();
  const sp = await searchParams;
  const auj = aujourdhui();
  const demande = jourDepuis(sp.jour, auj);
  const jour = demande > auj ? auj : demande;
  const choix = Repas.safeParse(sp.repas);
  const repas = choix.success ? choix.data : repasDuMoment();

  const [journal, recettes, mesRepas, alimentsFavoris, recents, precedents] = await Promise.all([
    journalDuJour(supabase, user.id, jour),
    listerRecettes(supabase, user.id),
    listerRepasEnregistres(supabase, user.id),
    listerAlimentsFavoris(supabase, user.id),
    alimentsRecents(supabase),
    derniersRepas(supabase, user.id, jour),
  ]);
  const dejaNote = journal.repas.find((r) => r.repas === repas);
  const retour = jour === auj ? "/nutrition" : `/nutrition?jour=${jour}`;

  return (
    <ModuleFrame
      module="nutrition"
      titre="Ajouter à un repas"
      sousTitre={jour === auj ? jourRelatif(jour, auj) : dateLongue(jour)}
      gauche={
        <Link href={retour} className="kv-iconbtn" aria-label="Fermer">
          <Icon name="close" size={24} />
        </Link>
      }
      action={<span className="w-10" aria-hidden />}
      pied={
        <Link href={retour} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block">
          <span className="kv-btn-label">
            {dejaNote?.kcal ? `Terminé · ${dejaNote.kcal.toLocaleString("fr-FR")} kcal à ${LIBELLES_REPAS[repas].toLowerCase()}` : "Terminé"}
          </span>
        </Link>
      }
    >
      <div className="flex flex-col gap-[var(--stack-lg)]">
        <ChoixRepas repas={repas} liens={REPAS.map((r) => ({ repas: r, href: lienAjout(r, jour, auj), label: LIBELLES_REPAS[r] }))} />

        <AjouterRepas
          key={repas}
          jour={jour}
          repas={repas}
          libelle={LIBELLES_REPAS[repas]}
          dejaKcal={dejaNote?.kcal ?? 0}
          dejaLignes={dejaNote?.lignes.length ?? 0}
          recettes={recettes}
          mesRepas={mesRepas}
          alimentsFavoris={alimentsFavoris}
          recents={recents}
          precedent={dejaNote?.lignes.length ? undefined : precedents[repas]}
        />
      </div>
    </ModuleFrame>
  );
}
