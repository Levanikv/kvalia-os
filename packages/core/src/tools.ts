/**
 * Contrat des outils MCP (v0 — phase 0 : 5 outils).
 * Chaque outil = nom + description + schéma d'entrée + schéma de sortie.
 * Le serveur MCP (apps/agent) et l'API (apps/web) consomment ce fichier ; personne ne redéfinit ces types ailleurs.
 */
import { z } from "zod";
import { Ligne, Priorite, Tache, VueJour } from "./schemas";
import { Circuit } from "./circuit";
import {
  EntreeActivite,
  DeplacementSeance,
  ModeleSeanceEntree,
  ModificationProgramme,
  ParametresSport,
  ProgrammeEntree,
  RechercheExercice,
  SeanceSemaine,
} from "./sport";
import { DefiEntree, MesureDefi, ModificationDefi, NotationDefi } from "./defis";
import { ComplementEntree, ModificationComplement, MomentPrise, NotationComplement } from "./complements";
import { AlimentEntree, AlimentSortie } from "./aliments";
import {
  EntreeFavori,
  EntreeJournal,
  EntreeNoterRepas,
  EntreeRepeterRepas,
  ModificationRecette,
  ModificationRepasEnregistre,
  RecetteEntree,
  Repas,
  RepasEnregistreEntree,
} from "./nutrition";
import { EntreePhotoRepas, SortiePhotoRepas } from "./photo";

const ExerciceSeanceSortie = z.object({
  id: z.string().uuid(),
  ordre: z.number().int(),
  exercice: z.string(),
  exercice_id: z.string(),
  partie_corps: z.string().nullable(),
  series: z.number().int(),
  reps: z.string(),
  repos_s: z.number().int(),
  duree_s: z.number().nullable(),
  kcal: z.number().nullable(),
  fait: z.boolean(),
});

const SeanceSortie = z.object({
  id: z.string().uuid(),
  jour: z.string().date(),
  type: z.string(),
  titre: z.string().nullable(),
  etat: z.string(),
  focus: z.string().nullable(),
  bloc: z.number().nullable(),
  semaine: z.number().nullable(),
  duree_min: z.number().nullable(),
  kcal: z.number().nullable(),
  kcal_prevues: z.number(),
  notes: z.string().nullable(),
  exercices: z.array(ExerciceSeanceSortie),
});

const SortieConnexionTiime = z.object({
  statut: z.enum(["connecte", "code_requis"]),
  methode: z.string().nullable(),
  attend_code: z.boolean().describe("Vrai : demander un code ; faux : faire valider la notification dans l'app Tiime"),
  message: z.string(),
});

const DefiSortie = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  mesure: MesureDefi,
  cible: z.number(),
  jours_semaine: z.array(z.number()),
  libelle_jours: z.string(),
  debut: z.string(),
  fin: z.string().nullable(),
});

const RecetteSortie = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  repas: z.array(z.string()),
  tags: z.array(z.string()),
  temps_min: z.number().nullable(),
  portions: z.number().describe("nombre de portions que donne la recette"),
  kcal: z.number().describe("par portion"),
  prot: z.number(),
  gluc: z.number(),
  lip: z.number(),
  fibres: z.number().nullable(),
  favori: z.boolean(),
  ingredients: z.array(z.object({ aliment_id: z.string().nullable(), nom: z.string(), g: z.number() })),
  etapes: z.array(z.string()),
  utilisations: z.number().describe("nombre de fois où elle a été notée au journal"),
});

const RepasEnregistreSortie = z.object({
  id: z.string().uuid(),
  nom: z.string(),
  repas: Repas.nullable().describe("repas habituel, s'il y en a un"),
  favori: z.boolean(),
  kcal: z.number(),
  prot: z.number(),
  gluc: z.number(),
  lip: z.number(),
  elements: z.array(
    z.object({
      libelle: z.string(),
      kcal: z.number(),
      prot: z.number(),
      gluc: z.number(),
      lip: z.number(),
      fibres: z.number().nullable(),
      aliment_id: z.string().nullable(),
      quantite_g: z.number().nullable(),
      recette_id: z.string().nullable(),
      portions: z.number(),
    }),
  ),
});

export const tools = {
  ajouter_produit: {
    description: "Ajoute un ou plusieurs articles à la liste de courses active. Crée le produit s'il n'existe pas. Fusionne les doublons (quantité cumulée).",
    input: z.object({
      articles: z
        .array(
          z.object({
            nom: z.string().min(1).describe("Nom du produit, ex. « skyr »"),
            quantite: z.number().positive().default(1),
            unite: z.string().optional(),
          }),
        )
        .min(1),
      origine: z.enum(["agent", "siri", "alexa", "telegram", "manuel"]).default("agent"),
    }),
    output: z.object({ liste_id: z.string().uuid(), lignes: z.array(Ligne) }),
  },

  liste_actuelle: {
    description: "Renvoie la liste de courses active, groupée par rayon, avec les manques signalés.",
    input: z.object({}),
    output: z.object({
      liste_id: z.string().uuid().nullable(),
      rayons: z.array(
        z.object({
          rayon: z.string().nullable(),
          lignes: z.array(Ligne.extend({ produit: z.string() })),
        }),
      ),
    }),
  },

  ajouter_tache: {
    description: "Crée une tâche. La date accepte « demain », « vendredi », « 12/11 » ou une date ISO.",
    input: z.object({
      titre: z.string().min(1),
      due: z.string().optional().describe("Date relative ou ISO ; vide = sans échéance"),
      priorite: Priorite.default("normale"),
    }),
    output: Tache,
  },

  agenda_du_jour: {
    description: "Les événements de l'agenda pour un jour (aujourd'hui par défaut). Stub en phase 0, réel en phase 1.",
    input: z.object({ jour: z.string().date().optional() }),
    output: z.object({
      jour: z.string().date(),
      evenements: VueJour.shape.evenements,
    }),
  },

  brief: {
    description:
      "Le condensé du jour : rendez-vous, séance, défis, compléments à prendre (pilulier), repas, tâches, habitudes, courses, dépenses de la semaine, alertes. Même données que la Home.",
    input: z.object({ jour: z.string().date().optional() }),
    output: VueJour,
  },

  // ---------- Sport ----------
  parametres_sport: {
    description:
      "Lit les réglages Sport : façon de s'entraîner `mode` (programme = ses séances posées sur la semaine ; mes_seances = on lance une de ses séances quand on peut), semaine type du programme (`seances_perso`), jours, durée, matériel, objectif, niveau, poids de secours, profil. Rien n'est généré par l'app : les séances et le programme sont ceux que l'utilisateur a créés.",
    input: z.object({}),
    output: ParametresSport,
  },

  regler_sport: {
    description:
      "Modifie un ou plusieurs réglages Sport (durée d'une séance, matériel, objectif, niveau, poids de secours, `mode` : « programme » ou « mes_seances »). Accepte aussi `profil` (réponses de l'onboarding : sexe, âge, taille, poids, objectifs, jours, durée, lieu, matériel, niveau, douleurs, choix nutrition, `morpho`…) — il est fusionné au profil existant ; si le choix nutrition est « ia » ou « saisie », la cible kcal et les protéines suivent. `onboarding` mémorise l'étape où reprendre. Ne touche ni aux séances ni au programme : pour ça, creer_seance_perso, creer_programme, modifier_programme.",
    input: ParametresSport.omit({ seances_perso: true }).partial(),
    output: ParametresSport,
  },

  chercher_exercice: {
    description:
      "Cherche dans la bibliothèque d'exercices (1 300 exercices animés) par nom — en anglais comme en salle (« bench press », « lat pulldown ») ou en français —, partie du corps et matériel. Les classiques sortent d'abord. À appeler pour obtenir les `exercice_id` avant creer_seance_perso ou modifier_seance_perso.",
    input: RechercheExercice,
    output: z.array(
      z.object({
        id: z.string(),
        nom: z.string(),
        nom_fr: z.string().nullable(),
        partie_corps: z.string().nullable(),
        muscles: z.array(z.string()),
        equipement: z.string().nullable(),
        compose: z.boolean(),
        classique: z.boolean().describe("Exercice de référence, simple à installer"),
        gif_url: z.string().nullable(),
      }),
    ),
  },

  seance_du_jour: {
    description:
      "Les séances prévues pour un jour (aujourd'hui par défaut) avec leurs exercices, prescriptions, kcal prévues et cochées. Un jour peut avoir deux séances (ex. muscu + boxe) : `seances` les liste toutes (salle d'abord) ; `seance` est la principale (la première pas encore faite).",
    input: z.object({ jour: z.string().date().optional() }),
    output: z.object({ jour: z.string().date(), seance: SeanceSortie.nullable(), seances: z.array(SeanceSortie) }),
  },

  cocher_exercice: {
    description: "Coche (ou décoche) un exercice d'une séance. Le premier coché démarre la séance ; les kcal de la séance sont recalculées.",
    input: z.object({ exercice_seance_id: z.string().uuid(), fait: z.boolean().default(true) }),
    output: z.object({ seance_id: z.string().uuid(), kcal: z.number() }),
  },

  deplacer_seance: {
    description:
      "Déplace une séance pas encore commencée à un autre jour : empêchement (« je ne peux pas aujourd'hui, reporte à demain ») ou envie de s'entraîner un jour sans séance (déplacer la prochaine séance à aujourd'hui). Pour s'entraîner un jour en plus sans casser l'ordre (Push puis Pull puis Legs…), passer `suite` = « avancer » : toutes les séances suivantes remontent d'un créneau. Jamais deux séances de salle le même jour : si le jour visé est pris, `si_occupe` = « decaler » (défaut) pousse la séance en place et les suivantes d'un créneau — le programme suit, sa fin recule au besoin — ou « echanger » intervertit les deux. Rend la liste des séances déplacées : la résumer à l'utilisateur.",
    input: DeplacementSeance,
    output: z.object({
      seance_id: z.string().uuid(),
      jour: z.string(),
      deplacees: z.array(z.object({ id: z.string().uuid(), titre: z.string().nullable(), de: z.string(), vers: z.string() })),
      fin: z.string().nullable(),
    }),
  },

  recaler_programme: {
    description:
      "Remet le programme d'aplomb après des séances manquées (prévues un jour passé, jamais commencées) : la plus ancienne prend le prochain créneau, les suivantes suivent dans l'ordre, le programme s'allonge d'autant. Rien n'est supprimé du programme. Sans séance manquée, ne fait rien. L'app le fait toute seule à l'ouverture de Sport ; à appeler quand l'utilisateur dit qu'il a raté des séances.",
    input: z.object({}),
    output: z.object({
      recalees: z.number(),
      deplacees: z.array(z.object({ id: z.string().uuid(), titre: z.string().nullable(), de: z.string(), vers: z.string() })),
      fin: z.string().nullable(),
    }),
  },

  demarrer_seance: {
    description:
      "Démarre une séance (« je commence ma séance ») : lance le chrono sans rien cocher. Sans effet si elle tourne déjà ou est faite. Ensuite : valider_serie au fil des séries, terminer_seance à la fin.",
    input: z.object({ seance_id: z.string().uuid() }),
    output: z.object({ seance_id: z.string().uuid(), etat: z.string(), debut_le: z.string().nullable() }),
  },

  chrono_seance: {
    description: "Met en pause ou relance le chrono d'une séance en cours (le temps de pause n'est pas compté dans la durée ni les kcal).",
    input: z.object({ seance_id: z.string().uuid(), action: z.enum(["pause", "reprendre"]) }),
    output: z.object({ seance_id: z.string().uuid(), en_pause: z.boolean(), chrono_s: z.number() }),
  },

  valider_serie: {
    description:
      "Valide la série suivante d'un exercice de la séance (reps et charge réellement faites ; sinon la prescription). La première série démarre la séance ; la dernière coche l'exercice et recalcule les kcal.",
    input: z.object({
      exercice_seance_id: z.string().uuid(),
      reps: z.number().int().min(0).max(200).nullable().optional(),
      charge_kg: z.number().min(0).max(500).nullable().optional(),
    }),
    output: z.object({
      seance_id: z.string().uuid(),
      series_faites: z.number(),
      series: z.number(),
      exercice_fait: z.boolean(),
      kcal: z.number().nullable(),
    }),
  },

  terminer_seance: {
    description:
      "Termine une séance : les exercices restants sont comptés comme faits, sauf ceux passés dans `rates` (exercices_seance ids), qui sont reprogrammés en fin de la prochaine séance prévue du programme. Durée réelle = chrono, pauses déduites ; kcal figées (MET × poids actuel × durée). Ressenti 1–5 optionnel. Demande d'abord s'il y a des exercices ratés quand tout n'est pas coché.",
    input: z.object({
      seance_id: z.string().uuid(),
      ressenti: z.number().int().min(1).max(5).optional(),
      notes: z.string().optional(),
      rates: z.array(z.string().uuid()).default([]),
    }),
    output: z.object({
      seance_id: z.string().uuid(),
      kcal: z.number(),
      duree_min: z.number(),
      poids_utilise: z.number(),
      rates: z.array(
        z.object({
          exercice_seance_id: z.string().uuid(),
          exercice_id: z.string(),
          reprogramme: z.object({ seance_id: z.string().uuid(), jour: z.string(), titre: z.string().nullable() }).nullable(),
        }),
      ),
    }),
  },

  noter_charge: {
    description:
      "Note la charge soulevée (kg) et/ou les reps réalisées sur un exercice d'une séance. Sert aux graphes de progression et au pré-remplissage des séances suivantes.",
    input: z.object({
      exercice_seance_id: z.string().uuid(),
      charge_kg: z.number().min(0).max(500).nullable().optional(),
      reps_faites: z.number().int().min(0).max(200).nullable().optional(),
      note: z.string().max(200).nullable().optional(),
    }),
    output: z.object({
      id: z.string().uuid(),
      exercice_id: z.string(),
      seance_id: z.string().uuid(),
      charge_kg: z.number().nullable(),
      realise: z.object({ reps_faites: z.number().optional(), note: z.string().optional() }),
    }),
  },

  historique_exercice: {
    description: "Les charges notées sur un exercice (référentiel), de la plus récente à la plus ancienne.",
    input: z.object({ exercice_id: z.string(), limite: z.number().int().min(1).max(50).default(12) }),
    output: z.array(
      z.object({
        id: z.string().uuid(),
        seance_id: z.string().uuid(),
        jour: z.string(),
        titre: z.string().nullable(),
        charge_kg: z.number(),
        series: z.number(),
        reps: z.string(),
        reps_faites: z.number().nullable(),
        fait: z.boolean(),
      }),
    ),
  },

  equivalents_exercice: {
    description:
      "Propose des exercices équivalents (même muscle cible, matériel disponible, même nature) pour remplacer un exercice d'une séance — machine prise, douleur, envie de varier. Les classiques (simples à installer) sortent en premier : proposer ceux-là d'abord.",
    input: z.object({ exercice_seance_id: z.string().uuid(), limite: z.number().int().min(1).max(20).default(8) }),
    output: z.array(
      z.object({
        id: z.string(),
        nom: z.string(),
        nom_fr: z.string().nullable(),
        partie_corps: z.string().nullable(),
        equipement: z.string().nullable(),
        compose: z.boolean(),
        raison: z.string(),
        score: z.number(),
        image_url: z.string().nullable(),
        video_url: z.string().nullable(),
        gif_url: z.string().nullable().describe("Animation de démonstration (© Gym visual)"),
      }),
    ),
  },

  remplacer_exercice: {
    description:
      "Remplace un exercice d'une séance par un autre (id du référentiel, voir equivalents_exercice). portee = « seance » (cette séance seulement) ou « programme » (toutes les séances à venir du programme qui contiennent cet exercice). Demander la portée à l'utilisateur si elle n'est pas dite.",
    input: z.object({ exercice_seance_id: z.string().uuid(), nouvel_exercice_id: z.string(), portee: z.enum(["seance", "programme"]).default("seance") }),
    output: z.object({ remplaces: z.number(), ancien: z.string(), nouveau: z.string(), nom: z.string(), portee: z.enum(["seance", "programme"]) }),
  },

  enregistrer_seance_favorite: {
    description:
      "Garde une séance dans « Mes séances » (favori) : ses exercices, séries, reps, repos et charges deviennent une séance perso réutilisable (à relancer avec planifier_seance_perso à une date). Pour n'importe quelle séance qu'on veut refaire. `nom` facultatif (sinon le titre de la séance). Si elle vient déjà d'une séance perso, rend celle-ci (`deja`).",
    input: z.object({ seance_id: z.string().uuid(), nom: z.string().trim().min(1).max(60).optional() }),
    output: z.object({ modele_id: z.string().uuid(), nom: z.string(), nb_exercices: z.number(), deja: z.boolean() }),
  },

  ajouter_activite: {
    description:
      "Note une activité faite en plus du programme, après coup : « j'ai fait 15 min de sac de frappe », « 30 min de course ». Crée une séance déjà faite, sans exercices, dont les calories (MET × poids × durée) comptent dans la journée ; la séance du jour n'est pas touchée. Activités connues : Sac de frappe, Shadow boxing, Sparring, Corde à sauter, Course à pied, Vélo, Marche, Natation, HIIT, Abdos / gainage, Mobilité / étirements — un nom libre est accepté (préciser `type`). `enregistrer` la garde dans « Mes séances ». Se retire avec annuler_seance.",
    input: EntreeActivite,
    output: z.object({
      seance_id: z.string().uuid(),
      jour: z.string(),
      nom: z.string(),
      type: z.string(),
      duree_min: z.number(),
      kcal: z.number(),
      modele_id: z.string().uuid().nullable(),
    }),
  },

  annuler_seance: {
    description:
      "Annule une séance hors programme pas encore commencée (séance perso posée une seule fois), ou retire une activité notée après coup (ajouter_activite) : elle disparaît du jour. Une séance du programme ne s'annule pas, elle se reporte (deplacer_seance) ; une séance commencée ou faite reste dans l'historique.",
    input: z.object({ seance_id: z.string().uuid() }),
    output: z.object({ seance_id: z.string().uuid(), supprime: z.boolean() }),
  },

  // ---------- Mes séances (séances perso) et mon programme ----------
  lister_seances_perso: {
    description:
      "Liste les séances de l'utilisateur (« Mes séances ») : nom, type, exercices (id du référentiel, séries, reps, repos, charge), et les jours de la semaine où elles sont posées dans le programme.",
    input: z.object({}),
    output: z.array(
      z.object({
        id: z.string().uuid(),
        nom: z.string(),
        type: z.string(),
        notes: z.string().nullable(),
        jours_semaine: z.array(z.number()),
        exercices: z.array(z.object({ exercice_id: z.string(), series: z.number(), reps: z.string(), repos_s: z.number(), charge_kg: z.number().nullable() })),
        circuit: Circuit.nullable().describe("Circuit au minuteur, ou null pour une séance classique"),
      }),
    ),
  },

  creer_seance_perso: {
    description:
      "Crée une séance réutilisable (« Mes séances ») telle que l'utilisateur la décrit : nom, type (full, upper, lower, push, pull, legs, hiit, cardio, maison, boxe) et exercices du référentiel dans l'ordre (séries, reps, repos en s, charge facultative) — les `exercice_id` viennent de chercher_exercice. Une séance de boxe, de cardio ou de HIIT peut ne pas avoir d'exercices (consigne dans `notes`, durée au chrono). Pour un **circuit** (HIIT, Tabata, enchaînement au minuteur), passer `circuit` au lieu d'`exercices` : `etapes` (nom, `mode` « duree » en secondes ou « reps », `valeur`), `tours`, `repos_exercice_s`, `repos_tour_s` — ex. corde à sauter 30 s puis 30 pompes, 4 tours, 15 s entre les étapes, 60 s entre les tours ; un Tabata = 8 tours de 20 s avec 10 s de repos. Ne rien inventer : demander ce qui manque. Elle n'est pas planifiée : pour la poser, creer_programme (semaine type) ou planifier_seance_perso.",
    input: ModeleSeanceEntree,
    output: z.object({ id: z.string().uuid(), nom: z.string(), nb_exercices: z.number(), duree_min: z.number() }),
  },

  modifier_seance_perso: {
    description:
      "Modifie une séance personnalisée (remplace nom, type et toute la liste d'exercices). Ses séances déjà planifiées à venir et non faites sont mises à jour ; l'historique ne bouge pas.",
    input: ModeleSeanceEntree.extend({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), nom: z.string(), nb_exercices: z.number(), seances_mises_a_jour: z.number() }),
  },

  supprimer_seance_perso: {
    description:
      "Supprime une séance personnalisée. Si elle était dans la semaine type du programme, elle en sort : ses séances à venir disparaissent, les autres jours ne bougent pas (un programme qui n'a plus aucune séance s'arrête). Confirmer avant.",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  planifier_seance_perso: {
    description:
      "Met une séance personnalisée au planning : soit chaque semaine un jour donné (jour_semaine 0 = dimanche … 6 = samedi) à partir d'a_partir_de (aujourd'hui par défaut) dans le programme actif — elle entre dans la semaine type, à la place de la séance du même genre ce jour-là ; soit une seule fois à une date, avec ou sans programme (remplace la séance du même genre, non faite, prévue ce jour ; un jour sans séance du programme, elle reste hors programme et peut s'annuler). Demander « chaque semaine ou une fois ? » si ce n'est pas dit.",
    input: z.object({
      modele_id: z.string().uuid(),
      jour_semaine: z.number().int().min(0).max(6).optional(),
      date: z.string().date().optional(),
      a_partir_de: z.string().date().optional(),
    }),
    output: z.object({
      mode: z.enum(["chaque_semaine", "une_fois"]),
      jour_semaine: z.number().optional(),
      nb_seances: z.number().optional(),
      depuis: z.string().optional(),
      seance_id: z.string().uuid().optional(),
      jour: z.string().optional(),
      remplace: z.number().optional(),
    }),
  },

  creer_programme: {
    description:
      "Crée le programme de l'utilisateur à partir de ses propres séances : une semaine type (`seances` : quelle séance perso quel jour, 0 = dimanche … 6 = samedi) répétée `semaines` fois à partir de `debut` (aujourd'hui par défaut ; le programme commence au premier jour de séance). Les séances doivent exister (lister_seances_perso, sinon creer_seance_perso d'abord). Remplace le programme actif à partir de ce jour : l'ancien s'arrête la veille, ses séances non faites à partir de là disparaissent, les séances faites restent. Passe la façon de s'entraîner en mode « programme ». Confirmer avant.",
    input: ProgrammeEntree,
    output: z.object({
      programme_id: z.string().uuid(),
      nom: z.string(),
      debut: z.string(),
      fin: z.string(),
      nb_seances: z.number(),
      nb_exercices: z.number(),
    }),
  },

  programme_actif: {
    description:
      "Le programme en cours : nom, début, fin, nombre de semaines, semaine type (séance perso par jour) et avancement (séances faites / prévues). `programme` est nul s'il n'y en a pas — proposer alors d'en créer un (creer_programme) ou de lancer une séance (planifier_seance_perso à une date).",
    input: z.object({}),
    output: z.object({
      programme: z
        .object({
          id: z.string().uuid(),
          nom: z.string(),
          debut: z.string(),
          fin: z.string().nullable(),
          semaines: z.number(),
          manuel: z.boolean().describe("false : programme généré par l'ancienne version, sans semaine type — creer_programme pour repartir de ses séances"),
          semaine_type: z.array(SeanceSemaine.extend({ nom: z.string(), type: z.string() })),
          seances: z.object({ total: z.number(), faites: z.number(), a_venir: z.number() }),
        })
        .nullable(),
    }),
  },

  modifier_programme: {
    description:
      "Modifie le programme actif sans en créer un nouveau : nom, nombre de semaines (la fin suit), semaine type (`seances`, en entier : elle remplace l'ancienne). Changer seulement le nom ne touche à aucune séance. Si la semaine type ou la durée changent, les séances non démarrées à partir d'a_partir_de (aujourd'hui par défaut, jamais avant) sont reposées — reports et remplacements d'exercices compris ; faites et en cours ne bougent pas. Sur un programme généré par l'ancienne version (programme_actif.manuel = false), donner `seances` remplace ses séances générées à venir : le dire avant. Confirmer avant.",
    input: ModificationProgramme,
    output: z.object({ programme_id: z.string().uuid(), nom: z.string(), depuis: z.string(), fin: z.string(), nb_seances: z.number() }),
  },

  arreter_programme: {
    description:
      "Arrête le programme actif : ses séances à venir pas commencées disparaissent, les séances faites restent dans l'historique, les séances perso ne sont pas touchées. Sans programme actif, ne fait rien (`programme_id` nul). Confirmer avant.",
    input: z.object({}),
    output: z.object({ programme_id: z.string().uuid().nullable(), seances_supprimees: z.number() }),
  },

  reinitialiser_sport: {
    description:
      "TEMPORAIRE (tests v0) : remet l'app Sport à zéro — supprime programmes, séances, séances perso, défis, réglages et onboarding Sport (pas les pesées ni la nutrition). Irréversible : ne l'appeler que si Levani le demande explicitement, après confirmation.",
    input: z.object({ confirmer: z.literal(true) }),
    output: z.object({ supprime: z.object({ seances: z.number(), programmes: z.number(), seances_perso: z.number(), defis: z.number() }) }),
  },

  // ---------- Défis du programme (pas, minutes, répétitions, case à cocher) ----------
  lister_defis: {
    description:
      "Liste les défis de l'utilisateur (ex. 10 000 pas par jour, 10 min de mobilité, 50 pompes, une case « pas de sucre ») et leur état pour un jour (aujourd'hui par défaut) : valeur notée, cible atteinte, série de jours tenus, bilan de la semaine. du_jour = le défi vaut ce jour-là.",
    input: z.object({ jour: z.string().date().optional().describe("YYYY-MM-DD (aujourd'hui par défaut)") }),
    output: z.array(
      DefiSortie.extend({
        actif: z.boolean(),
        du_jour: z.boolean(),
        termine: z.boolean(),
        a_venir: z.boolean(),
        unite: z.string(),
        valeur: z.number(),
        atteint: z.boolean(),
        serie: z.number(),
        semaine: z.object({ atteints: z.number(), total: z.number() }),
      }),
    ),
  },

  creer_defi: {
    description:
      "Ajoute un défi au programme : un nom, une mesure (pas, minutes, repetitions, ou case pour juste cocher), une cible par jour, les jours de la semaine (tous par défaut). Il commence aujourd'hui et s'arrête à la fin du programme actif, sauf dates données. Demander la cible si elle n'est pas claire.",
    input: DefiEntree,
    output: DefiSortie,
  },

  modifier_defi: {
    description:
      "Modifie un défi (nom, mesure, cible, jours, dates) ou le met en pause (actif=false) / le relance (actif=true). L'historique déjà noté ne bouge pas.",
    input: ModificationDefi,
    output: DefiSortie.extend({ actif: z.boolean() }),
  },

  noter_defi: {
    description:
      "Note la progression d'un défi pour un jour (aujourd'hui par défaut, jamais dans le futur) : « j'ai fait 8 500 pas » → valeur=8500 ; « +10 min de gainage » → ajouter=10 ; « défi pas de sucre tenu » → fait=true. Appeler lister_defis d'abord pour trouver l'id.",
    input: NotationDefi,
    output: z.object({ defi_id: z.string().uuid(), nom: z.string(), jour: z.string(), valeur: z.number(), cible: z.number(), atteint: z.boolean() }),
  },

  supprimer_defi: {
    description:
      "Supprime un défi et tout son historique. Irréversible : pour simplement l'arrêter en gardant l'historique, préférer modifier_defi avec actif=false. Confirmer avant.",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  // ---------- Nutrition : journal, et la base perso (aliments, recettes, repas enregistrés, favoris) ----------
  chercher_aliment: {
    description:
      "Cherche un aliment dans la base (3 000 aliments génériques de la table CIQUAL de l'ANSES + produits de marque d'Open Food Facts + aliments perso) par nom (« skyr », « riz basmati cuit ») ou par code-barres. Rend les valeurs pour 100 g et la portion usuelle ; les favoris de l'utilisateur sortent d'abord. À appeler avant ajouter_au_journal, creer_recette ou creer_repas pour obtenir l'aliment_id. Introuvable → creer_aliment.",
    input: z.object({
      requete: z.string().trim().min(2).max(80).describe("Nom de l'aliment ou code-barres (8 à 14 chiffres)"),
      distant: z.boolean().default(true).describe("Interroger aussi Open Food Facts (produits de marque)"),
    }),
    output: z.object({ aliments: z.array(AlimentSortie), open_food_facts: z.enum(["consulte", "ignore", "indisponible"]) }),
  },

  creer_aliment: {
    description:
      "Ajoute un aliment perso à la base, avec ses valeurs pour 100 g (kcal, protéines, glucides, lipides, fibres) lues sur l'étiquette ou données par l'utilisateur — ne pas les inventer. Portion usuelle facultative (« 1 pot » = 150 g). Il se retrouve ensuite par chercher_aliment.",
    input: AlimentEntree,
    output: AlimentSortie,
  },

  journal_du_jour: {
    description:
      "Le journal alimentaire d'un jour (aujourd'hui par défaut) : cible kcal (base + sport), mangé, reste, protéines / glucides / lipides et leurs cibles, puis les lignes par repas (petit-déjeuner, collation, déjeuner, encas, dîner).",
    input: z.object({ jour: z.string().date().optional() }),
    output: z.object({
      jour: z.string(),
      base: z.number(),
      brule: z.number(),
      cible: z.number(),
      consomme: z.number(),
      reste: z.number(),
      proteines: z.number(),
      proteines_cible: z.number(),
      glucides: z.number(),
      lipides: z.number(),
      macros_cible: z.object({ prot: z.number(), gluc: z.number(), lip: z.number() }),
      repas: z.array(
        z.object({
          repas: Repas,
          libelle: z.string(),
          kcal: z.number(),
          lignes: z.array(
            z.object({
              id: z.string().uuid(),
              libelle: z.string(),
              kcal: z.number(),
              prot: z.number(),
              gluc: z.number(),
              lip: z.number(),
              quantite_g: z.number().nullable(),
              portions: z.number(),
            }),
          ),
        }),
      ),
    }),
  },

  ajouter_au_journal: {
    description:
      "Note quelque chose de mangé : un aliment de la base (aliment_id de chercher_aliment + quantite_g), une recette (recette_id + portions) ou une saisie libre (libelle + kcal, et si possible prot / gluc / lip). Sans repas précisé, c'est le repas du moment. « J'ai mangé 150 g de skyr » → chercher_aliment puis cet outil. Pour un repas enregistré entier : noter_repas.",
    input: EntreeJournal,
    output: z.object({
      id: z.string().uuid(),
      jour: z.string(),
      repas: Repas,
      libelle: z.string(),
      kcal: z.number(),
      prot: z.number(),
      gluc: z.number(),
      lip: z.number(),
    }),
  },

  supprimer_du_journal: {
    description: "Retire une ligne du journal alimentaire (id donné par journal_du_jour).",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  estimer_repas_photo: {
    description:
      "Estime un repas à partir de sa photo : les aliments de l'assiette, leur poids, leurs calories et leurs macros, avec un niveau de confiance. Ne note rien : après ajustement, chaque élément se note avec ajouter_au_journal (libelle + kcal + prot / gluc / lip). `precision` sert à dire ce que la photo ne montre pas (« cuit à l'huile », « riz complet »).",
    input: EntreePhotoRepas,
    output: SortiePhotoRepas,
  },

  repeter_repas: {
    description:
      "Refait un repas à l'identique : recopie dans le journal du jour (aujourd'hui par défaut) ce qui avait été noté à ce repas la dernière fois, ou le jour `depuis`. « Même petit-déjeuner qu'hier » → cet outil.",
    input: EntreeRepeterRepas,
    output: z.object({ jour: z.string(), repas: Repas, depuis: z.string(), lignes: z.number(), kcal: z.number() }),
  },

  lister_recettes: {
    description:
      "Les recettes de l'utilisateur (celles qu'il a créées, lui ou l'agent) : macros par portion, ingrédients, étapes, repas où elles ont leur place, favori, nombre de fois notées. Favoris d'abord. Filtrable par repas ou favoris seulement.",
    input: z.object({ repas: Repas.optional(), favoris: z.boolean().optional().describe("true : seulement les favoris") }),
    output: z.array(RecetteSortie),
  },

  creer_recette: {
    description:
      "Ajoute une recette à la base de l'utilisateur. Avec des `ingredients` (aliment_id de chercher_aliment + grammes pour toute la recette) et le nombre de `portions`, les macros par portion sont calculées ; sans ingrédients, donner les macros par portion à la main (kcal au moins). Étapes et étiquettes facultatives. Elle se note ensuite avec ajouter_au_journal (recette_id + portions).",
    input: RecetteEntree,
    output: RecetteSortie,
  },

  modifier_recette: {
    description:
      "Modifie une recette (seuls les champs donnés changent). De nouveaux `ingredients` (la liste entière) ou un autre nombre de `portions` recalculent les macros. Les lignes déjà notées au journal ne bougent pas.",
    input: ModificationRecette,
    output: RecetteSortie,
  },

  supprimer_recette: {
    description: "Retire une recette de la base. Ce qui a déjà été noté au journal reste. Confirmer avant.",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  lister_repas: {
    description:
      "Les repas enregistrés de l'utilisateur (« Mes repas ») : un nom et plusieurs éléments (aliments, recettes, saisies libres) avec leurs macros, à noter d'un geste avec noter_repas. Favoris d'abord.",
    input: z.object({ favoris: z.boolean().optional().describe("true : seulement les favoris") }),
    output: z.array(RepasEnregistreSortie),
  },

  creer_repas: {
    description:
      "Enregistre un repas réutilisable (« mon petit-déj habituel ») : soit ses `elements` (aliment_id + quantite_g, recette_id + portions, ou libelle + kcal), soit `depuis` = ce qui a été noté au journal tel jour à tel repas. `repas` = le repas où il sera noté par défaut. Ne note rien au journal : pour ça, noter_repas.",
    input: RepasEnregistreEntree,
    output: RepasEnregistreSortie,
  },

  modifier_repas: {
    description: "Modifie un repas enregistré : nom, repas habituel, favori, ou `elements` (la liste entière, elle remplace l'ancienne).",
    input: ModificationRepasEnregistre,
    output: RepasEnregistreSortie,
  },

  supprimer_repas: {
    description: "Supprime un repas enregistré. Ce qui a déjà été noté au journal reste. Confirmer avant.",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  noter_repas: {
    description:
      "Note un repas enregistré au journal : tous ses éléments d'un coup, au jour donné (aujourd'hui par défaut) et au repas donné (par défaut son repas habituel, sinon le repas du moment). « J'ai pris mon petit-déj habituel » → lister_repas puis cet outil.",
    input: EntreeNoterRepas,
    output: z.object({ jour: z.string(), repas: Repas, nom: z.string(), lignes: z.number(), kcal: z.number() }),
  },

  marquer_favori: {
    description:
      "Met en favori (ou retire, favori=false) un aliment, une recette ou un repas enregistré. Les favoris sortent en premier dans les recherches et les listes, et dans l'écran d'ajout de l'app.",
    input: EntreeFavori,
    output: z.object({ genre: z.enum(["aliment", "recette", "repas"]), id: z.string(), favori: z.boolean() }),
  },

  lister_favoris: {
    description: "Tous les favoris Nutrition de l'utilisateur : aliments, recettes et repas enregistrés.",
    input: z.object({}),
    output: z.object({ aliments: z.array(AlimentSortie), recettes: z.array(RecetteSortie), repas: z.array(RepasEnregistreSortie) }),
  },

  // ---------- Pilulier : compléments, posologie, prises du jour ----------
  lister_complements: {
    description:
      "Le pilulier de l'utilisateur : ses compléments (vitamine D3, K2, créatine, magnésium…) avec leur posologie — dose, moment de la journée, jours de prise — et leur état pour un jour (aujourd'hui par défaut) : `du_jour` = à prendre ce jour-là, `pris`, `serie` = jours tenus d'affilée. Rangés du matin au coucher. « Qu'est-ce que je dois prendre aujourd'hui ? » → cet outil, ne citer que ceux `du_jour`.",
    input: z.object({ jour: z.string().date().optional().describe("YYYY-MM-DD (aujourd'hui par défaut)") }),
    output: z.array(
      z.object({
        id: z.string().uuid(),
        nom: z.string(),
        dose: z.number().nullable(),
        unite: z.string().nullable(),
        libelle_dose: z.string().describe("« 5 g », « 2 000 UI » ; vide sans dose"),
        moment: MomentPrise,
        libelle_moment: z.string(),
        jours_semaine: z.array(z.number()),
        libelle_jours: z.string(),
        note: z.string().nullable(),
        actif: z.boolean(),
        du_jour: z.boolean(),
        pris: z.boolean(),
        serie: z.number(),
      }),
    ),
  },

  creer_complement: {
    description:
      "Ajoute un complément au pilulier : nom, dose et unité par prise, moment (matin, midi, soir, coucher, avant_seance, apres_seance, libre), jours de prise (tous par défaut ; un seul jour = hebdomadaire), consigne libre. Si la dose ou le moment ne sont pas donnés et que le complément est courant (créatine, D3, K2, magnésium, oméga-3, zinc, whey, caféine…), le repère usuel est appliqué : le dire à l'utilisateur avec `repere`, en rappelant que c'est un repère d'étiquette, pas un avis médical, et qu'il peut le changer. Ne jamais inventer une dose pour un complément inconnu : la demander.",
    input: ComplementEntree,
    output: z.object({
      id: z.string().uuid(),
      nom: z.string(),
      dose: z.number().nullable(),
      unite: z.string().nullable(),
      libelle_dose: z.string(),
      moment: MomentPrise,
      libelle_jours: z.string(),
      repere: z.string().nullable().describe("Fourchette usuelle et façon de le prendre, si le complément est connu"),
    }),
  },

  modifier_complement: {
    description:
      "Modifie un complément (nom, dose, unité, moment, jours, consigne — seuls les champs donnés changent) ou le met en pause (actif=false) / le relance (actif=true). L'historique des prises ne bouge pas.",
    input: ModificationComplement,
    output: z.object({
      id: z.string().uuid(),
      nom: z.string(),
      dose: z.number().nullable(),
      unite: z.string().nullable(),
      libelle_dose: z.string(),
      moment: MomentPrise,
      libelle_jours: z.string(),
      actif: z.boolean(),
    }),
  },

  noter_complement: {
    description:
      "Coche une prise pour un jour (aujourd'hui par défaut, jamais dans le futur) : un complément précis (`complement_id`), tous ceux d'un moment (« j'ai pris ceux du matin » → moment=matin) ou tous ceux du jour (tous=true). pris=false pour décocher. Appeler lister_complements d'abord pour trouver l'id.",
    input: NotationComplement,
    output: z.object({ jour: z.string(), notes: z.array(z.string()).describe("Compléments cochés ou décochés"), pris: z.number(), total: z.number() }),
  },

  supprimer_complement: {
    description:
      "Supprime un complément et l'historique de ses prises. Irréversible : pour simplement l'arrêter, préférer modifier_complement avec actif=false. Confirmer avant.",
    input: z.object({ id: z.string().uuid() }),
    output: z.object({ id: z.string().uuid(), supprime: z.boolean() }),
  },

  // ---------- Entreprise (SASU) — Tiime en lecture seule, ADR 0010 ----------
  connecter_tiime: {
    description:
      "Connecte l'agent au compte Tiime de la SASU. À utiliser quand une synchro Tiime échoue faute de connexion (« connexion requise », jeton expiré) ou quand Levani demande de (re)connecter Tiime. Tiime demande alors une vérification : si `attend_code` est faux, c'est une notification dans l'app Tiime sur l'iPhone — demander à Levani de la valider puis appeler valider_code_tiime sans code ; si `attend_code` est vrai, demander le code reçu (SMS, e-mail) puis appeler valider_code_tiime avec. Ne jamais demander son mot de passe.",
    input: z.object({
      methode: z.enum(["push", "sms", "email"]).optional().describe("Méthode de vérification ; par défaut celle que Tiime propose (notification dans l'app)"),
    }),
    output: SortieConnexionTiime,
  },

  valider_code_tiime: {
    description:
      "Termine la connexion Tiime lancée par connecter_tiime : avec le code reçu (SMS, e-mail), ou sans code une fois la notification validée dans l'app Tiime. Si la réponse est encore `code_requis`, le code était faux ou la notification pas encore validée : redemander à Levani.",
    input: z.object({
      code: z
        .string()
        .regex(/^\d{4,8}$/, "code à 4-8 chiffres")
        .optional()
        .describe("Code de vérification reçu par Levani ; vide pour une notification validée dans l'app"),
    }),
    output: SortieConnexionTiime,
  },

  synchroniser_tiime: {
    description:
      "Rapatrie depuis Tiime (lecture seule, rien n'est modifié dans Tiime) : compte pro et ses transactions, factures émises avec leur statut, notes de frais, trajets d'indemnités kilométriques. À appeler avant de répondre sur les chiffres de la SASU si la dernière synchro date de plus d'un jour, ou quand Levani le demande. Sans `depuis`, reprend depuis la dernière synchro (ou le 1er janvier de l'année précédente la première fois).",
    input: z.object({ depuis: z.string().date().optional().describe("Date de départ des transactions (YYYY-MM-DD)") }),
    output: z.object({
      depuis: z.string(),
      comptes: z.number(),
      transactions: z.number(),
      factures: z.number(),
      notes_frais: z.number(),
      trajets: z.number(),
      avertissements: z.array(z.string()),
    }),
  },

  pilotage_sasu: {
    description:
      "Chiffres de la SASU sur une année à partir des données Tiime synchronisées : CA facturé (HT/TTC), encaissé, factures en attente, solde et flux du compte pro, dépenses sans justificatif, notes de frais (dont à rembourser), indemnités kilométriques. Regarder `derniere_sync` : si elle est ancienne, proposer synchroniser_tiime. Rappeler que ce n'est pas un avis comptable.",
    input: z.object({ annee: z.number().int().min(2000).max(2100).optional().describe("Année civile ; par défaut l'année en cours") }),
    output: z.object({
      annee: z.number(),
      derniere_sync: z.string().nullable(),
      factures: z.object({
        emises: z.number(),
        ca_facture_ht: z.number(),
        ca_facture_ttc: z.number(),
        payees: z.number(),
        encaisse_ttc: z.number(),
        en_attente: z.number(),
        en_attente_ttc: z.number(),
      }),
      banque: z.object({ solde: z.number().nullable(), entrees: z.number(), sorties: z.number(), operations: z.number(), sans_justificatif: z.number() }),
      notes_frais: z.object({ nombre: z.number(), montant: z.number(), a_rembourser: z.number() }),
      indemnites_km: z.object({ trajets: z.number(), km: z.number(), montant: z.number().nullable() }),
    }),
  },
} as const;

export type ToolName = keyof typeof tools;
export type ToolInput<T extends ToolName> = z.infer<(typeof tools)[T]["input"]>;
export type ToolOutput<T extends ToolName> = z.infer<(typeof tools)[T]["output"]>;

/** Outils dont l'exécution exige une confirmation explicite de l'utilisateur (actions irréversibles ou vers l'extérieur). */
export const toolsAvecConfirmation: ReadonlySet<string> = new Set([
  "creer_programme",
  "modifier_programme",
  "arreter_programme",
  "supprimer_seance_perso",
  "supprimer_recette",
  "supprimer_repas",
  "supprimer_defi",
  "supprimer_complement",
  "reinitialiser_sport",
  // phase 1+ : "valider_courses", "envoyer_document", "creer_evenement"
]);
