/**
 * Implémentation des outils (règles métier v0). Un seul endroit : le serveur MCP (apps/agent) et l'app web
 * (server actions) appellent `executer` avec un client Supabase — service role côté agent, session utilisateur côté web.
 */
import type { KvaliaClient } from "./supabase";
import { FUSEAU, aujourdhuiIso } from "./dates";
import type { VueJour } from "./schemas";
import type { ToolInput, ToolName, ToolOutput } from "./tools";
import {
  ParametresSport,
  appliquerProfil,
  ciblesDepuisProfil,
  cocherExercice,
  enregistrerParametresSport,
  equivalents,
  historiqueCharge,
  noterCharge,
  parametresSport,
  remplacerExercice,
  seancesDuJour,
  seancePrincipale,
  terminerSeance,
  demarrerSeance,
  deplacerSeance,
  recalerSeancesManquees,
  chronoSeance,
  validerSerie,
  chargerModeles,
  chercherExercices,
  creerProgramme,
  arreterProgramme,
  programmeActifDetail,
  enregistrerSeanceFavorite,
  ajouterActivite,
  annulerSeanceLibre,
  creerModeleSeance,
  modifierModeleSeance,
  modifierProgramme,
  planifierModeleSeance,
  supprimerModeleSeance,
  reinitialiserSport,
} from "./sport";
import { type AnalyseurPhoto, estimerRepasPhoto } from "./photo";
import {
  ajouterAuJournal,
  enregistrerParametresNutrition,
  journalDuJour,
  listerRecettes,
  parametresNutrition,
  supprimerDuJournal,
  repeterRepas,
  creerRecette,
  modifierRecette,
  supprimerRecette,
  listerRepasEnregistres,
  creerRepasEnregistre,
  modifierRepasEnregistre,
  supprimerRepasEnregistre,
  noterRepasEnregistre,
  marquerFavori,
  listerFavoris,
} from "./nutrition";
import { chercherAliments, creerAliment } from "./aliments";
import { creerDefi, listerDefis, modifierDefi, noterDefi, supprimerDefi } from "./defis";
import { creerComplement, listerComplements, modifierComplement, noterComplement, supprimerComplement } from "./complements";
import { pilotageSasu, synchroniserTiime } from "./entreprise";
import type { AuthTiime, ClientTiime, DefiConnexion } from "./tiime";

/**
 * `tiime` n'existe que côté agent (secrets Tiime, ADR 0010) ; l'app web lit les tables synchronisées.
 */
export type ContexteOutil = {
  db: KvaliaClient;
  userId: string;
  tiime?: { auth: AuthTiime; client: ClientTiime };
  /** `fetch` de remplacement pour les appels sortants (Open Food Facts) — tests sans réseau. */
  /** Modèle de vision pour `estimer_repas_photo` (clé côté serveur) ; absent → l'outil dit quoi configurer. */
  vision?: AnalyseurPhoto;
  fetch?: Parameters<typeof chercherAliments>[2] extends infer O ? (O extends { fetch?: infer F } ? F : never) : never;
};
type Ctx = ContexteOutil;

function tiimeOuErreur(ctx: Ctx): NonNullable<Ctx["tiime"]> {
  if (!ctx.tiime) throw new Error("Tiime n'est joignable que par l'agent (secrets côté agent) : passer par l'agent KVALIA OS");
  return ctx.tiime;
}

function reponseConnexion(defi: DefiConnexion | null) {
  return defi
    ? {
        statut: "code_requis" as const,
        methode: defi.methode || null,
        attend_code: defi.attend_code,
        message: defi.message || (defi.attend_code ? "Tiime attend un code de vérification" : "Valider la notification dans l'app Tiime"),
      }
    : { statut: "connecte" as const, methode: null, attend_code: false, message: "Connecté à Tiime" };
}

async function listeActiveId(ctx: Ctx): Promise<string> {
  const { data } = await ctx.db
    .from("listes")
    .select("id")
    .eq("user_id", ctx.userId)
    .eq("etat", "active")
    .order("creee_le", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) return data.id;
  const { data: creee, error } = await ctx.db.from("listes").insert({ user_id: ctx.userId }).select("id").single();
  if (error) throw error;
  return creee.id;
}

async function produitId(ctx: Ctx, nom: string, unite?: string): Promise<string> {
  const nomNorm = nom.trim().toLowerCase();
  const { data } = await ctx.db.from("produits").select("id").eq("user_id", ctx.userId).ilike("nom", nomNorm).maybeSingle();
  if (data) return data.id;
  const { data: cree, error } = await ctx.db
    .from("produits")
    .insert({ user_id: ctx.userId, nom: nomNorm, unite: unite ?? "pièce" })
    .select("id")
    .single();
  if (error) throw error;
  return cree.id;
}

export { FUSEAU, aujourdhuiIso } from "./dates";

/** Date relative FR → ISO (v0 : demain, après-demain, jours de la semaine, jj/mm, ISO). */
export function resoudreDate(texte: string | undefined, base = new Date()): string | null {
  if (!texte) return null;
  const t = texte.trim().toLowerCase();
  const d = new Date(base);
  d.setHours(12, 0, 0, 0);
  const iso = (x: Date) => x.toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  if (t === "aujourd'hui" || t === "aujourd’hui") return iso(d);
  if (t === "demain") {
    d.setDate(d.getDate() + 1);
    return iso(d);
  }
  if (t === "après-demain" || t === "apres-demain") {
    d.setDate(d.getDate() + 2);
    return iso(d);
  }
  const jours = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const j = jours.indexOf(t);
  if (j >= 0) {
    const delta = (j - d.getDay() + 7) % 7 || 7;
    d.setDate(d.getDate() + delta);
    return iso(d);
  }
  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) {
    const annee = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : d.getFullYear();
    const x = new Date(annee, Number(m[2]) - 1, Number(m[1]), 12);
    if (!m[3] && x < d) x.setFullYear(annee + 1);
    return iso(x);
  }
  return null;
}

export async function executer<T extends ToolName>(nom: T, entree: ToolInput<T>, ctx: Ctx): Promise<ToolOutput<T>> {
  switch (nom) {
    case "ajouter_produit": {
      const e = entree as ToolInput<"ajouter_produit">;
      const liste_id = await listeActiveId(ctx);
      const lignes = [];
      for (const a of e.articles) {
        const pid = await produitId(ctx, a.nom, a.unite);
        const { data: existante } = await ctx.db.from("lignes").select("*").eq("liste_id", liste_id).eq("produit_id", pid).maybeSingle();
        if (existante) {
          const { data, error } = await ctx.db
            .from("lignes")
            .update({ quantite: Number(existante.quantite) + a.quantite, coche: false })
            .eq("id", existante.id)
            .select()
            .single();
          if (error) throw error;
          lignes.push(data);
        } else {
          const { data, error } = await ctx.db
            .from("lignes")
            .insert({
              user_id: ctx.userId,
              liste_id,
              produit_id: pid,
              quantite: a.quantite,
              unite: a.unite ?? null,
              origine: e.origine,
            })
            .select()
            .single();
          if (error) throw error;
          lignes.push(data);
        }
      }
      return { liste_id, lignes } as ToolOutput<T>;
    }

    case "liste_actuelle": {
      const { data: liste, error: errListe } = await ctx.db
        .from("listes")
        .select("id")
        .eq("user_id", ctx.userId)
        .eq("etat", "active")
        .order("creee_le", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (errListe) throw errListe;
      if (!liste) return { liste_id: null, rayons: [] } as ToolOutput<T>;
      const { data: lignes, error } = await ctx.db.from("lignes").select("*, produits(nom, rayon)").eq("liste_id", liste.id);
      if (error) throw error;
      const parRayon = new Map<string | null, unknown[]>();
      for (const l of lignes ?? []) {
        const p = l.produits as unknown as { nom: string; rayon: string | null };
        const { produits: _p, ...reste } = l;
        const arr = parRayon.get(p.rayon) ?? [];
        arr.push({ ...reste, produit: p.nom });
        parRayon.set(p.rayon, arr);
      }
      return { liste_id: liste.id, rayons: [...parRayon].map(([rayon, lignes]) => ({ rayon, lignes })) } as ToolOutput<T>;
    }

    case "ajouter_tache": {
      const e = entree as ToolInput<"ajouter_tache">;
      const { data, error } = await ctx.db
        .from("taches")
        .insert({
          user_id: ctx.userId,
          titre: e.titre,
          due: resoudreDate(e.due),
          priorite: e.priorite,
        })
        .select("id, titre, due, priorite, fait")
        .single();
      if (error) throw error;
      return data as ToolOutput<T>;
    }

    case "agenda_du_jour": {
      const e = entree as ToolInput<"agenda_du_jour">;
      const jour = e.jour ?? aujourdhuiIso();
      const { data, error } = await ctx.db
        .from("evenements_cache")
        .select("id, titre, debut, fin, lieu")
        .eq("user_id", ctx.userId)
        .gte("debut", `${jour}T00:00:00Z`)
        .lt("debut", `${jour}T23:59:59Z`)
        .order("debut");
      if (error) throw error;
      return { jour, evenements: data ?? [] } as ToolOutput<T>;
    }

    case "brief": {
      const e = entree as ToolInput<"brief">;
      // vue_jour(p_jour, p_user_id) : filtre sur coalesce(auth.uid(), p_user_id).
      // Avec le service role (auth.uid() nul) on nomme l'utilisateur ; avec un JWT utilisateur, auth.uid() prime
      // et la RLS des tables empêche de lire la journée de quelqu'un d'autre.
      const { data, error } = await ctx.db.rpc("vue_jour", { p_jour: e.jour ?? aujourdhuiIso(), p_user_id: ctx.userId });
      if (error) throw error;
      return data as VueJour as ToolOutput<T>;
    }

    // ---------- Sport ----------
    case "parametres_sport": {
      return (await parametresSport(ctx.db, ctx.userId)) as ToolOutput<T>;
    }

    case "regler_sport": {
      const e = entree as ToolInput<"regler_sport">;
      const actuels = await parametresSport(ctx.db, ctx.userId);
      const profil = e.profil ? { ...(actuels.profil ?? {}), ...e.profil } : actuels.profil;
      const onboarding = e.onboarding ? { ...(actuels.onboarding ?? {}), ...e.onboarding } : actuels.onboarding;
      // La semaine type appartient au programme (creer_programme, modifier_programme) : elle ne se règle pas ici.
      let fusion = ParametresSport.parse({
        ...actuels,
        ...e,
        rythme: { ...actuels.rythme, ...(e.rythme ?? {}) },
        profil,
        onboarding,
        seances_perso: actuels.seances_perso,
      });
      // Des réponses d'onboarding arrivent : elles règlent le sport, et la nutrition si l'utilisateur l'a choisi.
      if (e.profil) {
        fusion = appliquerProfil(fusion, fusion.profil);
        const cibles = ciblesDepuisProfil(fusion.profil);
        if (cibles && (fusion.profil?.nutrition === "ia" || fusion.profil?.nutrition === "saisie")) {
          const n = await parametresNutrition(ctx.db, ctx.userId);
          await enregistrerParametresNutrition(ctx.db, ctx.userId, { ...n, cible_kcal: cibles.kcal_repos, proteines_g: cibles.proteines_g });
        }
      }
      await enregistrerParametresSport(ctx.db, ctx.userId, fusion);
      return fusion as ToolOutput<T>;
    }

    case "chercher_exercice": {
      return (await chercherExercices(ctx.db, entree as ToolInput<"chercher_exercice">)) as ToolOutput<T>;
    }

    case "seance_du_jour": {
      const e = entree as ToolInput<"seance_du_jour">;
      const jour = e.jour ?? aujourdhuiIso();
      const brutes = await seancesDuJour(ctx.db, ctx.userId, jour);
      const seances = brutes.map((s) => {
        const exercices = s.exercices_seance.map((x) => ({
          id: x.id,
          ordre: x.ordre,
          exercice: x.exercices_ref?.nom ?? "?",
          exercice_id: x.exercice_id,
          partie_corps: x.exercices_ref?.partie_corps ?? null,
          series: x.series,
          reps: x.reps,
          repos_s: x.repos_s,
          duree_s: x.duree_s,
          kcal: x.kcal === null ? null : Number(x.kcal),
          fait: x.fait,
        }));
        return {
          id: s.id,
          jour: s.jour,
          type: s.type,
          titre: s.titre,
          etat: s.etat,
          focus: s.focus,
          bloc: s.bloc,
          semaine: s.semaine,
          duree_min: s.duree_min,
          kcal: s.kcal === null ? null : Number(s.kcal),
          kcal_prevues: exercices.reduce((a, x) => a + (x.kcal ?? 0), 0),
          notes: s.notes,
          exercices,
        };
      });
      return { jour, seance: seancePrincipale(seances), seances } as ToolOutput<T>;
    }

    case "cocher_exercice": {
      const e = entree as ToolInput<"cocher_exercice">;
      return (await cocherExercice(ctx.db, ctx.userId, e.exercice_seance_id, e.fait)) as ToolOutput<T>;
    }

    case "terminer_seance": {
      const e = entree as ToolInput<"terminer_seance">;
      return (await terminerSeance(ctx.db, ctx.userId, e.seance_id, e.ressenti, e.notes, e.rates)) as ToolOutput<T>;
    }

    case "deplacer_seance": {
      return (await deplacerSeance(ctx.db, ctx.userId, entree as ToolInput<"deplacer_seance">)) as ToolOutput<T>;
    }

    case "recaler_programme": {
      return (await recalerSeancesManquees(ctx.db, ctx.userId)) as ToolOutput<T>;
    }

    case "demarrer_seance": {
      const e = entree as ToolInput<"demarrer_seance">;
      return (await demarrerSeance(ctx.db, ctx.userId, e.seance_id)) as ToolOutput<T>;
    }

    case "chrono_seance": {
      const e = entree as ToolInput<"chrono_seance">;
      return (await chronoSeance(ctx.db, ctx.userId, e.seance_id, e.action)) as ToolOutput<T>;
    }

    case "valider_serie": {
      const e = entree as ToolInput<"valider_serie">;
      return (await validerSerie(ctx.db, ctx.userId, e.exercice_seance_id, { reps: e.reps, charge_kg: e.charge_kg })) as ToolOutput<T>;
    }

    case "noter_charge": {
      const e = entree as ToolInput<"noter_charge">;
      return (await noterCharge(ctx.db, ctx.userId, e.exercice_seance_id, {
        charge_kg: e.charge_kg,
        reps_faites: e.reps_faites,
        note: e.note,
      })) as ToolOutput<T>;
    }

    case "historique_exercice": {
      const e = entree as ToolInput<"historique_exercice">;
      return (await historiqueCharge(ctx.db, ctx.userId, e.exercice_id, e.limite)) as ToolOutput<T>;
    }

    case "equivalents_exercice": {
      const e = entree as ToolInput<"equivalents_exercice">;
      const { data: ligne, error } = await ctx.db
        .from("exercices_seance")
        .select("exercice_id, seance_id")
        .eq("id", e.exercice_seance_id)
        .eq("user_id", ctx.userId)
        .single();
      if (error) throw error;
      const { data: autres } = await ctx.db.from("exercices_seance").select("exercice_id").eq("seance_id", ligne.seance_id);
      const params = await parametresSport(ctx.db, ctx.userId);
      const liste = await equivalents(
        ctx.db,
        ligne.exercice_id,
        params.materiel,
        (autres ?? []).map((a) => a.exercice_id),
        e.limite,
      );
      return liste.map((x) => ({
        id: x.id,
        nom: x.nom,
        nom_fr: x.nom_fr,
        partie_corps: x.partie_corps,
        equipement: x.equipement,
        compose: x.compose,
        raison: x.raison,
        score: x.score,
        image_url: x.image_url,
        video_url: x.video_url,
        gif_url: x.gif_url,
      })) as ToolOutput<T>;
    }

    case "remplacer_exercice": {
      const e = entree as ToolInput<"remplacer_exercice">;
      return (await remplacerExercice(ctx.db, ctx.userId, e.exercice_seance_id, e.nouvel_exercice_id, e.portee)) as ToolOutput<T>;
    }

    // ---------- Mes séances et modifier le programme ----------
    case "lister_seances_perso": {
      const [modeles, params] = await Promise.all([chargerModeles(ctx.db, ctx.userId), parametresSport(ctx.db, ctx.userId)]);
      return Object.values(modeles).map((m) => ({
        id: m.id,
        nom: m.nom,
        type: m.type,
        notes: m.notes,
        jours_semaine: params.seances_perso.filter((x) => x.modele_id === m.id).map((x) => x.jour),
        exercices: m.exercices.map(({ ordre: _o, ...x }) => x),
        circuit: m.circuit,
      })) as ToolOutput<T>;
    }

    case "creer_seance_perso": {
      return (await creerModeleSeance(ctx.db, ctx.userId, entree as ToolInput<"creer_seance_perso">)) as ToolOutput<T>;
    }

    case "modifier_seance_perso": {
      const { id, ...reste } = entree as ToolInput<"modifier_seance_perso">;
      return (await modifierModeleSeance(ctx.db, ctx.userId, id, reste)) as ToolOutput<T>;
    }

    case "supprimer_seance_perso": {
      return (await supprimerModeleSeance(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_seance_perso">).id)) as ToolOutput<T>;
    }

    case "enregistrer_seance_favorite": {
      const e = entree as ToolInput<"enregistrer_seance_favorite">;
      return (await enregistrerSeanceFavorite(ctx.db, ctx.userId, e.seance_id, e.nom)) as ToolOutput<T>;
    }

    case "ajouter_activite": {
      return (await ajouterActivite(ctx.db, ctx.userId, entree as ToolInput<"ajouter_activite">)) as ToolOutput<T>;
    }

    case "annuler_seance": {
      const e = entree as ToolInput<"annuler_seance">;
      return (await annulerSeanceLibre(ctx.db, ctx.userId, e.seance_id)) as ToolOutput<T>;
    }

    case "planifier_seance_perso": {
      return (await planifierModeleSeance(ctx.db, ctx.userId, entree as ToolInput<"planifier_seance_perso">)) as ToolOutput<T>;
    }

    case "reinitialiser_sport": {
      return (await reinitialiserSport(ctx.db, ctx.userId)) as ToolOutput<T>;
    }

    case "creer_programme": {
      return (await creerProgramme(ctx.db, ctx.userId, entree as ToolInput<"creer_programme">)) as ToolOutput<T>;
    }

    case "programme_actif": {
      return { programme: await programmeActifDetail(ctx.db, ctx.userId) } as ToolOutput<T>;
    }

    case "arreter_programme": {
      return (await arreterProgramme(ctx.db, ctx.userId)) as ToolOutput<T>;
    }

    case "modifier_programme": {
      return (await modifierProgramme(ctx.db, ctx.userId, entree as ToolInput<"modifier_programme">)) as ToolOutput<T>;
    }

    // ---------- Défis du programme ----------
    case "lister_defis": {
      const { jour } = entree as ToolInput<"lister_defis">;
      const defis = await listerDefis(ctx.db, ctx.userId, jour ?? aujourdhuiIso());
      return defis.map(({ icone: _i, increment: _p, ...d }) => d) as ToolOutput<T>;
    }

    case "creer_defi": {
      return (await creerDefi(ctx.db, ctx.userId, entree as ToolInput<"creer_defi">)) as ToolOutput<T>;
    }

    case "modifier_defi": {
      return (await modifierDefi(ctx.db, ctx.userId, entree as ToolInput<"modifier_defi">)) as ToolOutput<T>;
    }

    case "noter_defi": {
      return (await noterDefi(ctx.db, ctx.userId, entree as ToolInput<"noter_defi">)) as ToolOutput<T>;
    }

    case "supprimer_defi": {
      return (await supprimerDefi(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_defi">).id)) as ToolOutput<T>;
    }

    // ---------- Nutrition ----------
    case "chercher_aliment": {
      const e = entree as ToolInput<"chercher_aliment">;
      return (await chercherAliments(ctx.db, e.requete, { distant: e.distant, fetch: ctx.fetch, userId: ctx.userId })) as ToolOutput<T>;
    }

    case "creer_aliment": {
      return (await creerAliment(ctx.db, ctx.userId, entree as ToolInput<"creer_aliment">)) as ToolOutput<T>;
    }

    case "journal_du_jour": {
      const j = await journalDuJour(ctx.db, ctx.userId, (entree as ToolInput<"journal_du_jour">).jour ?? aujourdhuiIso());
      const { seances: _seances, fibres: _fibres, ...reste } = j;
      return { ...reste, repas: j.repas.map((r) => ({ ...r, lignes: r.lignes.map(({ repas: _r, recette_id: _id, ...l }) => l) })) } as ToolOutput<T>;
    }

    case "ajouter_au_journal": {
      return (await ajouterAuJournal(ctx.db, ctx.userId, entree as ToolInput<"ajouter_au_journal">)) as ToolOutput<T>;
    }

    case "supprimer_du_journal": {
      return (await supprimerDuJournal(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_du_journal">).id)) as ToolOutput<T>;
    }

    case "estimer_repas_photo": {
      return (await estimerRepasPhoto(ctx.vision, entree as ToolInput<"estimer_repas_photo">)) as ToolOutput<T>;
    }

    case "repeter_repas": {
      return (await repeterRepas(ctx.db, ctx.userId, entree as ToolInput<"repeter_repas">)) as ToolOutput<T>;
    }

    case "lister_recettes": {
      return (await listerRecettes(ctx.db, ctx.userId, entree as ToolInput<"lister_recettes">)) as ToolOutput<T>;
    }

    case "creer_recette": {
      return (await creerRecette(ctx.db, ctx.userId, entree as ToolInput<"creer_recette">)) as ToolOutput<T>;
    }

    case "modifier_recette": {
      return (await modifierRecette(ctx.db, ctx.userId, entree as ToolInput<"modifier_recette">)) as ToolOutput<T>;
    }

    case "supprimer_recette": {
      return (await supprimerRecette(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_recette">).id)) as ToolOutput<T>;
    }

    case "lister_repas": {
      return (await listerRepasEnregistres(ctx.db, ctx.userId, entree as ToolInput<"lister_repas">)) as ToolOutput<T>;
    }

    case "creer_repas": {
      return (await creerRepasEnregistre(ctx.db, ctx.userId, entree as ToolInput<"creer_repas">)) as ToolOutput<T>;
    }

    case "modifier_repas": {
      return (await modifierRepasEnregistre(ctx.db, ctx.userId, entree as ToolInput<"modifier_repas">)) as ToolOutput<T>;
    }

    case "supprimer_repas": {
      return (await supprimerRepasEnregistre(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_repas">).id)) as ToolOutput<T>;
    }

    case "noter_repas": {
      return (await noterRepasEnregistre(ctx.db, ctx.userId, entree as ToolInput<"noter_repas">)) as ToolOutput<T>;
    }

    case "marquer_favori": {
      return (await marquerFavori(ctx.db, ctx.userId, entree as ToolInput<"marquer_favori">)) as ToolOutput<T>;
    }

    case "lister_favoris": {
      return (await listerFavoris(ctx.db, ctx.userId)) as ToolOutput<T>;
    }

    // ---------- Pilulier ----------
    case "lister_complements": {
      return (await listerComplements(ctx.db, ctx.userId, (entree as ToolInput<"lister_complements">).jour ?? aujourdhuiIso())) as ToolOutput<T>;
    }

    case "creer_complement": {
      return (await creerComplement(ctx.db, ctx.userId, entree as ToolInput<"creer_complement">)) as ToolOutput<T>;
    }

    case "modifier_complement": {
      return (await modifierComplement(ctx.db, ctx.userId, entree as ToolInput<"modifier_complement">)) as ToolOutput<T>;
    }

    case "noter_complement": {
      return (await noterComplement(ctx.db, ctx.userId, entree as ToolInput<"noter_complement">)) as ToolOutput<T>;
    }

    case "supprimer_complement": {
      return (await supprimerComplement(ctx.db, ctx.userId, (entree as ToolInput<"supprimer_complement">).id)) as ToolOutput<T>;
    }

    // ---------- Entreprise (Tiime, lecture seule) ----------
    case "connecter_tiime": {
      const e = entree as ToolInput<"connecter_tiime">;
      return reponseConnexion(await tiimeOuErreur(ctx).auth.demarrerConnexion(e.methode)) as ToolOutput<T>;
    }

    case "valider_code_tiime": {
      const e = entree as ToolInput<"valider_code_tiime">;
      return reponseConnexion(await tiimeOuErreur(ctx).auth.validerCode(e.code)) as ToolOutput<T>;
    }

    case "synchroniser_tiime": {
      const e = entree as ToolInput<"synchroniser_tiime">;
      return (await synchroniserTiime(ctx.db, ctx.userId, tiimeOuErreur(ctx).client, { depuis: e.depuis })) as ToolOutput<T>;
    }

    case "pilotage_sasu": {
      const e = entree as ToolInput<"pilotage_sasu">;
      return (await pilotageSasu(ctx.db, ctx.userId, e.annee ?? Number(aujourdhuiIso().slice(0, 4)))) as ToolOutput<T>;
    }
  }
  throw new Error(`Outil inconnu : ${String(nom)}`);
}
