/**
 * Sport — règles métier : réglages, « Mes séances » (séances composées à la main depuis la bibliothèque d'exercices),
 * programme = une semaine type faite de ces séances, répétée N semaines ; suivi d'une séance (cocher, terminer)
 * et calories (MET × poids × durée). Rien n'est généré : l'utilisateur (ou l'agent, à sa demande) crée tout.
 *
 * L'agent (Claude) appelle ces fonctions via les outils MCP ; l'app via les server actions. Personne ne recode la règle.
 */
import { z } from "zod";
import type { KvaliaClient } from "./supabase";
import { aujourdhuiIso, decalerJour } from "./dates";
import { Circuit, dureeCircuit } from "./circuit";
import type { Tables } from "./database.types";
import { normaliser } from "./aliments";

// ---------- Paramètres (profils.reglages.sport) ----------
export const ObjectifSport = z.enum(["hypertrophie", "force", "perte_de_gras", "endurance"]);
export const Niveau = z.enum(["beginner", "intermediate", "advanced"]);

// ---------- Profil d'onboarding (première connexion) ----------
/** Réponses de l'onboarding muscu : qui tu es, ce que tu vises, quand et où tu t'entraînes. Tout est optionnel (reprise possible). */
export const ObjectifMuscu = z.enum(["force", "masse", "seche", "explosivite", "endurance", "sante"]);
export const Activite = z.enum(["assis", "actif", "tres_actif"]);
export const Lieu = z.enum(["salle", "maison", "les_deux"]);
export const TypeSalle = z.enum(["complete", "basique"]);
export const MaterielMaison = z.enum(["halteres", "barre", "kettlebell", "elastiques", "traction", "banc"]);
export const Douleur = z.enum(["epaule", "poignet", "genou", "dos", "nuque"]);
export const ChoixNutrition = z.enum(["ia", "saisie", "plus_tard"]);
/**
 * Matériel préféré : oriente le choix des exercices quand plusieurs se valent. Poids libres et machines donnent les
 * mêmes résultats (force, muscle) : on suit donc la préférence, c'est elle qui fait tenir le programme
 * (docs/decisions/0011-programme-fonde-sur-les-preuves.md).
 */
export const PreferenceMateriel = z.enum(["mix", "poids_libres", "machines", "poulies"]);
export type PreferenceMateriel = z.infer<typeof PreferenceMateriel>;
/**
 * Morphologie = composition corporelle « à l'œil » (pas un somatotype) : deux personnes de 95 kg n'ont ni la même
 * masse maigre ni les mêmes exercices adaptés. Sert aux cibles kcal / protéines et à écarter les exercices
 * au poids du corps trop exigeants quand la masse grasse est élevée.
 */
export const Morpho = z.enum(["mince", "athletique", "costaud", "rond"]);
export type Morpho = z.infer<typeof Morpho>;
export const ProfilSport = z
  .object({
    sexe: z.enum(["homme", "femme"]),
    age: z.number().int().min(14).max(90),
    taille_cm: z.number().int().min(140).max(220),
    poids_kg: z.number().min(40).max(180),
    activite: Activite,
    objectifs: z.array(ObjectifMuscu),
    poids_cible_kg: z.number().min(40).max(180),
    seances_semaine: z.number().int().min(1).max(7),
    /** Jours d'entraînement, 0 = dimanche … 6 = samedi (comme `jours_salle`). */
    jours: z.array(z.number().int().min(0).max(6)),
    duree_min: z.number().int().min(30).max(120),
    lieu: Lieu,
    salle: TypeSalle,
    materiel_maison: z.array(MaterielMaison),
    /** Événement à préparer (« Test de force », « Été »…) ; absent = pas d'échéance. */
    evenement: z.string().nullable(),
    echeance_semaines: z.number().int().min(4).max(40),
    niveau: Niveau,
    douleurs: z.array(Douleur),
    nutrition: ChoixNutrition,
    morpho: Morpho,
    preference_materiel: PreferenceMateriel,
  })
  .partial();
export type ProfilSport = z.infer<typeof ProfilSport>;
/** Avancement de l'onboarding : l'étape où reprendre, et s'il est terminé ou passé (« Plus tard »). */
export const OnboardingSport = z.object({ etape: z.number().int().min(0).max(20), termine: z.boolean(), passe: z.boolean() }).partial();

/**
 * Façon de s'entraîner (ADR 0021, simplifiée par l'ADR 0022) :
 * - `programme` : ses séances posées sur la semaine, pendant N semaines — on suit ;
 * - `mes_seances` : pas de planning — on lance une de ses séances le jour où l'on s'entraîne.
 */
export const ModeSport = z.enum(["programme", "mes_seances"]);
export type ModeSport = z.infer<typeof ModeSport>;
export const CHOIX_MODE: Array<{ id: ModeSport; titre: string; aide: string }> = [
  { id: "programme", titre: "Suivre mon programme", aide: "Mes séances posées sur la semaine, je n’ai qu’à suivre" },
  { id: "mes_seances", titre: "Quand je peux", aide: "Je lance une de mes séances le jour où je m’entraîne" },
];

export const ParametresSport = z.object({
  mode: ModeSport.default("programme"),
  rythme: z
    .object({
      salle: z.number().int().min(0).max(6).default(4),
      boxe: z.number().int().min(0).max(3).default(1),
    })
    .default({ salle: 4, boxe: 1 }),
  /** Jours de la semaine (0 = dimanche … 6 = samedi). */
  jours_salle: z.array(z.number().int().min(0).max(6)).default([1, 2, 4, 5]),
  jours_boxe: z.array(z.number().int().min(0).max(6)).default([3]),
  duree_min: z.number().int().min(20).max(150).default(60),
  /** Matériel disponible — valeurs du référentiel (equipement). */
  materiel: z
    .array(z.string())
    .default(["barbell", "dumbbell", "cable", "leverage machine", "body weight", "ez barbell", "smith machine", "sled machine", "weighted"]),
  objectif: ObjectifSport.default("hypertrophie"),
  niveau: Niveau.default("intermediate"),
  semaines: z.number().int().min(1).max(52).default(12),
  /** Poids de secours si aucune pesée. */
  poids_kg: z.number().positive().optional(),
  effort_s_par_serie: z.number().int().default(40),
  /** Semaine type du programme : telle séance perso (« Mes séances »), tel jour. Voir `creerProgramme`. */
  seances_perso: z.array(z.object({ jour: z.number().int().min(0).max(6), modele_id: z.string().uuid() })).default([]),
  /** Réponses de l'onboarding (première connexion) — voir `appliquerProfil`. */
  profil: ProfilSport.optional(),
  onboarding: OnboardingSport.optional(),
});
export type ParametresSport = z.infer<typeof ParametresSport>;
export const PARAMETRES_SPORT_DEFAUT: ParametresSport = ParametresSport.parse({});

/**
 * Bibliothèque d'exercices en service (ADR 0019). Les exercices de l'ancienne bibliothèque restent en base pour
 * les séances déjà faites, mais ne sont plus proposés : recherche, équivalents et listes filtrent sur cette source.
 */
export const SOURCE_EXERCICES = "gym-visual";

export const MATERIEL_CONNU = [
  "barbell",
  "dumbbell",
  "cable",
  "leverage machine",
  "body weight",
  "ez barbell",
  "smith machine",
  "weighted",
  "band",
  "kettlebell",
  "stability ball",
  "rope",
  "sled machine",
] as const;

/** Libellés FR pour l'UI. */
export const LIBELLES = {
  materiel: {
    barbell: "Barre",
    dumbbell: "Haltères",
    cable: "Poulie",
    "leverage machine": "Machines guidées",
    "body weight": "Poids du corps",
    "ez barbell": "Barre EZ",
    "smith machine": "Smith machine",
    weighted: "Lesté",
    band: "Élastiques",
    kettlebell: "Kettlebell",
    "stability ball": "Swiss ball",
    rope: "Corde",
    "sled machine": "Presse / sled",
  } as Record<string, string>,
  partie: {
    chest: "Pectoraux",
    back: "Dos",
    shoulders: "Épaules",
    "upper arms": "Bras",
    "lower arms": "Avant-bras",
    "upper legs": "Cuisses",
    "lower legs": "Mollets",
    waist: "Abdos",
    hips: "Hanches",
    cardio: "Cardio",
  } as Record<string, string>,
  type: {
    upper: "Upper",
    lower: "Lower",
    push: "Push",
    pull: "Pull",
    legs: "Legs",
    full: "Full Body",
    boxe: "Boxe",
    hiit: "HIIT",
    maison: "Maison",
    cardio: "Cardio",
    repos: "Repos",
  } as Record<string, string>,
  objectif: { hypertrophie: "Prise de muscle", force: "Force", perte_de_gras: "Perte de gras", endurance: "Endurance" } as Record<string, string>,
  niveau: { beginner: "Débutant", intermediate: "Intermédiaire", advanced: "Avancé" } as Record<string, string>,
  focus: { hypertrophie: "Hypertrophie", force: "Force", mixte: "Mixte", deload: "Décharge" } as Record<string, string>,
  preference_materiel: { mix: "Mix", poids_libres: "Poids libres", machines: "Machines", poulies: "Poulies" } as Record<string, string>,
  morpho: { mince: "Mince", athletique: "Athlétique", costaud: "Costaud", rond: "Rond" } as Record<string, string>,
};

/** Choix proposés à l'écran (onboarding, nouveau programme, réglages) : libellé + ligne d'aide. */
export const CHOIX_PREFERENCE_MATERIEL: Array<{ id: PreferenceMateriel; titre: string; aide: string }> = [
  { id: "mix", titre: "Mix", aide: "Le meilleur exercice pour chaque muscle, tout matériel confondu" },
  { id: "poids_libres", titre: "Poids libres", aide: "Barres et haltères d’abord" },
  { id: "machines", titre: "Machines", aide: "Mouvements guidés, faciles à charger" },
  { id: "poulies", titre: "Poulies", aide: "Tension continue, câbles dès que possible" },
];
export const CHOIX_MORPHO: Array<{ id: Morpho; titre: string; aide: string }> = [
  { id: "mince", titre: "Mince", aide: "Fin, peu de gras, du mal à prendre" },
  { id: "athletique", titre: "Athlétique", aide: "Dessiné, muscles visibles" },
  { id: "costaud", titre: "Costaud", aide: "Large et musclé, un peu de gras" },
  { id: "rond", titre: "Rond", aide: "Plus de gras que de muscle pour l’instant" },
];

/** Masse grasse estimée (fraction du poids) selon la morphologie et le sexe — ordre de grandeur, pas une mesure. */
const MASSE_GRASSE: Record<Morpho, { homme: number; femme: number }> = {
  mince: { homme: 0.12, femme: 0.2 },
  athletique: { homme: 0.15, femme: 0.23 },
  costaud: { homme: 0.2, femme: 0.28 },
  rond: { homme: 0.3, femme: 0.38 },
};
/** Masse maigre estimée (kg) ; `null` sans morphologie ou sans sexe. */
export function masseMaigre(profil: Pick<ProfilSport, "poids_kg" | "morpho" | "sexe">): number | null {
  if (profil.poids_kg == null || !profil.morpho || !profil.sexe) return null;
  return Math.round(profil.poids_kg * (1 - MASSE_GRASSE[profil.morpho][profil.sexe]) * 10) / 10;
}

// ---------- Onboarding → paramètres ----------
const MATERIEL_SALLE: Record<z.infer<typeof TypeSalle>, string[]> = {
  complete: ["barbell", "dumbbell", "cable", "leverage machine", "body weight", "ez barbell", "smith machine", "sled machine", "weighted"],
  basique: ["dumbbell", "cable", "leverage machine", "body weight"],
};
const MATERIEL_MAISON_REF: Record<z.infer<typeof MaterielMaison>, string[]> = {
  halteres: ["dumbbell"],
  barre: ["barbell", "ez barbell"],
  kettlebell: ["kettlebell"],
  elastiques: ["band"],
  traction: ["body weight"],
  banc: [],
};
/** L'objectif retenu : le premier choisi dans l'ordre de l'écran (Force, Prise de muscle, Sèche…). */
const OBJECTIF_GENERATEUR: Record<z.infer<typeof ObjectifMuscu>, ParametresSport["objectif"]> = {
  force: "force",
  masse: "hypertrophie",
  seche: "perte_de_gras",
  explosivite: "force",
  endurance: "endurance",
  sante: "hypertrophie",
};

/**
 * Traduit les réponses de l'onboarding en réglages Sport. Ne touche qu'aux champs renseignés :
 * rythme (salle seulement, pas de boxe), jours, durée, objectif, niveau, nombre de semaines (échéance, bornée 4–24),
 * matériel (salle + maison), poids de secours.
 */
export function appliquerProfil(params: ParametresSport, profil: ProfilSport | undefined): ParametresSport {
  if (!profil) return params;
  const p: ParametresSport = { ...params, rythme: { ...params.rythme } };
  if (profil.seances_semaine != null) p.rythme = { salle: Math.min(6, profil.seances_semaine), boxe: 0 };
  if (profil.jours?.length) {
    p.jours_salle = [...profil.jours].sort((a, b) => a - b);
    p.jours_boxe = [];
  }
  if (profil.duree_min != null) p.duree_min = profil.duree_min;
  const premier = ObjectifMuscu.options.find((o) => profil.objectifs?.includes(o));
  if (premier) p.objectif = OBJECTIF_GENERATEUR[premier];
  if (profil.niveau) p.niveau = profil.niveau;
  if (profil.echeance_semaines != null) p.semaines = Math.max(4, Math.min(24, profil.echeance_semaines));
  if (profil.lieu) {
    const set = new Set<string>(["body weight"]);
    if (profil.lieu !== "maison") for (const m of MATERIEL_SALLE[profil.salle ?? "complete"]) set.add(m);
    if (profil.lieu !== "salle") for (const m of profil.materiel_maison ?? []) for (const r of MATERIEL_MAISON_REF[m]) set.add(r);
    p.materiel = [...set];
  }
  if (profil.poids_kg != null) p.poids_kg = profil.poids_kg;
  return p;
}

/** Jours de la semaine (0 = dim. … 6 = sam.) où il y a séance : ceux de la semaine type, sinon les jours cochés dans les réglages. */
export function joursDeSeance(params: Pick<ParametresSport, "jours_salle" | "jours_boxe" | "rythme" | "seances_perso">): number[] {
  if (params.seances_perso.length) return [...new Set(params.seances_perso.map((x) => x.jour))].sort((a, b) => a - b);
  const salle = [...new Set(params.jours_salle)].sort((a, b) => a - b).slice(0, params.rythme.salle);
  const boxe = [...new Set(params.jours_boxe)].sort((a, b) => a - b).slice(0, params.rythme.boxe);
  return [...new Set([...salle, ...boxe])].sort((a, b) => a - b);
}

/** Premier jour de séance à partir de `depuis` (inclus) ; `depuis` lui-même si aucun jour n'est coché. */
export function premierJourSeance(params: Pick<ParametresSport, "jours_salle" | "jours_boxe" | "rythme" | "seances_perso">, depuis: string): string {
  const jours = joursDeSeance(params);
  if (!jours.length) return depuis;
  for (let i = 0; i < 7; i++) {
    const j = decalerJour(depuis, i);
    if (jours.includes(new Date(j + "T12:00:00Z").getUTCDay())) return j;
  }
  return depuis;
}

/** Poids visé par défaut : −3,5 kg en sèche, +3 kg en prise de muscle, sinon maintien (arrondi au ½ kg). */
export function poidsCibleParDefaut(profil: Pick<ProfilSport, "poids_kg" | "objectifs">): number | null {
  if (profil.poids_kg == null) return null;
  const o = profil.objectifs ?? [];
  const delta = o.includes("seche") ? -3.5 : o.includes("masse") ? 3 : 0;
  return Math.round((profil.poids_kg + delta) * 2) / 2;
}

/**
 * Cibles énergétiques depuis le profil (Mifflin-St Jeor × activité, ajusté à l'objectif de poids) :
 * kcal un jour de repos, kcal un jour de séance (+ durée × 5,7), protéines (2 g/kg du poids de référence).
 * Avec une morphologie, le métabolisme de base est la moyenne de Mifflin (poids total) et de Katch-McArdle
 * (masse maigre estimée), et les protéines valent 2,4 g/kg de masse maigre : à poids égal, un profil costaud
 * a une cible plus haute qu'un profil rond. `null` tant qu'il manque sexe, âge, taille, poids ou activité.
 */
export function ciblesDepuisProfil(profil: ProfilSport | undefined): { kcal_repos: number; kcal_seance: number; proteines_g: number } | null {
  if (!profil?.sexe || profil.age == null || profil.taille_cm == null || profil.poids_kg == null || !profil.activite) return null;
  const kg = profil.poids_kg;
  const cible = profil.poids_cible_kg ?? poidsCibleParDefaut(profil) ?? kg;
  const ecart = cible - kg;
  const mifflin = 10 * kg + 6.25 * profil.taille_cm - 5 * profil.age + (profil.sexe === "homme" ? 5 : -161);
  const maigre = masseMaigre(profil);
  const bmr = maigre == null ? mifflin : (mifflin + 370 + 21.6 * maigre) / 2;
  const base = bmr * { assis: 1.3, actif: 1.45, tres_actif: 1.6 }[profil.activite];
  const ajust = ecart < -0.4 ? 0.85 : ecart > 0.4 ? 1.08 : 1;
  const arrondi = (x: number) => Math.round(x / 10) * 10;
  return {
    kcal_repos: arrondi(base * ajust),
    kcal_seance: arrondi(base * ajust + (profil.duree_min ?? 60) * 5.7),
    proteines_g: Math.round(maigre == null ? 2 * Math.max(cible, kg - 5) : 2.4 * maigre),
  };
}

// ---------- Calories ----------
export const MET_SEANCE: Record<string, number> = {
  boxe: 7.8,
  hiit: 8.0,
  cardio: 7.0,
  maison: 5.0,
  full: 5.5,
  upper: 5.0,
  lower: 5.5,
  push: 5.0,
  pull: 5.0,
  legs: 5.5,
};

/** kcal = MET × poids (kg) × durée (h). */
export function kcalPour(met: number, poidsKg: number, dureeS: number): number {
  return Math.round(met * poidsKg * (dureeS / 3600));
}

export async function poidsActuel(
  db: KvaliaClient,
  userId: string,
  params: ParametresSport,
): Promise<{ poids: number; source: "pesee" | "reglages" | "defaut" }> {
  const { data } = await db.from("pesees").select("poids_kg").eq("user_id", userId).order("jour", { ascending: false }).limit(1).maybeSingle();
  if (data) return { poids: Number(data.poids_kg), source: "pesee" };
  if (params.poids_kg) return { poids: params.poids_kg, source: "reglages" };
  return { poids: 80, source: "defaut" };
}

export async function parametresSport(db: KvaliaClient, userId: string): Promise<ParametresSport> {
  const { data } = await db.from("profils").select("reglages").eq("id", userId).maybeSingle();
  const lu = ((data?.reglages as Record<string, unknown> | null)?.sport ?? {}) as Record<string, unknown>;
  // Réglages d'avant l'ADR 0022 : « à la carte » (séance composée par l'app) n'existe plus → on lance ses propres séances.
  const brut = lu.mode === "a_la_carte" ? { ...lu, mode: "mes_seances" } : lu;
  const r = ParametresSport.safeParse(brut);
  return r.success ? r.data : PARAMETRES_SPORT_DEFAUT;
}

export async function enregistrerParametresSport(db: KvaliaClient, userId: string, params: ParametresSport) {
  const { data } = await db.from("profils").select("reglages").eq("id", userId).maybeSingle();
  const reglages = { ...((data?.reglages as Record<string, unknown>) ?? {}), sport: params };
  const { error } = await db.from("profils").update({ reglages }).eq("id", userId);
  if (error) throw error;
}

// ---------- Bibliothèque d'exercices : classiques, noms d'usage ----------
type Ref = Tables<"exercices_ref">;
const STRETCH = /stretch|pose|yoga|rotation|mobility|warm-up/i;

/**
 * Simple et efficace (ADR 0016) : par groupe, les exercices que tout le monde connaît, qui s'installent en
 * quelques secondes et se chargent facilement (noms du référentiel). Ils sortent en premier dans la recherche
 * d'exercices et dans les équivalents proposés.
 */
export const CLASSIQUES: Record<string, string[]> = {
  pecsCompose: ["Barbell Bench Press", "Dumbbell Bench Press", "Smith Bench Press", "Lever Chest Press", "Push-Up"],
  pecsIncline: ["Dumbbell Incline Bench Press", "Barbell Incline Bench Press", "Smith Incline Bench Press", "Lever Incline Chest Press", "Incline Push-Up"],
  pecsIso: ["Lever Seated Fly", "Cable Middle Fly", "Dumbbell Fly", "Cable Standing Fly"],
  dosHorizontal: [
    "Cable Seated Row",
    "Dumbbell Bent Over Row",
    "Lever Seated Row",
    "Barbell Bent Over Row",
    "Lever T Bar Row",
    "Lever High Row",
    "Dumbbell Incline Row",
    "Smith Bent Over Row",
    "Inverted Row",
  ],
  dosVertical: ["Cable Pulldown (Pro Lat Bar)", "Pull-Up", "Cable Pulldown", "Lever Front Pulldown", "Twin Handle Parallel Grip Lat Pulldown", "Chin-Up"],
  epaulesCompose: [
    "Dumbbell Seated Shoulder Press",
    "Barbell Seated Overhead Press",
    "Lever Shoulder Press",
    "Smith Seated Shoulder Press",
    "Smith Shoulder Press",
  ],
  epaulesLateral: ["Dumbbell Lateral Raise", "Cable Lateral Raise", "Lever Lateral Raise"],
  arriereEpaules: ["Lever Seated Reverse Fly", "Cable Rear Delt Row (With Rope)", "Dumbbell Rear Lateral Raise", "Dumbbell Reverse Fly"],
  biceps: [
    "Barbell Curl",
    "Dumbbell Biceps Curl",
    "EZ Barbell Curl",
    "Dumbbell Hammer Curl",
    "Cable Curl",
    "Dumbbell Incline Curl",
    "Lever Preacher Curl",
    "Lever Bicep Curl",
  ],
  triceps: [
    "Cable Pushdown (With Rope Attachment)",
    "Barbell Lying Triceps Extension Skull Crusher",
    "Cable Pushdown",
    "Dumbbell Seated Triceps Extension",
    "Cable Overhead Triceps Extension (Rope Attachment)",
    "Lever Triceps Extension",
    "Triceps Dip",
    "Lever Seated Dip",
  ],
  quadsCompose: ["Barbell Full Squat", "Sled 45° Leg Press", "Sled Hack Squat", "Smith Squat", "Dumbbell Goblet Squat", "Dumbbell Lunge"],
  quadsIso: ["Lever Leg Extension"],
  ischiosCompose: [
    "Barbell Romanian Deadlift",
    "Dumbbell Romanian Deadlift",
    "Hyperextension",
    "Lever Back Extension",
    "Barbell Straight Leg Deadlift",
    "Barbell Glute Bridge",
    "Cable Pull Through (With Rope)",
  ],
  ischiosIso: ["Lever Seated Leg Curl", "Lever Lying Leg Curl"],
  fessiers: ["Dumbbell Lunge", "Barbell Lunge", "Barbell Glute Bridge", "Cable Standing Hip Extension", "Lever Seated Hip Abduction", "Walking Lunge"],
  mollets: [
    "Lever Standing Calf Raise",
    "Lever Seated Calf Raise",
    "Sled 45° Calf Press",
    "Smith Standing Leg Calf Raise",
    "Dumbbell Standing Calf Raise",
    "Bodyweight Standing Calf Raise",
  ],
  abdos: ["Cable Kneeling Crunch", "Crunch Floor", "Hanging Leg Raise", "Lever Seated Crunch", "Lying Leg Raise Flat Bench"],
  obliques: ["Cable Side Bend", "Dumbbell Side Bend", "Russian Twist"],
  trapezes: ["Dumbbell Shrug", "Barbell Shrug", "Lever Shrug", "Smith Shrug", "Cable Shrug"],
  cardioFin: ["Stationary Bike Walk", "Walk Elliptical Cross Trainer", "Walking On Incline Treadmill", "Walking On Stepmill"],
};
const NOMS_CLASSIQUES = new Set(Object.values(CLASSIQUES).flat());

/**
 * Exercices « farfelus » : installation pénible (ballon, banc incliné à plat ventre, sangles, chaises, landmine),
 * variantes à un bras ou une jambe, à genoux, en rotation, ou gestes que personne ne fait en salle. Relégués en
 * fin de recherche et dans les équivalents proposés.
 */
const FARFELU =
  /ball|prone|supine|zottman|anti gravity|iron cross|spell caster|otis|landmine|cambered|commando|between chairs|straps|\bring\b|rotation|twist|kneeling|one.?arm|one.?leg|single|alternat|donkey|scapula|behind|drag curl|pronate|bicycle|jackknife|pilates|scissor|v-up|sissy|clean and press|reverse hyper|wall|deep push|bench pull|decline|hammer press|hammer grip|arnold|inner curl|old school|step-up|chair|weighted|concentration|kickback|wrist|bosu|\(male\)|\(female\)|pov\)|v\. \d|suspended|towel|stork|bowling|arm blaster|potty|frankenstein|guillotine|bradford|cuban|planche|plyo|clock|superman/i;

/**
 * Le nom qu'on entend en salle (ADR 0018) : en anglais, sans le jargon du référentiel (« Lever », « Sled 45 Degree »…).
 * Les classiques ont leur nom d'usage ; les autres sont seulement nettoyés. Les descriptions restent en français.
 */
const NOMS_USUELS: Record<string, string> = {
  "Lever Chest Press": "Machine Chest Press",
  "Lever Incline Chest Press": "Incline Machine Press",
  "Smith Bench Press": "Smith Machine Bench Press",
  "Smith Incline Bench Press": "Smith Machine Incline Press",
  "Lever Seated Fly": "Pec Deck",
  "Cable Middle Fly": "Cable Fly",
  "Cable Seated Row": "Seated Cable Row",
  "Dumbbell Bent Over Row": "Dumbbell Row",
  "Lever Seated Row": "Machine Row",
  "Barbell Bent Over Row": "Barbell Row",
  "Lever T Bar Row": "T-Bar Row",
  "Smith Bent Over Row": "Smith Machine Row",
  "Cable Pulldown (Pro Lat Bar)": "Lat Pulldown",
  "Lever Front Pulldown": "Machine Lat Pulldown",
  "Twin Handle Parallel Grip Lat Pulldown": "Neutral-Grip Lat Pulldown",
  "Dumbbell Seated Shoulder Press": "Dumbbell Shoulder Press",
  "Barbell Seated Overhead Press": "Overhead Press",
  "Lever Shoulder Press": "Machine Shoulder Press",
  "Smith Seated Shoulder Press": "Smith Machine Shoulder Press",
  "Cable Rear Delt Row (With Rope)": "Face Pull",
  "Dumbbell Rear Lateral Raise": "Rear Delt Raise",
  "EZ Barbell Curl": "EZ Bar Curl",
  "Dumbbell Hammer Curl": "Hammer Curl",
  "Lever Bicep Curl": "Machine Curl",
  "Cable Pushdown (With Rope Attachment)": "Rope Pushdown",
  "Cable Pushdown": "Triceps Pushdown",
  "Barbell Lying Triceps Extension Skull Crusher": "Skull Crusher",
  "Cable Overhead Triceps Extension (Rope Attachment)": "Overhead Rope Extension",
  "Triceps Dip": "Dips",
  "Lever Seated Dip": "Machine Dip",
  "Barbell Full Squat": "Back Squat",
  "Sled 45° Leg Press": "Leg Press",
  "Smith Squat": "Smith Machine Squat",
  "Barbell Romanian Deadlift": "Romanian Deadlift",
  Hyperextension: "Back Extension",
  "Barbell Straight Leg Deadlift": "Stiff-Leg Deadlift",
  "Cable Pull Through (With Rope)": "Cable Pull-Through",
  "Cable Standing Hip Extension": "Cable Kickback",
  "Lever Seated Hip Abduction": "Hip Abduction Machine",
  "Lever Seated Hip Adduction": "Hip Adduction Machine",
  "Sled 45° Calf Press": "Calf Press",
  "Smith Standing Leg Calf Raise": "Smith Machine Calf Raise",
  "Bodyweight Standing Calf Raise": "Bodyweight Calf Raise",
  "Crunch Floor": "Crunch",
  "Lying Leg Raise Flat Bench": "Lying Leg Raise",
  "Stationary Bike Walk": "Stationary Bike",
  "Walk Elliptical Cross Trainer": "Elliptical",
  "Walking On Incline Treadmill": "Incline Treadmill Walk",
  "Walking On Stepmill": "Stair Climber",
  "Lever Lying Chest Press": "Machine Chest Press",
  "Lever Incline Hammer Chest Press": "Incline Machine Press",
  "Cable Standing Fly": "Cable Fly",
  "Seated Cable Row (V-Grip)": "Seated Cable Row",
  "Seated Cable Row (Wide-Grip)": "Wide-Grip Cable Row",
  "Dumbbell Bent-Over Row": "Dumbbell Row",
  "Lever T-Bar Row": "T-Bar Row",
  "Barbell Underhand Bent-Over Row": "Barbell Row",
  "Lever High Row": "Machine High Row",
  "Dumbbell Incline Row": "Chest-Supported Dumbbell Row",
  "Wide Grip Cable Lat Pulldown": "Lat Pulldown",
  "Pull-Up / Chin-Up": "Pull-Up",
  "Reverse Grip Machine Lat Pulldown": "Reverse-Grip Lat Pulldown",
  "Band Assisted Pull-up": "Band-Assisted Pull-Up",
  "Seated Dumbbell Shoulder Press": "Dumbbell Shoulder Press",
  "Military Press": "Overhead Press",
  "Lever Lateral Raise": "Machine Lateral Raise",
  "Lever Seated Reverse Fly": "Reverse Pec Deck",
  "Cable Rear Delt Row (with rope)": "Face Pull",
  "EZ Bar Biceps Curl": "EZ Bar Curl",
  "Dumbbell Biceps Curl": "Dumbbell Curl",
  "Dumbbell Cross Body Hammer Curl": "Hammer Curl",
  "Dumbbell Incline Curl": "Incline Dumbbell Curl",
  "Lever Preacher Curl": "Preacher Curl",
  "Cable Rope Triceps Pushdown": "Rope Pushdown",
  "Cable Triceps Pushdown": "Triceps Pushdown",
  "EZ Bar Lying Triceps Extension": "Skull Crusher",
  "Dumbbell Seated Triceps Extension": "Overhead Dumbbell Extension",
  "Cable Rope Overhead Triceps Extension": "Overhead Rope Extension",
  "Lever Triceps Extension": "Machine Triceps Extension",
  "Triceps Dips": "Dips",
  "Barbell Back Squat": "Back Squat",
  "Sled 45 Degree Wide Leg Press": "Leg Press",
  "Sled Hack Squat": "Hack Squat",
  "Lever Horizontal Leg Press": "Horizontal Leg Press",
  "Dumbbell Goblet Squat": "Goblet Squat",
  "Lever Leg Extension": "Leg Extension",
  "Dumbbell Stiff Leg Deadlift": "Dumbbell Romanian Deadlift",
  "45 Degree Hyperextension": "Back Extension",
  "Lever Back Extension": "Machine Back Extension",
  "Lever Seated Leg Curl": "Seated Leg Curl",
  "Lever Lying Leg Curl": "Lying Leg Curl",
  "Lever Standing Hip Extension": "Glute Kickback Machine",
  "Lever Standing Calf Raise": "Standing Calf Raise",
  "Lever Seated Calf Raise": "Seated Calf Raise",
  "Dumbbell Standing Calf Raise": "Dumbbell Calf Raise",
  "Sled 45 Degree Calf Press": "Calf Press",
  "Cable Kneeling Crunch": "Cable Crunch",
  "Floor Crunch": "Crunch",
  "Lever Seated Crunch": "Machine Crunch",
  "Front Plank": "Plank",
  "Lever Shrug": "Machine Shrug",
  "Elliptical Trainer": "Elliptical",
  "Treadmill Running": "Treadmill",
};
export function nomUsuel(nom: string): string {
  return (
    NOMS_USUELS[nom] ??
    nom
      .replace(/\bLever\b/g, "Machine")
      .replace(/\bSmith(?! Machine)\b/g, "Smith Machine")
      .replace(/\bSled( 45 Degree)?\b/g, "")
      .replace(/\s+/g, " ")
      .trim()
  );
}

/** L'exercice est-il un classique (simple à installer, connu de tous) ou un farfelu à éviter ? */
export function simplicite(nom: string): "classique" | "farfelu" | "neutre" {
  return NOMS_CLASSIQUES.has(nom) ? "classique" : FARFELU.test(nom) ? "farfelu" : "neutre";
}

/** La boxe peut partager un jour avec la salle ; tout le reste compte comme une séance de salle. */
const estSalle = (type: string) => type !== "boxe";
const RANG_NIVEAU: Record<string, number> = { beginner: 0, intermediate: 1, advanced: 2 };
/** Échauffement et transitions entre exercices, comptés dans la durée affichée (pas dans les kcal des exercices). */
const ECHAUFFEMENT_S = 8 * 60;
const TRANSITION_S = 75;

// ---------- Chercher un exercice (pour composer ses séances) ----------

export const RechercheExercice = z.object({
  requete: z.string().trim().max(80).optional().describe("Mots du nom, en anglais comme en salle ou en français (« bench press », « tirage »)"),
  partie: z
    .enum(["chest", "back", "shoulders", "upper arms", "lower arms", "upper legs", "lower legs", "waist", "hips", "cardio"])
    .optional()
    .describe("Partie du corps : pectoraux, dos, épaules, bras, avant-bras, cuisses, mollets, abdos, hanches, cardio"),
  equipement: z.enum(MATERIEL_CONNU).optional().describe("Matériel : barbell, dumbbell, cable, leverage machine, body weight…"),
  limite: z.number().int().min(1).max(50).default(15),
});
export type RechercheExercice = z.input<typeof RechercheExercice>;

/**
 * Cherche dans la bibliothèque d'exercices : tous les mots de la requête (nom d'usage, nom du référentiel ou nom
 * français), filtrés par partie du corps et matériel. Les classiques d'abord, les farfelus à la fin.
 */
export async function chercherExercices(db: KvaliaClient, brut: RechercheExercice = {}) {
  const e = RechercheExercice.parse(brut);
  const { data, error } = await db
    .from("exercices_ref")
    .select("id, nom, nom_fr, partie_corps, muscles, equipement, compose, gif_url")
    .eq("source", SOURCE_EXERCICES)
    .limit(3000);
  if (error) throw error;
  const q = normaliser(e.requete ?? "");
  const mots = q.split(" ").filter(Boolean);
  const rangGenre = { classique: 0, neutre: 1, farfelu: 2 } as const;
  return (data ?? [])
    .filter((r) => !e.partie || r.partie_corps === e.partie)
    .filter((r) => !e.equipement || r.equipement === e.equipement)
    .map((r) => ({ r, texte: normaliser(`${nomUsuel(r.nom)} ${r.nom} ${r.nom_fr ?? ""}`), usuel: normaliser(nomUsuel(r.nom)) }))
    .filter((x) => mots.every((m) => x.texte.includes(m)))
    .sort(
      (a, b) =>
        rangGenre[simplicite(a.r.nom)] - rangGenre[simplicite(b.r.nom)] ||
        Number(!a.usuel.startsWith(q)) - Number(!b.usuel.startsWith(q)) ||
        a.usuel.length - b.usuel.length ||
        a.usuel.localeCompare(b.usuel),
    )
    .slice(0, e.limite)
    .map(({ r }) => ({
      id: r.id,
      nom: nomUsuel(r.nom),
      nom_fr: r.nom_fr,
      partie_corps: r.partie_corps,
      muscles: r.muscles ?? [],
      equipement: r.equipement,
      compose: r.compose,
      classique: simplicite(r.nom) === "classique",
      gif_url: r.gif_url,
    }));
}

// ---------- Mes séances (modèles personnalisés) ----------

export const ExerciceModele = z.object({
  exercice_id: z.string().min(1),
  series: z.number().int().min(1).max(10).default(3),
  reps: z.string().min(1).max(12).default("10"),
  repos_s: z.number().int().min(0).max(600).default(90),
  charge_kg: z.number().min(0).max(500).nullable().optional(),
});
export const ModeleSeanceEntree = z.object({
  nom: z.string().trim().min(1).max(60),
  type: z.enum(["full", "upper", "lower", "push", "pull", "legs", "hiit", "cardio", "maison", "boxe"]).default("full"),
  notes: z.string().max(500).nullable().optional(),
  /** Au moins un exercice, sauf pour une séance sans exercices à cocher (boxe, cardio, HIIT) ou un circuit. */
  exercices: z.array(ExerciceModele).max(20).default([]),
  /** Circuit à jouer au minuteur (étapes au temps ou aux répétitions, tours, repos) ; absent = séance classique. */
  circuit: Circuit.nullable().optional(),
});
/** Types de séance qui peuvent ne pas avoir d'exercices (consigne dans les notes, durée au chrono). */
const SANS_EXERCICES = new Set(["boxe", "cardio", "hiit"]);
function validerModele(brut: ModeleSeanceEntree) {
  const e = ModeleSeanceEntree.parse(brut);
  if (e.circuit) return { ...e, exercices: [] };
  if (!e.exercices.length && !SANS_EXERCICES.has(e.type)) throw new Error("Ajoute au moins un exercice à la séance.");
  return e;
}
export type ModeleSeanceEntree = z.input<typeof ModeleSeanceEntree>;
export type ModeleSeance = {
  id: string;
  nom: string;
  type: Tables<"seances">["type"];
  notes: string | null;
  circuit: Circuit | null;
  exercices: Array<{ exercice_id: string; ordre: number; series: number; reps: string; repos_s: number; charge_kg: number | null }>;
};

/** Le circuit d'une ligne de la base (jsonb), ou `null` s'il est absent ou illisible. */
export function lireCircuit(brut: unknown): Circuit | null {
  const r = Circuit.safeParse(brut);
  return r.success ? r.data : null;
}

/** Modèles de l'utilisateur (tous, ou ceux listés), avec leurs exercices dans l'ordre. */
export async function chargerModeles(db: KvaliaClient, userId: string, ids?: string[]): Promise<Record<string, ModeleSeance>> {
  if (ids && ids.length === 0) return {};
  let q = db.from("modeles_seance").select("id, nom, type, notes, circuit").eq("user_id", userId);
  if (ids) q = q.in("id", [...new Set(ids)]);
  const { data: modeles, error } = await q.order("created_at");
  if (error) throw error;
  if (!modeles?.length) return {};
  const { data: exos, error: errExos } = await db
    .from("modeles_seance_exercices")
    .select("modele_id, exercice_id, ordre, series, reps, repos_s, charge_kg")
    .eq("user_id", userId)
    .in(
      "modele_id",
      modeles.map((m) => m.id),
    );
  if (errExos) throw errExos;
  const out: Record<string, ModeleSeance> = {};
  for (const m of modeles)
    out[m.id] = {
      ...m,
      circuit: lireCircuit(m.circuit),
      exercices: (exos ?? [])
        .filter((e) => e.modele_id === m.id)
        .sort((a, b) => a.ordre - b.ordre)
        .map((e) => ({
          exercice_id: e.exercice_id,
          ordre: e.ordre,
          series: e.series,
          reps: e.reps,
          repos_s: e.repos_s,
          charge_kg: e.charge_kg === null ? null : Number(e.charge_kg),
        })),
    };
  return out;
}

/** Durée estimée d'une séance perso (échauffement + séries × (effort + repos) + transitions), en minutes. */
export function dureeModele(exos: Array<{ series: number; repos_s: number }>, effortS = 40): number {
  const s = exos.reduce((a, e) => a + e.series * (effortS + e.repos_s), 0);
  return Math.round((ECHAUFFEMENT_S + s + exos.length * TRANSITION_S) / 60);
}

/** Taille d'une séance perso pour l'afficher : nombre d'exercices (ou d'étapes d'un circuit) et durée estimée en minutes. */
export function mesureModele(m: Pick<ModeleSeance, "exercices" | "circuit">, effortS?: number): { nb: number; duree: number } {
  if (m.circuit) return { nb: m.circuit.etapes.length, duree: Math.max(1, Math.round(dureeCircuit(m.circuit) / 60)) };
  return { nb: m.exercices.length, duree: dureeModele(m.exercices, effortS) };
}

/** Lignes d'exercices d'une séance tirée d'un modèle, et sa durée estimée (celle des réglages s'il n'a pas d'exercices). */
function instancierModele(m: ModeleSeance, refs: Map<string, Ref>, params: ParametresSport) {
  const exos = m.exercices.map(
    (e, ordre) =>
      ({
        exercice_id: e.exercice_id,
        ordre,
        series: e.series,
        reps: e.reps,
        repos_s: e.repos_s,
        duree_s: e.series * (params.effort_s_par_serie + e.repos_s),
        charge_kg: e.charge_kg,
        _met: Number(refs.get(e.exercice_id)?.met ?? 5),
      }) as Record<string, unknown>,
  );
  // Un circuit dure ce que disent ses étapes, ses tours et ses repos.
  if (m.circuit) return { exos: [], duree_min: Math.max(1, Math.round(dureeCircuit(m.circuit) / 60)) };
  return { exos, duree_min: m.exercices.length ? dureeModele(m.exercices, params.effort_s_par_serie) : params.duree_min };
}

async function ecrireExercicesModele(db: KvaliaClient, userId: string, modeleId: string, exercices: z.infer<typeof ModeleSeanceEntree>["exercices"]) {
  const { error: errSuppr } = await db.from("modeles_seance_exercices").delete().eq("modele_id", modeleId).eq("user_id", userId);
  if (errSuppr) throw errSuppr;
  if (!exercices.length) return;
  const { error } = await db.from("modeles_seance_exercices").insert(
    exercices.map((e, ordre) => ({
      user_id: userId,
      modele_id: modeleId,
      exercice_id: e.exercice_id,
      ordre,
      series: e.series,
      reps: e.reps,
      repos_s: e.repos_s,
      charge_kg: e.charge_kg ?? null,
    })),
  );
  if (error) throw error;
}

/** Crée une séance perso (nom, type, exercices avec séries / reps / repos / charge). */
export async function creerModeleSeance(db: KvaliaClient, userId: string, brut: ModeleSeanceEntree) {
  const e = validerModele(brut);
  const { data, error } = await db
    .from("modeles_seance")
    .insert({ user_id: userId, nom: e.nom, type: e.type, notes: e.notes ?? null, circuit: e.circuit ?? null })
    .select("id")
    .single();
  if (error) throw error;
  await ecrireExercicesModele(db, userId, data.id, e.exercices);
  return {
    id: data.id,
    nom: e.nom,
    nb_exercices: e.circuit ? e.circuit.etapes.length : e.exercices.length,
    duree_min: e.circuit ? Math.max(1, Math.round(dureeCircuit(e.circuit) / 60)) : dureeModele(e.exercices),
  };
}

/**
 * Modifie une séance perso. Les séances déjà planifiées à partir d'aujourd'hui (non faites) qui viennent de ce
 * modèle sont mises à jour (nom, exercices) ; l'historique ne bouge pas.
 */
export async function modifierModeleSeance(db: KvaliaClient, userId: string, id: string, brut: ModeleSeanceEntree) {
  const e = validerModele(brut);
  const avant = (await chargerModeles(db, userId, [id]))[id];
  if (!avant) throw new Error("Séance perso introuvable.");
  // Dans la semaine type, salle et boxe ne sont pas interchangeables (un jour porte au plus une de chaque).
  if (estSalle(avant.type) !== estSalle(e.type) && (await parametresSport(db, userId)).seances_perso.some((x) => x.modele_id === id))
    throw new Error("Cette séance est dans ta semaine type : retire-la du programme avant de la passer de la salle à la boxe (ou l'inverse).");
  const { error } = await db
    .from("modeles_seance")
    .update({ nom: e.nom, type: e.type, notes: e.notes ?? null, circuit: e.circuit ?? null, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) throw error;
  await ecrireExercicesModele(db, userId, id, e.exercices);
  // Séances à venir tirées de ce modèle : on les rafraîchit.
  const { data: aVenir } = await db.from("seances").select("id").eq("user_id", userId).eq("modele_id", id).eq("etat", "prevue").gte("jour", aujourdhuiIso());
  const modele = (await chargerModeles(db, userId, [id]))[id];
  if (modele && aVenir?.length) {
    const params = await parametresSport(db, userId);
    const { poids } = await poidsActuel(db, userId, params);
    const refs = await refsPour(
      db,
      modele.exercices.map((x) => x.exercice_id),
    );
    for (const se of aVenir) {
      const inst = instancierModele(modele, refs, params);
      await db
        .from("seances")
        .update({ titre: modele.nom, type: modele.type, duree_min: inst.duree_min, notes: modele.notes, circuit: modele.circuit })
        .eq("id", se.id);
      await remplacerExercicesSeance(db, userId, se.id, inst.exos, poids);
    }
  }
  return { id, nom: e.nom, nb_exercices: e.circuit ? e.circuit.etapes.length : e.exercices.length, seances_mises_a_jour: aVenir?.length ?? 0 };
}

/**
 * Supprime une séance perso. Si elle était dans la semaine type du programme, elle en sort : ses séances à venir
 * pas commencées disparaissent, les autres séances ne bougent pas ; un programme créé à la main qui n'a plus
 * aucune séance s'arrête. Le programme est mis à jour avant que la séance perso ne soit supprimée.
 */
export async function supprimerModeleSeance(db: KvaliaClient, userId: string, id: string) {
  const params = await parametresSport(db, userId);
  const prog = await programmeActif(db, userId);
  const restantes = params.seances_perso.filter((x) => x.modele_id !== id);
  if (restantes.length !== params.seances_perso.length) {
    if (prog && !restantes.length && !estHerite(prog)) await arreterProgramme(db, userId);
    else {
      if (prog) {
        const { data: aVenir, error: errLu } = await db
          .from("seances")
          .select("id")
          .eq("user_id", userId)
          .eq("programme_id", prog.id)
          .eq("modele_id", id)
          .in("etat", ["prevue", "sautee"])
          .gte("jour", aujourdhuiIso());
        if (errLu) throw errLu;
        for (const se of aVenir ?? []) await supprimerSeance(db, userId, se.id);
      }
      const modeles = await chargerModeles(
        db,
        userId,
        restantes.map((x) => x.modele_id),
      );
      const cases = restantes.filter((x) => modeles[x.modele_id]);
      // Programme hérité (généré) : ses jours de salle restent ceux de ses séances générées.
      const suite = prog && estHerite(prog) ? { ...params, seances_perso: cases } : reglagesPour(params, cases, modeles, params.semaines, params.mode);
      await enregistrerParametresSport(db, userId, suite);
      if (prog && !estHerite(prog)) {
        const { error: errProg } = await db
          .from("programmes")
          .update({ rythme: { ...((prog.rythme as Record<string, unknown>) ?? {}), seances: cases } })
          .eq("id", prog.id)
          .eq("user_id", userId);
        if (errProg) throw errProg;
      }
    }
  }
  const { error } = await db.from("modeles_seance").delete().eq("id", id).eq("user_id", userId);
  if (error) throw error;
  return { id, supprime: true };
}

async function refsPour(db: KvaliaClient, ids: string[]) {
  if (!ids.length) return new Map<string, Ref>();
  const { data, error } = await db
    .from("exercices_ref")
    .select("*")
    .in("id", [...new Set(ids)]);
  if (error) throw error;
  return new Map(((data ?? []) as Ref[]).map((x) => [x.id, x]));
}

async function remplacerExercicesSeance(db: KvaliaClient, userId: string, seanceId: string, exos: Array<Record<string, unknown>>, poids: number) {
  const { error: errSuppr } = await db.from("exercices_seance").delete().eq("seance_id", seanceId).eq("user_id", userId);
  if (errSuppr) throw errSuppr;
  const lignes = exos.map((e) => {
    const { _met, ...reste } = e;
    return { ...reste, user_id: userId, seance_id: seanceId, kcal: kcalPour(Number(_met), poids, Number(e.duree_s)) };
  });
  if (lignes.length) {
    const { error } = await db.from("exercices_seance").insert(lignes as never);
    if (error) throw error;
  }
}

/**
 * Met une séance perso au planning :
 * - `jour_semaine` (0 = dim. … 6 = sam.) : chaque semaine du programme actif, à partir de `a_partir_de`
 *   (aujourd'hui par défaut) — elle entre dans la semaine type, à la place de la séance du même genre ce jour-là ;
 * - `date` : une seule fois ce jour-là (remplace la séance du même genre, non faite, prévue ce jour ; hors de la
 *   place d'une séance du programme, elle reste hors programme).
 * « Même genre » : la boxe d'un côté, tout le reste (salle) de l'autre — un jour porte au plus une de chaque.
 */
export async function planifierModeleSeance(
  db: KvaliaClient,
  userId: string,
  e: { modele_id: string; jour_semaine?: number; date?: string; a_partir_de?: string },
) {
  const modele = (await chargerModeles(db, userId, [e.modele_id]))[e.modele_id];
  if (!modele) throw new Error("Séance perso introuvable.");
  const params = await parametresSport(db, userId);
  if (e.jour_semaine !== undefined) {
    const prog = await programmeActif(db, userId);
    if (!prog) throw new Error("Pas de programme actif : crée-en un (creer_programme), ou pose la séance à une date.");
    if (estHerite(prog))
      throw new Error(
        "Ton programme actuel a été généré par l'ancienne version : il n'a pas de semaine type à modifier. Crée ton programme avec tes séances (creer_programme), ou pose cette séance à une date.",
      );
    const actuelles = semaineDuProgramme(prog, params);
    const autres = await chargerModeles(
      db,
      userId,
      actuelles.map((x) => x.modele_id),
    );
    const garde = actuelles.filter((x) => x.jour !== e.jour_semaine || (autres[x.modele_id] && estSalle(autres[x.modele_id].type) !== estSalle(modele.type)));
    const r = await modifierProgramme(db, userId, { seances: [...garde, { jour: e.jour_semaine, modele_id: e.modele_id }], a_partir_de: e.a_partir_de });
    return { mode: "chaque_semaine" as const, jour_semaine: e.jour_semaine, nb_seances: r.nb_seances, depuis: r.depuis };
  }
  if (!e.date) throw new Error("Indique un jour de la semaine ou une date.");
  if (e.date < aujourdhuiIso()) throw new Error("On ne planifie pas une séance dans le passé.");
  const { poids } = await poidsActuel(db, userId, params);
  const prog = await programmeActif(db, userId);
  const { data: existantes } = await db.from("seances").select("id, type, etat, programme_id").eq("user_id", userId).eq("jour", e.date);
  const remplacees = (existantes ?? []).filter((x) => estSalle(x.type) === estSalle(modele.type) && x.etat === "prevue");
  const aRemplacer = remplacees.map((x) => x.id);
  // Elle prend la place d'une séance du programme : elle en fait partie (elle se reporte, elle compte dans la file).
  // Posée un jour sans séance du programme, elle reste libre : on peut l'annuler, et elle disparaît si elle n'est pas faite.
  const dansProg = prog && remplacees.some((x) => x.programme_id === prog.id) ? prog : null;
  for (const id of aRemplacer) await supprimerSeance(db, userId, id);
  const inst = instancierModele(
    modele,
    await refsPour(
      db,
      modele.exercices.map((x) => x.exercice_id),
    ),
    params,
  );
  const { data: se, error } = await db
    .from("seances")
    .insert({
      user_id: userId,
      programme_id: dansProg?.id ?? null,
      modele_id: modele.id,
      jour: e.date,
      type: modele.type,
      titre: modele.nom,
      duree_min: inst.duree_min,
      etat: "prevue",
      semaine: dansProg ? Math.floor((new Date(e.date).getTime() - new Date(dansProg.debut).getTime()) / (7 * 86400000)) + 1 : null,
      notes: modele.notes,
      circuit: modele.circuit,
    })
    .select("id")
    .single();
  if (error) throw error;
  await remplacerExercicesSeance(db, userId, se.id, inst.exos, poids);
  return { mode: "une_fois" as const, seance_id: se.id, jour: e.date, remplace: aRemplacer.length };
}

async function supprimerSeance(db: KvaliaClient, userId: string, seanceId: string) {
  const { error: errExos } = await db.from("exercices_seance").delete().eq("seance_id", seanceId).eq("user_id", userId);
  if (errExos) throw errExos;
  const { error } = await db.from("seances").delete().eq("id", seanceId).eq("user_id", userId);
  if (error) throw error;
}

/** Annule une séance hors programme pas encore commencée (séance perso posée une seule fois). */
export async function annulerSeanceLibre(db: KvaliaClient, userId: string, seanceId: string) {
  const { data: se, error } = await db.from("seances").select("id, etat, programme_id, debut_le").eq("id", seanceId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!se) throw new Error("Séance introuvable.");
  if (se.programme_id) throw new Error("Cette séance fait partie du programme : reporte-la plutôt (deplacer_seance).");
  // Une activité ajoutée après coup (ajouter_activite : faite d'emblée, jamais chronométrée, sans exercices) se retire.
  let activite = false;
  if (se.etat === "faite" && !se.debut_le) {
    const { count } = await db.from("exercices_seance").select("id", { count: "exact", head: true }).eq("seance_id", seanceId);
    activite = !count;
  }
  if (se.etat !== "prevue" && !activite) throw new Error("Cette séance est déjà commencée ou faite : elle reste dans l'historique.");
  await supprimerSeance(db, userId, seanceId);
  return { seance_id: seanceId, supprime: true };
}

/**
 * Garde une séance dans « Mes séances » (favori) : ses exercices, séries, reps, repos et charges deviennent une
 * séance perso réutilisable, et la séance y est rattachée. Déjà rattachée → on rend la séance perso existante.
 */
export async function enregistrerSeanceFavorite(db: KvaliaClient, userId: string, seanceId: string, nom?: string) {
  const { data: se, error } = await db.from("seances").select("id, titre, type, modele_id, circuit").eq("id", seanceId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!se) throw new Error("Séance introuvable.");
  const circuit = lireCircuit(se.circuit);
  if (se.modele_id) {
    const existant = (await chargerModeles(db, userId, [se.modele_id]))[se.modele_id];
    if (existant) return { modele_id: existant.id, nom: existant.nom, nb_exercices: existant.exercices.length, deja: true };
  }
  const { data: exos, error: errExos } = await db
    .from("exercices_seance")
    .select("exercice_id, ordre, series, reps, repos_s, charge_kg")
    .eq("seance_id", seanceId)
    .eq("user_id", userId);
  if (errExos) throw errExos;
  if (!exos?.length && !circuit) throw new Error("Cette séance n'a pas d'exercices à garder.");
  const type = ModeleSeanceEntree.shape.type.safeParse(se.type);
  const r = await creerModeleSeance(db, userId, {
    nom: (nom ?? se.titre ?? "Ma séance").trim().slice(0, 60) || "Ma séance",
    type: type.success ? type.data : "full",
    circuit,
    exercices: [...(exos ?? [])]
      .sort((a, b) => a.ordre - b.ordre)
      .map((x) => ({
        exercice_id: x.exercice_id,
        series: Math.min(10, Math.max(1, x.series)),
        reps: x.reps.slice(0, 12),
        repos_s: x.repos_s,
        charge_kg: x.charge_kg === null ? null : Number(x.charge_kg),
      })),
  });
  const { error: errMaj } = await db.from("seances").update({ modele_id: r.id }).eq("id", seanceId).eq("user_id", userId);
  if (errMaj) throw errMaj;
  return { modele_id: r.id, nom: r.nom, nb_exercices: r.nb_exercices, deja: false };
}

// ---------- Programme : une semaine type faite de ses propres séances, répétée N semaines ----------

/** Une case de la semaine type : telle séance perso, tel jour (0 = dimanche … 6 = samedi). */
export const SeanceSemaine = z.object({
  jour: z.number().int().min(0).max(6).describe("0 = dimanche … 6 = samedi"),
  modele_id: z.string().uuid().describe("Séance perso (lister_seances_perso, creer_seance_perso)"),
});
export type SeanceSemaine = z.infer<typeof SeanceSemaine>;

export const ProgrammeEntree = z.object({
  nom: z.string().trim().min(1).max(60).default("Mon programme"),
  semaines: z.number().int().min(1).max(52).default(8).describe("Durée du programme en semaines"),
  seances: z
    .array(SeanceSemaine)
    .min(1)
    .max(14)
    .describe("La semaine type : quelle séance perso quel jour. Un jour porte au plus une séance de salle, plus la boxe."),
  debut: z
    .string()
    .date()
    .optional()
    .describe("Premier jour souhaité (aujourd'hui par défaut). Le programme commence au premier jour de séance à partir de cette date."),
});
export type ProgrammeEntree = z.input<typeof ProgrammeEntree>;

export const ModificationProgramme = z.object({
  nom: z.string().trim().min(1).max(60).optional(),
  semaines: z.number().int().min(1).max(52).optional(),
  seances: z.array(SeanceSemaine).min(1).max(14).optional().describe("La nouvelle semaine type, en entier (elle remplace l'ancienne)"),
  a_partir_de: z.string().date().optional().describe("Jour à partir duquel reposer les séances (aujourd'hui par défaut, jamais avant)"),
});
export type ModificationProgramme = z.input<typeof ModificationProgramme>;

const jourSemaine = (jour: string) => new Date(`${jour}T12:00:00Z`).getUTCDay();

async function programmeActif(db: KvaliaClient, userId: string) {
  const { data, error } = await db.from("programmes").select("id, nom, debut, fin, rythme").eq("user_id", userId).eq("actif", true).maybeSingle();
  if (error) throw error;
  return data;
}

/** Programme d'avant l'ADR 0022 (généré) : il n'a pas de semaine type enregistrée. */
function estHerite(prog: { rythme: unknown }): boolean {
  return !Array.isArray((prog.rythme as { seances?: unknown } | null)?.seances);
}

/** La semaine type d'un programme : celle enregistrée avec lui ; pour un programme hérité, les séances perso des réglages. */
function semaineDuProgramme(prog: { rythme: unknown }, params: ParametresSport): SeanceSemaine[] {
  if (estHerite(prog)) return params.seances_perso;
  const lues = z.array(SeanceSemaine).safeParse((prog.rythme as { seances?: unknown }).seances);
  return lues.success ? lues.data : params.seances_perso;
}

/** Nombre de semaines d'un programme : celui enregistré avec lui, sinon d'après ses dates. */
function semainesDuProgramme(prog: { rythme: unknown; debut: string; fin: string | null }, params: ParametresSport): number {
  const n = (prog.rythme as { semaines?: unknown } | null)?.semaines;
  if (typeof n === "number" && n >= 1) return Math.min(52, Math.round(n));
  if (!prog.fin) return params.semaines;
  const jours = Math.round((new Date(`${prog.fin}T12:00:00Z`).getTime() - new Date(`${prog.debut}T12:00:00Z`).getTime()) / 86400000) + 1;
  return Math.max(1, Math.min(52, Math.round(jours / 7)));
}

/**
 * Vérifie une semaine type : les séances perso existent, pas de doublon, et un jour porte au plus une séance de
 * salle et une de boxe. Rend les cases dans l'ordre de la semaine et les modèles chargés.
 */
async function semaineType(db: KvaliaClient, userId: string, cases: SeanceSemaine[]) {
  const modeles = await chargerModeles(
    db,
    userId,
    cases.map((x) => x.modele_id),
  );
  const vues = new Set<string>();
  const propres: SeanceSemaine[] = [];
  for (const x of [...cases].sort((a, b) => a.jour - b.jour)) {
    const m = modeles[x.modele_id];
    if (!m) throw new Error("Séance perso introuvable : crée-la d'abord (creer_seance_perso).");
    const cle = `${x.jour}|${estSalle(m.type) ? "salle" : "boxe"}`;
    if (vues.has(cle)) throw new Error("Un jour porte au plus une séance de salle (et une de boxe) : choisis-en une seule par jour.");
    vues.add(cle);
    propres.push({ jour: x.jour, modele_id: x.modele_id });
  }
  return { cases: propres, modeles };
}

/** Réglages alignés sur une semaine type : jours de salle et de boxe, rythme, nombre de semaines. */
function reglagesPour(
  base: ParametresSport,
  cases: SeanceSemaine[],
  modeles: Record<string, ModeleSeance>,
  semaines: number,
  mode: ModeSport = "programme",
): ParametresSport {
  const jours = (salle: boolean) => [...new Set(cases.filter((x) => estSalle(modeles[x.modele_id].type) === salle).map((x) => x.jour))].sort((a, b) => a - b);
  const jours_salle = jours(true);
  const jours_boxe = jours(false);
  return ParametresSport.parse({
    ...base,
    mode,
    seances_perso: cases,
    jours_salle,
    jours_boxe,
    rythme: { salle: Math.min(6, jours_salle.length), boxe: Math.min(3, jours_boxe.length) },
    semaines,
  });
}

/**
 * Pose les séances d'un programme de `depuis` (inclus) à la fin : la semaine type, répétée semaine après semaine
 * depuis le début du programme. Les créneaux déjà occupés (`dejaFait` : « jour|salle » ou « jour|boxe ») ne sont pas doublés.
 */
async function poserSeances(
  db: KvaliaClient,
  userId: string,
  prog: { id: string; debut: string },
  params: ParametresSport,
  modeles: Record<string, ModeleSeance>,
  depuis: string,
  dejaFait: Set<string>,
): Promise<{ nb_seances: number; nb_exercices: number }> {
  const refs = await refsPour(
    db,
    Object.values(modeles).flatMap((m) => m.exercices.map((x) => x.exercice_id)),
  );
  const { poids } = await poidsActuel(db, userId, params);
  const seancesAInserer: Array<Record<string, unknown>> = [];
  const exosParSeance: Array<Array<Record<string, unknown>>> = [];
  for (let s = 0; s < params.semaines; s++) {
    for (let j = 0; j < 7; j++) {
      const jour = decalerJour(prog.debut, s * 7 + j);
      if (jour < depuis) continue;
      for (const x of params.seances_perso.filter((c) => c.jour === jourSemaine(jour))) {
        const m = modeles[x.modele_id];
        if (!m || dejaFait.has(`${jour}|${estSalle(m.type) ? "salle" : "boxe"}`)) continue;
        const inst = instancierModele(m, refs, params);
        seancesAInserer.push({
          user_id: userId,
          programme_id: prog.id,
          modele_id: m.id,
          jour,
          type: m.type,
          titre: m.nom,
          duree_min: inst.duree_min,
          etat: "prevue",
          semaine: s + 1,
          notes: m.notes,
          circuit: m.circuit,
        });
        exosParSeance.push(inst.exos);
      }
    }
  }
  if (!seancesAInserer.length) return { nb_seances: 0, nb_exercices: 0 };
  const { data: seances, error: errSeances } = await db
    .from("seances")
    .insert(seancesAInserer as never)
    .select("id");
  if (errSeances) throw errSeances;
  const lignes: Array<Record<string, unknown>> = [];
  (seances ?? []).forEach((se, i) => {
    for (const e of exosParSeance[i] ?? []) {
      const { _met, ...reste } = e;
      lignes.push({ ...reste, user_id: userId, seance_id: se.id, kcal: kcalPour(Number(_met), poids, Number(e.duree_s)) });
    }
  });
  for (let i = 0; i < lignes.length; i += 200) {
    const { error } = await db.from("exercices_seance").insert(lignes.slice(i, i + 200) as never);
    if (error) throw error;
  }
  return { nb_seances: seances?.length ?? 0, nb_exercices: lignes.length };
}

/**
 * Crée un programme à partir de ses propres séances et le rend actif : la semaine type est répétée `semaines` fois
 * à partir du premier jour de séance. L'ancien programme actif s'arrête la veille : ses séances non faites à partir
 * de ce jour sont remplacées, avant il continue ; les séances faites restent dans l'historique et ne sont pas doublées.
 */
export async function creerProgramme(db: KvaliaClient, userId: string, brut: ProgrammeEntree) {
  const e = ProgrammeEntree.parse(brut);
  const auj = aujourdhuiIso();
  if (e.debut && e.debut < auj) throw new Error("Un programme ne commence pas dans le passé.");
  const { cases, modeles } = await semaineType(db, userId, e.seances);
  const params = reglagesPour(await parametresSport(db, userId), cases, modeles, e.semaines);
  const debut = premierJourSeance(params, e.debut ?? auj);
  const fin = decalerJour(debut, e.semaines * 7 - 1);

  const { data: anciens } = await db.from("programmes").select("id, debut, fin").eq("user_id", userId).eq("actif", true);
  for (const a of anciens ?? []) {
    const { error: errSuppr } = await db.from("seances").delete().eq("programme_id", a.id).in("etat", ["prevue", "sautee", "en_cours"]).gte("jour", debut);
    if (errSuppr) throw errSuppr;
    const veille = decalerJour(debut, -1);
    const patch: { actif: boolean; fin?: string } = { actif: false };
    if (a.debut <= veille && (!a.fin || a.fin > veille)) patch.fin = veille;
    const { error: errMaj } = await db.from("programmes").update(patch).eq("id", a.id);
    if (errMaj) throw errMaj;
  }
  const { data: faites } = await db
    .from("seances")
    .select("jour, type")
    .eq("user_id", userId)
    .in("etat", ["faite", "en_cours"])
    .gte("jour", debut)
    .lte("jour", fin);
  const dejaFait = new Set((faites ?? []).map((x) => `${x.jour}|${estSalle(x.type) ? "salle" : "boxe"}`));

  const { data: prog, error } = await db
    .from("programmes")
    .insert({
      user_id: userId,
      nom: e.nom,
      debut,
      fin,
      rythme: { semaines: e.semaines, seances: cases },
      materiel: params.materiel,
      actif: true,
      genere_par: "manuel",
    })
    .select("id")
    .single();
  if (error) throw error;
  const r = await poserSeances(db, userId, { id: prog.id, debut }, params, modeles, debut, dejaFait);
  await enregistrerParametresSport(db, userId, params);
  return { programme_id: prog.id, nom: e.nom, debut, fin, ...r };
}

/**
 * Modifie le programme actif sans en créer un nouveau : nom, nombre de semaines (la fin suit), semaine type.
 * Les séances ne sont reposées que si la semaine type ou la durée changent vraiment : alors celles qui ne sont pas
 * démarrées à partir de `a_partir_de` (aujourd'hui par défaut, jamais avant) sont reposées, faites et en cours ne
 * bougent pas. Changer seulement le nom ne touche à aucune séance.
 * Programme hérité (généré avant l'ADR 0022) : lui donner une semaine type remplace ses séances générées à venir.
 */
export async function modifierProgramme(db: KvaliaClient, userId: string, brut: ModificationProgramme) {
  const m = ModificationProgramme.parse(brut);
  const prog = await programmeActif(db, userId);
  if (!prog) throw new Error("Pas de programme actif à modifier : crée-en un (creer_programme).");
  const base = await parametresSport(db, userId);
  const herite = estHerite(prog);
  const nom = m.nom ?? prog.nom;
  const semainesAvant = semainesDuProgramme(prog, base);
  const semaines = m.semaines ?? semainesAvant;
  const casesAvant = herite ? null : semaineDuProgramme(prog, base);
  const auj = aujourdhuiIso();
  const depuis = m.a_partir_de && m.a_partir_de > auj ? m.a_partir_de : auj;

  if (!m.seances && herite) {
    if (m.semaines !== undefined && m.semaines !== semainesAvant)
      throw new Error(
        "Ce programme a été généré par l'ancienne version : pour changer sa durée, donne aussi sa semaine type (seances) — ses séances générées à venir seront remplacées par les tiennes.",
      );
    const { error } = await db.from("programmes").update({ nom }).eq("id", prog.id).eq("user_id", userId);
    if (error) throw error;
    return { programme_id: prog.id, nom, depuis, fin: prog.fin ?? decalerJour(prog.debut, semainesAvant * 7 - 1), nb_seances: 0 };
  }
  const demandees = m.seances ?? casesAvant ?? [];
  if (!demandees.length) throw new Error("Ce programme n'a pas de semaine type : indique ses séances (seances), jour par jour.");
  const { cases, modeles } = await semaineType(db, userId, demandees);
  const memeSemaine = casesAvant !== null && JSON.stringify(cases) === JSON.stringify((await semaineType(db, userId, casesAvant)).cases);
  if (memeSemaine && semaines === semainesAvant) {
    // Rien ne change dans le planning : on ne touche pas aux séances (reports, remplacements, exercices reprogrammés).
    const { error } = await db.from("programmes").update({ nom }).eq("id", prog.id).eq("user_id", userId);
    if (error) throw error;
    return { programme_id: prog.id, nom, depuis, fin: prog.fin ?? decalerJour(prog.debut, semaines * 7 - 1), nb_seances: 0 };
  }

  const params = reglagesPour(base, cases, modeles, semaines);
  const fin = decalerJour(prog.debut, semaines * 7 - 1);
  const { error: errSuppr } = await db
    .from("seances")
    .delete()
    .eq("user_id", userId)
    .eq("programme_id", prog.id)
    .in("etat", ["prevue", "sautee"])
    .gte("jour", depuis);
  if (errSuppr) throw errSuppr;
  const { data: restantes } = await db.from("seances").select("jour, type").eq("user_id", userId).gte("jour", depuis).in("etat", ["faite", "en_cours"]);
  const dejaFait = new Set((restantes ?? []).map((x) => `${x.jour}|${estSalle(x.type) ? "salle" : "boxe"}`));
  const r = await poserSeances(db, userId, { id: prog.id, debut: prog.debut }, params, modeles, depuis, dejaFait);

  await enregistrerParametresSport(db, userId, params);
  const { error: errProg } = await db
    .from("programmes")
    .update({ nom, fin, rythme: { ...((prog.rythme as Record<string, unknown>) ?? {}), semaines, seances: cases } })
    .eq("id", prog.id)
    .eq("user_id", userId);
  if (errProg) throw errProg;
  return { programme_id: prog.id, nom, depuis, fin, nb_seances: r.nb_seances };
}

/** Le programme en cours, sa semaine type (avec le nom des séances) et son avancement ; `null` s'il n'y en a pas. */
export async function programmeActifDetail(db: KvaliaClient, userId: string) {
  const prog = await programmeActif(db, userId);
  if (!prog) return null;
  const params = await parametresSport(db, userId);
  const semaine = semaineDuProgramme(prog, params);
  const modeles = await chargerModeles(
    db,
    userId,
    semaine.map((x) => x.modele_id),
  );
  const { data: seances, error } = await db.from("seances").select("etat, jour").eq("user_id", userId).eq("programme_id", prog.id).limit(1000);
  if (error) throw error;
  const auj = aujourdhuiIso();
  return {
    id: prog.id,
    nom: prog.nom,
    debut: prog.debut,
    fin: prog.fin,
    semaines: semainesDuProgramme(prog, params),
    /** Faux pour un programme généré par l'ancienne version : ses séances ne viennent pas d'une semaine type. */
    manuel: !estHerite(prog),
    semaine_type: semaine.filter((x) => modeles[x.modele_id]).map((x) => ({ ...x, nom: modeles[x.modele_id].nom, type: modeles[x.modele_id].type as string })),
    seances: {
      total: seances?.length ?? 0,
      faites: (seances ?? []).filter((x) => x.etat === "faite").length,
      a_venir: (seances ?? []).filter((x) => x.etat === "prevue" && x.jour >= auj).length,
    },
  };
}

/**
 * Arrête le programme actif : ses séances à venir pas commencées disparaissent, la semaine type est vidée ;
 * les séances faites restent dans l'historique. Sans programme actif, ne fait rien.
 */
export async function arreterProgramme(db: KvaliaClient, userId: string) {
  const prog = await programmeActif(db, userId);
  if (!prog) return { programme_id: null as string | null, seances_supprimees: 0 };
  const auj = aujourdhuiIso();
  const { data: aVenir, error } = await db
    .from("seances")
    .select("id")
    .eq("programme_id", prog.id)
    .eq("user_id", userId)
    .in("etat", ["prevue", "sautee"])
    .gte("jour", auj);
  if (error) throw error;
  for (const se of aVenir ?? []) await supprimerSeance(db, userId, se.id);
  const veille = decalerJour(auj, -1);
  const patch: { actif: boolean; fin?: string } = { actif: false };
  if (prog.debut <= veille && (!prog.fin || prog.fin > veille)) patch.fin = veille;
  const { error: errMaj } = await db.from("programmes").update(patch).eq("id", prog.id).eq("user_id", userId);
  if (errMaj) throw errMaj;
  const params = await parametresSport(db, userId);
  await enregistrerParametresSport(db, userId, { ...params, seances_perso: [] });
  return { programme_id: prog.id as string | null, seances_supprimees: aVenir?.length ?? 0 };
}

// ---------- Remise à zéro (outil de test temporaire, à retirer en v1) ----------

/**
 * Remet l'app Sport à zéro pour l'utilisateur : programmes, séances (et leurs exercices), séances perso,
 * réglages et onboarding Sport. Les pesées et la nutrition ne sont pas touchées. Irréversible.
 * TEMPORAIRE : sert aux tests de la v0 ; à retirer quand la v1 est validée.
 */
export async function reinitialiserSport(db: KvaliaClient, userId: string) {
  const compter = async (table: "seances" | "programmes" | "modeles_seance" | "defis") => {
    const { count } = await db.from(table).select("id", { count: "exact", head: true }).eq("user_id", userId);
    return count ?? 0;
  };
  const avant = {
    seances: await compter("seances"),
    programmes: await compter("programmes"),
    seances_perso: await compter("modeles_seance"),
    defis: await compter("defis"),
  };
  for (const table of ["defis_suivi", "defis", "exercices_seance", "seances", "programmes", "modeles_seance_exercices", "modeles_seance"] as const) {
    const { error } = await db.from(table).delete().eq("user_id", userId);
    if (error) throw error;
  }
  const { data: profil } = await db.from("profils").select("reglages").eq("id", userId).maybeSingle();
  const { sport: _sport, ...reste } = (profil?.reglages as Record<string, unknown> | null) ?? {};
  const { error } = await db
    .from("profils")
    .update({ reglages: reste as never })
    .eq("id", userId);
  if (error) throw error;
  return { supprime: avant };
}

// ---------- Suivi d'une séance ----------
/**
 * Ordre d'affichage des séances d'un même jour : salle avant boxe, puis ordre de création.
 * (Les séances d'un programme sont insérées dans le même lot : created_at ne suffit pas à les départager.)
 */
export function trierSeancesDuJour<T extends { type: string; created_at?: string | null }>(seances: T[]): T[] {
  const rang = (t: string) => (t === "boxe" ? 1 : 0);
  return [...seances].sort((a, b) => rang(a.type) - rang(b.type) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
}

/** Séance « principale » d'un jour : la première pas encore faite, sinon la première. */
export function seancePrincipale<T extends { etat: string }>(seances: T[]): T | null {
  return seances.find((s) => s.etat !== "faite") ?? seances[0] ?? null;
}

/** Toutes les séances d'un jour (souvent une, parfois deux : salle + boxe), exercices triés. */
export async function seancesDuJour(db: KvaliaClient, userId: string, jour: string) {
  const { data, error } = await db
    .from("seances")
    .select("*, exercices_seance(*, exercices_ref!exercices_seance_exercice_id_fkey(id, nom, partie_corps, muscles, equipement, image_url, video_url, met))")
    .eq("user_id", userId)
    .eq("jour", jour)
    .order("created_at");
  if (error) throw error;
  return trierSeancesDuJour(data ?? []).map((s) => ({ ...s, exercices_seance: [...(s.exercices_seance ?? [])].sort((a, b) => a.ordre - b.ordre) }));
}

/** Compatibilité : la séance principale du jour. */
export async function seanceDuJour(db: KvaliaClient, userId: string, jour: string) {
  return seancePrincipale(await seancesDuJour(db, userId, jour));
}

async function recalculerSeance(db: KvaliaClient, seanceId: string) {
  const { data: exos } = await db.from("exercices_seance").select("fait, kcal").eq("seance_id", seanceId);
  const kcal = (exos ?? []).filter((e) => e.fait).reduce((a, e) => a + Number(e.kcal ?? 0), 0);
  await db.from("seances").update({ kcal }).eq("id", seanceId);
  return kcal;
}

export async function cocherExercice(db: KvaliaClient, userId: string, exerciceSeanceId: string, fait: boolean) {
  if (fait) {
    // Cocher démarre la séance : seulement le jour prévu.
    const { data: avant, error: errAvant } = await db
      .from("exercices_seance")
      .select("id, seances!inner(jour, etat)")
      .eq("id", exerciceSeanceId)
      .eq("user_id", userId)
      .single();
    if (errAvant) throw errAvant;
    exigerJourJ(avant.seances as unknown as { jour: string; etat: string });
  }
  const { data: exo, error } = await db
    .from("exercices_seance")
    .update({ fait, fait_le: fait ? new Date().toISOString() : null })
    .eq("id", exerciceSeanceId)
    .eq("user_id", userId)
    .select("seance_id")
    .single();
  if (error) throw error;
  // premier exercice coché = début de séance ; plus rien de coché = retour à « prévue »
  const { data: se } = await db.from("seances").select("debut_le, etat").eq("id", exo.seance_id).single();
  const kcal = await recalculerSeance(db, exo.seance_id);
  if (se && se.etat !== "faite") {
    const { count } = await db.from("exercices_seance").select("id", { count: "exact", head: true }).eq("seance_id", exo.seance_id).eq("fait", true);
    if ((count ?? 0) > 0 && !se.debut_le) await db.from("seances").update({ debut_le: new Date().toISOString(), etat: "en_cours" }).eq("id", exo.seance_id);
    else if ((count ?? 0) === 0 && se.etat === "en_cours") await db.from("seances").update({ debut_le: null, etat: "prevue" }).eq("id", exo.seance_id);
  }
  return { seance_id: exo.seance_id, kcal };
}

export type ExoRate = { exercice_seance_id: string; exercice_id: string; reprogramme: { seance_id: string; jour: string; titre: string | null } | null };

/**
 * Termine une séance : les exercices restants sont comptés comme faits, sauf ceux déclarés `rates`, qui sont
 * reprogrammés en fin de la prochaine séance prévue du programme (même prescription, même charge).
 * Durée réelle = chrono (pauses déduites) si la séance a démarré il y a moins de 4 h, sinon la durée prévue.
 */
export async function terminerSeance(db: KvaliaClient, userId: string, seanceId: string, ressenti?: number, notes?: string, rates: string[] = []) {
  const params = await parametresSport(db, userId);
  const { poids } = await poidsActuel(db, userId, params);
  const { data: se, error } = await db
    .from("seances")
    .select("*, exercices_seance(id, exercice_id, fait, kcal, duree_s, series, reps, repos_s, charge_kg, ordre, realise)")
    .eq("id", seanceId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  exigerJourJ(se);
  const exos = se.exercices_seance ?? [];
  const maintenant = new Date();
  const chronoMin = se.debut_le ? chronoSecondes({ ...se, faite_le: null }, maintenant) / 60 : null;
  const dureeReelleMin = chronoMin !== null && chronoMin <= 240 ? Math.max(5, Math.round(chronoMin)) : (se.duree_min ?? params.duree_min);
  const ratesSet = new Set(rates);
  const ratesSortie: ExoRate[] = [];
  let kcal: number;
  if (exos.length === 0) {
    // boxe / cardio : MET de la séance × durée réelle
    kcal = kcalPour(MET_SEANCE[se.type] ?? 5, poids, dureeReelleMin * 60);
  } else {
    // « terminer » sans tout cocher = le reste est compté comme fait, sauf les exercices déclarés ratés
    const nonFaits = exos.filter((e) => !e.fait && !ratesSet.has(e.id)).map((e) => e.id);
    if (nonFaits.length) await db.from("exercices_seance").update({ fait: true, fait_le: maintenant.toISOString() }).in("id", nonFaits);
    for (const e of exos.filter((x) => !x.fait && ratesSet.has(x.id))) {
      const reprogramme = await reprogrammerExercice(db, userId, se, e);
      const realise: Realise = { ...((e.realise as Realise | null) ?? {}), rate: true, reprogramme };
      await db.from("exercices_seance").update({ realise }).eq("id", e.id);
      ratesSortie.push({ exercice_seance_id: e.id, exercice_id: e.exercice_id, reprogramme });
    }
    kcal = exos.filter((e) => !ratesSet.has(e.id) || e.fait).reduce((a, e) => a + Number(e.kcal ?? 0), 0);
  }
  const { error: errMaj } = await db
    .from("seances")
    .update({
      etat: "faite",
      faite_le: maintenant.toISOString(),
      kcal,
      duree_min: dureeReelleMin,
      ressenti: ressenti ?? null,
      notes: notes ?? se.notes,
      pause_le: null,
    })
    .eq("id", seanceId);
  if (errMaj) throw errMaj;
  return { seance_id: seanceId, kcal, duree_min: dureeReelleMin, poids_utilise: poids, rates: ratesSortie };
}

/** Ajoute un exercice raté à la fin de la prochaine séance prévue du même programme (salle d'abord). */
async function reprogrammerExercice(
  db: KvaliaClient,
  userId: string,
  se: { id: string; jour: string; programme_id: string | null; type: string },
  e: { exercice_id: string; series: number; reps: string; repos_s: number; duree_s: number | null; kcal: number | null; charge_kg: number | null },
): Promise<ExoRate["reprogramme"]> {
  let q = db.from("seances").select("id, jour, titre, type").eq("user_id", userId).eq("etat", "prevue").gt("jour", se.jour);
  if (se.programme_id) q = q.eq("programme_id", se.programme_id);
  const { data: suivantes, error } = await q.order("jour").limit(10);
  if (error) throw error;
  const cible = (suivantes ?? []).find((x) => x.type !== "boxe");
  if (!cible) return null;
  const { data: lignes } = await db.from("exercices_seance").select("ordre").eq("seance_id", cible.id);
  const ordre = Math.max(-1, ...(lignes ?? []).map((l) => l.ordre)) + 1;
  const { error: errIns } = await db.from("exercices_seance").insert({
    user_id: userId,
    seance_id: cible.id,
    exercice_id: e.exercice_id,
    ordre,
    series: e.series,
    reps: e.reps,
    repos_s: e.repos_s,
    duree_s: e.duree_s,
    kcal: e.kcal,
    charge_kg: e.charge_kg,
  });
  if (errIns) throw errIns;
  return { seance_id: cible.id, jour: cible.jour, titre: cible.titre };
}

// ---------- Séance en direct : chrono, pause, séries ----------

/**
 * Une séance ne se démarre que le jour prévu (jour calendaire de l'utilisateur). Une séance déjà en cours
 * (démarrée le jour J, finie après minuit) ou faite n'est pas concernée.
 */
export function peutDemarrer(se: { jour: string; etat: string }, aujourdhui = aujourdhuiIso()): boolean {
  return se.etat === "en_cours" || se.etat === "faite" || se.jour === aujourdhui;
}

function exigerJourJ(se: { jour: string; etat: string }) {
  if (!peutDemarrer(se)) {
    const date = new Date(se.jour + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
    throw new Error(`Cette séance est prévue le ${date} : elle ne peut être démarrée que ce jour-là.`);
  }
}

/**
 * Secondes de séance au chrono : depuis le départ, pauses déduites ; figé pendant une pause et à la fin.
 * Pure : l'app l'appelle chaque seconde côté client, l'agent pour dire « tu en es à 31 min ».
 */
export function chronoSecondes(
  s: { debut_le: string | null; pause_le?: string | null; pause_cumul_s?: number | null; faite_le?: string | null },
  maintenant: Date = new Date(),
): number {
  if (!s.debut_le) return 0;
  const fin = s.faite_le ? new Date(s.faite_le) : s.pause_le ? new Date(s.pause_le) : maintenant;
  return Math.max(0, Math.floor((fin.getTime() - new Date(s.debut_le).getTime()) / 1000) - Number(s.pause_cumul_s ?? 0));
}

/** Séries faites d'un exercice : toutes s'il est coché, sinon celles validées une à une. */
export function seriesFaites(e: { fait: boolean; series: number; realise?: unknown }): number {
  if (e.fait) return e.series;
  return Math.min(e.series, ((e.realise as Realise | null)?.series ?? []).length);
}

/** L'exercice en cours d'une séance démarrée : le premier pas encore fait (ni déclaré raté). */
export function exerciceEnCours<T extends { fait: boolean; realise?: unknown }>(exos: T[], etat: string): T | null {
  if (etat !== "en_cours") return null;
  return exos.find((e) => !e.fait && !(e.realise as Realise | null)?.rate) ?? null;
}

/** Reps d'une prescription (« 8 », « 8-10 » → 8, « 30s » → 0 : pas de volume pour le gainage). */
export function repsPrescrites(reps: string): number {
  const t = reps.trim();
  if (/^\d+\s*(s|sec|min)\b/i.test(t)) return 0;
  const m = /^(\d+)/.exec(t);
  return m ? Number(m[1]) : 0;
}

/** Volume soulevé (kg) : séries validées (reps × charge) ou, à défaut, séries × reps prescrites × charge notée. */
export function volumeSeance(exos: Array<{ fait: boolean; series: number; reps: string; charge_kg: number | null; realise?: unknown }>): number {
  let v = 0;
  for (const e of exos) {
    const series = (e.realise as Realise | null)?.series ?? [];
    if (series.length) for (const x of series) v += Number(x.reps ?? repsPrescrites(e.reps)) * Number(x.charge_kg ?? e.charge_kg ?? 0);
    else if (e.fait) v += e.series * repsPrescrites(e.reps) * Number(e.charge_kg ?? 0);
  }
  return Math.round(v);
}

/** Défi de la semaine : toutes les séances de salle prévues cette semaine (lun.–dim.), combien sont faites. */
export function defiSemaine(seances: Array<{ type: string; etat: string }>): { total: number; faites: number; releve: boolean } {
  const salle = seances.filter((s) => s.type !== "boxe");
  const faites = salle.filter((s) => s.etat === "faite").length;
  return { total: salle.length, faites, releve: salle.length > 0 && faites === salle.length };
}

/** « Démarrer la séance » : lance le chrono (sans rien cocher). Sans effet si elle tourne déjà ou est faite. */
export async function demarrerSeance(db: KvaliaClient, userId: string, seanceId: string) {
  const { data: se, error } = await db.from("seances").select("id, jour, etat, debut_le").eq("id", seanceId).eq("user_id", userId).single();
  if (error) throw error;
  if (se.etat === "faite" || se.debut_le) return { seance_id: se.id, etat: se.etat, debut_le: se.debut_le };
  exigerJourJ(se);
  const debut_le = new Date().toISOString();
  const { error: errMaj } = await db.from("seances").update({ etat: "en_cours", debut_le, pause_le: null, pause_cumul_s: 0 }).eq("id", seanceId);
  if (errMaj) throw errMaj;
  return { seance_id: se.id, etat: "en_cours" as const, debut_le };
}

/** Met le chrono en pause ou le relance (le temps de pause est déduit de la durée réelle). */
export async function chronoSeance(db: KvaliaClient, userId: string, seanceId: string, action: "pause" | "reprendre") {
  const { data: se, error } = await db.from("seances").select("id, etat, debut_le, pause_le, pause_cumul_s").eq("id", seanceId).eq("user_id", userId).single();
  if (error) throw error;
  if (se.etat !== "en_cours" || !se.debut_le) throw new Error("La séance n’est pas en cours.");
  const maintenant = new Date();
  let patch: { pause_le: string | null; pause_cumul_s?: number } = { pause_le: se.pause_le };
  if (action === "pause" && !se.pause_le) patch = { pause_le: maintenant.toISOString() };
  if (action === "reprendre" && se.pause_le)
    patch = {
      pause_le: null,
      pause_cumul_s: Number(se.pause_cumul_s ?? 0) + Math.max(0, Math.round((maintenant.getTime() - new Date(se.pause_le).getTime()) / 1000)),
    };
  const { error: errMaj } = await db.from("seances").update(patch).eq("id", seanceId);
  if (errMaj) throw errMaj;
  const ligne = { ...se, ...patch };
  return { seance_id: se.id, en_pause: !!ligne.pause_le, chrono_s: chronoSecondes(ligne, maintenant) };
}

/**
 * Valide la série suivante d'un exercice (reps et charge réellement faites, sinon la prescription).
 * La première série démarre la séance ; la dernière coche l'exercice (kcal recalculées).
 */
export async function validerSerie(db: KvaliaClient, userId: string, exerciceSeanceId: string, maj: { reps?: number | null; charge_kg?: number | null } = {}) {
  const { data: e, error } = await db
    .from("exercices_seance")
    .select("id, seance_id, series, reps, charge_kg, fait, realise, seances!inner(jour, etat)")
    .eq("id", exerciceSeanceId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  exigerJourJ(e.seances as unknown as { jour: string; etat: string });
  const realise: Realise = { ...((e.realise as Realise | null) ?? {}) };
  const series = [...(realise.series ?? [])];
  if (!e.fait && series.length < e.series) {
    const charge = maj.charge_kg !== undefined ? maj.charge_kg : e.charge_kg === null ? null : Number(e.charge_kg);
    series.push({ reps: maj.reps ?? (repsPrescrites(e.reps) || null), charge_kg: charge ?? null, le: new Date().toISOString() });
    realise.series = series;
    const patch: { realise: Realise; charge_kg?: number | null } = { realise };
    if (maj.charge_kg !== undefined) patch.charge_kg = maj.charge_kg;
    const { error: errMaj } = await db.from("exercices_seance").update(patch).eq("id", e.id);
    if (errMaj) throw errMaj;
  }
  await demarrerSeance(db, userId, e.seance_id);
  const termine = e.fait || series.length >= e.series;
  let kcal: number | null = null;
  if (termine && !e.fait) kcal = (await cocherExercice(db, userId, e.id, true)).kcal;
  return { seance_id: e.seance_id, series_faites: Math.min(series.length, e.series), series: e.series, exercice_fait: termine, kcal };
}

// ---------- Charges (kg) et historique par exercice ----------
export type SerieFaite = { reps: number | null; charge_kg: number | null; le: string };
export type Realise = {
  reps_faites?: number;
  note?: string;
  /** Séries validées une à une pendant la séance. */
  series?: SerieFaite[];
  /** Déclaré raté à la fin de la séance (non compté), et où il a été reprogrammé. */
  rate?: boolean;
  reprogramme?: { seance_id: string; jour: string; titre: string | null } | null;
};

/** Note la charge soulevée (et éventuellement les reps réalisées) sur un exercice d'une séance. */
export async function noterCharge(
  db: KvaliaClient,
  userId: string,
  exerciceSeanceId: string,
  maj: { charge_kg?: number | null; reps_faites?: number | null; note?: string | null },
) {
  const { data: ligne, error } = await db
    .from("exercices_seance")
    .select("id, realise, exercice_id, seance_id")
    .eq("id", exerciceSeanceId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  const realise: Realise = { ...((ligne.realise as Realise | null) ?? {}) };
  if (maj.reps_faites !== undefined) {
    if (maj.reps_faites === null) delete realise.reps_faites;
    else realise.reps_faites = maj.reps_faites;
  }
  if (maj.note !== undefined) {
    if (maj.note === null || maj.note === "") delete realise.note;
    else realise.note = maj.note;
  }
  const patch: { realise: Realise; charge_kg?: number | null } = { realise };
  if (maj.charge_kg !== undefined) patch.charge_kg = maj.charge_kg;
  const { error: errMaj } = await db.from("exercices_seance").update(patch).eq("id", exerciceSeanceId);
  if (errMaj) throw errMaj;
  return { id: ligne.id, exercice_id: ligne.exercice_id, seance_id: ligne.seance_id, charge_kg: maj.charge_kg ?? null, realise };
}

/** Les charges notées sur un exercice, de la plus récente à la plus ancienne (pour la fiche et les graphes). */
export async function historiqueCharge(db: KvaliaClient, userId: string, exerciceId: string, limite = 12) {
  const { data, error } = await db
    .from("exercices_seance")
    .select("id, charge_kg, series, reps, fait, realise, seance_id, seances!inner(jour, etat, titre)")
    .eq("user_id", userId)
    .eq("exercice_id", exerciceId)
    .not("charge_kg", "is", null);
  if (error) throw error;
  type L = { jour: string; etat: string; titre: string | null };
  return (data ?? [])
    .map((x) => ({
      id: x.id,
      seance_id: x.seance_id,
      charge_kg: Number(x.charge_kg),
      series: x.series,
      reps: x.reps,
      fait: x.fait,
      reps_faites: (x.realise as Realise | null)?.reps_faites ?? null,
      jour: (x.seances as unknown as L).jour,
      titre: (x.seances as unknown as L).titre,
    }))
    .sort((a, b) => (a.jour < b.jour ? 1 : -1))
    .slice(0, limite);
}

/** Dernière charge notée pour chaque exercice d'une liste (pré-remplissage de la séance). */
export async function dernieresCharges(db: KvaliaClient, userId: string, exerciceIds: string[], avantSeanceId?: string) {
  if (exerciceIds.length === 0) return {} as Record<string, { charge_kg: number; jour: string }>;
  const { data } = await db
    .from("exercices_seance")
    .select("exercice_id, charge_kg, seance_id, seances!inner(jour)")
    .eq("user_id", userId)
    .in("exercice_id", exerciceIds)
    .not("charge_kg", "is", null);
  const res: Record<string, { charge_kg: number; jour: string }> = {};
  for (const x of data ?? []) {
    if (avantSeanceId && x.seance_id === avantSeanceId) continue;
    const jour = (x.seances as unknown as { jour: string }).jour;
    if (!res[x.exercice_id] || res[x.exercice_id].jour < jour) res[x.exercice_id] = { charge_kg: Number(x.charge_kg), jour };
  }
  return res;
}

// ---------- Remplacer un exercice ----------
export type Equivalent = Pick<
  Ref,
  "id" | "nom" | "nom_fr" | "partie_corps" | "muscles" | "muscles_secondaires" | "equipement" | "difficulte" | "compose" | "image_url" | "video_url" | "gif_url"
> & { score: number; raison: string };

/**
 * Propose des exercices équivalents : même partie du corps et muscles proches, matériel disponible,
 * en privilégiant même nature (polyarticulaire ou non) et niveau. `exclure` = déjà dans la séance.
 */
export async function equivalents(db: KvaliaClient, exerciceId: string, materiel: string[], exclure: string[] = [], limite = 8): Promise<Equivalent[]> {
  const { data: orig, error } = await db.from("exercices_ref").select("*").eq("id", exerciceId).single();
  if (error) throw error;
  const cible = (orig.muscles[0] ?? "").toLowerCase();
  const famille = new Set([...orig.muscles, ...orig.muscles_secondaires].map((m) => m.toLowerCase()));
  const { data: cands } = await db
    .from("exercices_ref")
    .select("id, nom, nom_fr, partie_corps, muscles, muscles_secondaires, equipement, difficulte, compose, image_url, video_url, gif_url")
    .eq("source", SOURCE_EXERCICES)
    .limit(3000)
    .neq("id", exerciceId)
    .in("equipement", materiel.length ? materiel : (MATERIEL_CONNU as unknown as string[]));
  const interdits = new Set(exclure);
  const out: Equivalent[] = [];
  for (const c of cands ?? []) {
    if (interdits.has(c.id) || STRETCH.test(c.nom)) continue;
    const m = c.muscles.map((x) => x.toLowerCase());
    const s = c.muscles_secondaires.map((x) => x.toLowerCase());
    let score = 0;
    const raisons: string[] = [];
    if (cible && m.some((x) => x.includes(cible) || cible.includes(x))) {
      score += 6;
      raisons.push("même muscle cible");
    } else if (cible && s.some((x) => x.includes(cible))) {
      score += 3;
      raisons.push("muscle cible en secondaire");
    } else continue; // sans muscle commun, ce n'est pas un équivalent
    if (c.partie_corps !== orig.partie_corps && score < 6) continue;
    score += Math.min([...m, ...s].filter((x) => famille.has(x)).length, 3);
    if (c.partie_corps === orig.partie_corps) score += 1;
    if (c.compose === orig.compose) {
      score += 2;
      raisons.push(orig.compose ? "polyarticulaire" : "isolation");
    } else score -= 1;
    if (c.equipement === orig.equipement) score += 1;
    else raisons.push(LIBELLES.materiel[c.equipement ?? ""] ?? c.equipement ?? "");
    score -= Math.abs((RANG_NIVEAU[c.difficulte ?? "beginner"] ?? 0) - (RANG_NIVEAU[orig.difficulte ?? "beginner"] ?? 0));
    // Simple et efficace : les classiques remontent, les farfelus descendent.
    const genre = simplicite(c.nom);
    if (genre === "classique") {
      score += 3;
      raisons.unshift("classique");
    } else if (genre === "farfelu") score -= 3;
    if (score >= 5) out.push({ ...c, score, raison: raisons.filter(Boolean).join(" · ") });
  }
  out.sort((a, b) => b.score - a.score || a.nom.localeCompare(b.nom));
  return out.slice(0, limite);
}

export type PorteeRemplacement = "seance" | "programme";

/**
 * Remplace un exercice par un autre : dans cette séance seulement, ou dans toutes les séances à venir du
 * programme qui contiennent le même exercice (non faites). Les kcal sont recalculées avec le MET du nouvel exercice.
 */
export async function remplacerExercice(db: KvaliaClient, userId: string, exerciceSeanceId: string, nouvelExerciceId: string, portee: PorteeRemplacement) {
  const { data: ligne, error } = await db
    .from("exercices_seance")
    .select("id, exercice_id, substitut_de, seance_id, duree_s, seances!inner(jour, programme_id)")
    .eq("id", exerciceSeanceId)
    .eq("user_id", userId)
    .single();
  if (error) throw error;
  const { data: nouveau, error: errRef } = await db.from("exercices_ref").select("id, nom, met").eq("id", nouvelExerciceId).single();
  if (errRef) throw errRef;
  const params = await parametresSport(db, userId);
  const { poids } = await poidsActuel(db, userId, params);
  const ancien = ligne.exercice_id;
  const origine = ligne.substitut_de ?? ancien;
  const se = ligne.seances as unknown as { jour: string; programme_id: string | null };

  let ids: Array<{ id: string; duree_s: number | null }> = [{ id: ligne.id, duree_s: ligne.duree_s }];
  if (portee === "programme" && se.programme_id) {
    const { data: autres } = await db
      .from("exercices_seance")
      .select("id, duree_s, fait, seances!inner(jour, programme_id, etat)")
      .eq("user_id", userId)
      .eq("exercice_id", ancien)
      .eq("fait", false)
      .eq("seances.programme_id", se.programme_id)
      .gte("seances.jour", se.jour);
    ids = (autres ?? []).map((a) => ({ id: a.id, duree_s: a.duree_s }));
    if (!ids.some((x) => x.id === ligne.id)) ids.push({ id: ligne.id, duree_s: ligne.duree_s });
  }
  for (const x of ids) {
    const { error: errMaj } = await db
      .from("exercices_seance")
      .update({
        exercice_id: nouveau.id,
        substitut_de: origine === nouveau.id ? null : origine,
        kcal: kcalPour(Number(nouveau.met ?? 5), poids, Number(x.duree_s ?? 0)),
        charge_kg: null,
      })
      .eq("id", x.id);
    if (errMaj) throw errMaj;
  }
  return { remplaces: ids.length, ancien, nouveau: nouveau.id, nom: nouveau.nom, portee };
}

// ---------- Déplacer une séance (empêchement, envie de s'entraîner un autre jour) ----------

export const DeplacementSeance = z.object({
  seance_id: z.string().uuid(),
  jour: z.string().date().describe("Nouveau jour de la séance (aujourd'hui ou plus tard)"),
  si_occupe: z
    .enum(["decaler", "echanger"])
    .default("decaler")
    .describe(
      "Si une autre séance de salle est déjà prévue ce jour-là : « decaler » la pousse au créneau suivant (et les suivantes au besoin), « echanger » intervertit les deux",
    ),
  suite: z
    .enum(["garder", "avancer"])
    .default("garder")
    .describe(
      "Quand la séance est avancée à un jour libre : « avancer » fait remonter toutes les suivantes d'un créneau (la séance d'après prend le jour libéré, etc.), « garder » ne touche pas aux autres",
    ),
});
export type DeplacementSeance = z.input<typeof DeplacementSeance>;

/**
 * Déplace une séance pas encore commencée à un autre jour, sans jamais empiler deux séances de salle le même jour :
 * - jour libre → seule cette séance bouge (son ancien jour devient un jour de repos) ;
 * - jour occupé, « echanger » → les deux séances intervertissent leurs jours ;
 * - jour occupé, « decaler » → la séance en place glisse au créneau suivant (le prochain jour de salle habituel, ou
 *   le jour libéré s'il vient avant), et ainsi de suite jusqu'au premier créneau libre. L'ordre des séances et leur
 *   contenu ne changent pas ; si la dernière dépasse la fin du programme, la fin suit.
 * La boxe se déplace seule (elle peut partager un jour avec la salle).
 */
export async function deplacerSeance(db: KvaliaClient, userId: string, brut: DeplacementSeance) {
  const e = DeplacementSeance.parse(brut);
  const { data: se, error } = await db
    .from("seances")
    .select("id, jour, etat, type, titre, programme_id")
    .eq("id", e.seance_id)
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  if (!se) throw new Error("Séance introuvable.");
  if (se.etat !== "prevue") throw new Error("Seule une séance pas encore commencée peut être déplacée.");
  if (e.jour < aujourdhuiIso()) throw new Error("Une séance ne se déplace pas dans le passé.");
  if (e.jour === se.jour) throw new Error("La séance est déjà prévue ce jour-là.");

  const deplacees: Array<{ id: string; titre: string | null; de: string; vers: string }> = [{ id: se.id, titre: se.titre, de: se.jour, vers: e.jour }];
  if (estSalle(se.type)) {
    const { data: autres, error: errAutres } = await db
      .from("seances")
      .select("id, jour, etat, type, titre")
      .eq("user_id", userId)
      .gte("jour", e.jour)
      .neq("id", se.id)
      .neq("type", "boxe")
      .order("jour")
      .limit(400);
    if (errAutres) throw errAutres;
    const salle = autres ?? [];
    if (salle.some((x) => x.jour === e.jour && x.etat !== "prevue")) throw new Error("Tu as déjà une séance de salle ce jour-là.");
    const enPlace = salle.find((x) => x.jour === e.jour);
    if (!enPlace && e.suite === "avancer" && e.jour < se.jour) {
      // S'entraîner un jour en plus : la file avance d'un cran. Chaque séance suivante prend le jour de la précédente ;
      // l'ordre (Push, Pull, Legs…) ne change pas, le dernier créneau du programme se libère.
      let libre = se.jour;
      for (const x of salle.filter((y) => y.etat === "prevue" && y.jour > se.jour)) {
        deplacees.push({ id: x.id, titre: x.titre, de: x.jour, vers: libre });
        libre = x.jour;
      }
    } else if (enPlace && e.si_occupe === "echanger") {
      deplacees.push({ id: enPlace.id, titre: enPlace.titre, de: enPlace.jour, vers: se.jour });
    } else if (enPlace) {
      const params = await parametresSport(db, userId);
      const habituels = [...new Set(params.jours_salle)];
      const parJour = new Map(salle.map((x) => [x.jour, x]));
      /** Créneau suivant : le prochain jour de salle habituel, ou le jour libéré par la séance déplacée s'il vient avant. */
      const creneauApres = (jour: string) => {
        for (let i = 1; i <= 14; i++) {
          const j = decalerJour(jour, i);
          if (parJour.get(j)?.etat && parJour.get(j)?.etat !== "prevue") continue;
          if (j === se.jour || !habituels.length || habituels.includes(new Date(`${j}T12:00:00Z`).getUTCDay())) return j;
        }
        return decalerJour(jour, 1);
      };
      let courante: (typeof salle)[number] | undefined = enPlace;
      for (let garde = 0; courante && garde < 400; garde++) {
        const vers = creneauApres(courante.jour);
        deplacees.push({ id: courante.id, titre: courante.titre, de: courante.jour, vers });
        // Le jour libéré par la séance déplacée n'est plus occupé ; sinon, la séance qui s'y trouve glisse à son tour.
        courante = vers === se.jour ? undefined : parJour.get(vers);
      }
    }
  }

  // Dans l'ordre qui ne pose jamais deux séances de salle le même jour, même un instant : du plus lointain au plus
  // proche quand on repousse, l'inverse quand on avance.
  const avance = deplacees.length > 1 && deplacees[1].vers < deplacees[1].de && e.si_occupe !== "echanger";
  for (const d of [...deplacees].sort((a, b) => (avance ? a.vers.localeCompare(b.vers) : b.vers.localeCompare(a.vers)))) {
    const { error: errMaj } = await db.from("seances").update({ jour: d.vers }).eq("id", d.id).eq("user_id", userId);
    if (errMaj) throw errMaj;
  }
  let fin: string | null = null;
  if (se.programme_id) {
    const { data: prog } = await db.from("programmes").select("fin").eq("id", se.programme_id).eq("user_id", userId).maybeSingle();
    const dernier = deplacees.reduce((a, d) => (d.vers > a ? d.vers : a), "");
    fin = prog?.fin ?? null;
    if (prog?.fin && dernier > prog.fin) {
      await db.from("programmes").update({ fin: dernier }).eq("id", se.programme_id).eq("user_id", userId);
      fin = dernier;
    }
  }
  return { seance_id: se.id, jour: e.jour, deplacees, fin };
}

/**
 * Séances manquées (prévues un jour passé, jamais commencées) : rien n'est perdu, la file reprend où elle en était.
 * La plus ancienne manquée prend le prochain créneau, les suivantes suivent dans l'ordre, et le programme s'allonge
 * d'autant de créneaux (prochains jours de salle habituels). Sans séance manquée, ne fait rien.
 */
export async function recalerSeancesManquees(db: KvaliaClient, userId: string) {
  const auj = aujourdhuiIso();
  const { data, error } = await db
    .from("seances")
    .select("id, jour, etat, type, titre, programme_id")
    .eq("user_id", userId)
    .neq("type", "boxe")
    .gte("jour", decalerJour(auj, -60))
    .order("jour")
    .limit(600);
  if (error) throw error;
  const lues = data ?? [];
  // Hors programme (séance perso posée une seule fois) : pas faite un jour passé, elle disparaît — elle n'entre pas
  // dans la file, on la reposera quand on voudra.
  const perimees = lues.filter((x) => x.etat === "prevue" && !x.programme_id && x.jour < auj);
  for (const x of perimees) await supprimerSeance(db, userId, x.id);
  const toutes = lues.filter((x) => !perimees.includes(x));
  const file = toutes.filter((x) => x.etat === "prevue" && x.programme_id);
  const manquees = file.filter((x) => x.jour < auj);
  if (!manquees.length)
    return { recalees: 0, deplacees: [] as Array<{ id: string; titre: string | null; de: string; vers: string }>, fin: null as string | null };

  const params = await parametresSport(db, userId);
  const habituels = [...new Set(params.jours_salle)];
  const pris = new Set(toutes.filter((x) => (x.etat !== "prevue" || !x.programme_id) && x.jour >= auj).map((x) => x.jour));
  const creneaux = file.filter((x) => x.jour >= auj).map((x) => x.jour);
  // Autant de créneaux en plus que de séances manquées, après le dernier (ou à partir d'aujourd'hui s'il n'y en a plus).
  let curseur = creneaux.at(-1) ?? decalerJour(auj, -1);
  for (let garde = 0; creneaux.length < file.length && garde < 2000; garde++) {
    curseur = decalerJour(curseur, 1);
    if (pris.has(curseur)) continue;
    if (!habituels.length || habituels.includes(new Date(`${curseur}T12:00:00Z`).getUTCDay())) creneaux.push(curseur);
  }
  const deplacees = file.map((x, i) => ({ id: x.id, titre: x.titre, de: x.jour, vers: creneaux[i] })).filter((d) => d.de !== d.vers);
  for (const d of [...deplacees].sort((a, b) => b.vers.localeCompare(a.vers))) {
    const { error: errMaj } = await db.from("seances").update({ jour: d.vers }).eq("id", d.id).eq("user_id", userId);
    if (errMaj) throw errMaj;
  }
  const programmeId = manquees[0].programme_id;
  const dernier = creneaux.at(-1) ?? auj;
  let fin: string | null = null;
  if (programmeId) {
    const { data: prog } = await db.from("programmes").select("fin").eq("id", programmeId).eq("user_id", userId).maybeSingle();
    fin = prog?.fin ?? null;
    if (prog?.fin && dernier > prog.fin) {
      await db.from("programmes").update({ fin: dernier }).eq("id", programmeId).eq("user_id", userId);
      fin = dernier;
    }
  }
  return { recalees: manquees.length, deplacees, fin };
}

// ---------- Activité en plus (ce qu'on a fait en dehors du programme : sac de frappe, course, corde…) ----------

/**
 * Activités courantes, avec leur dépense (MET, Compendium of Physical Activities) et le type de séance où les ranger.
 * Un nom libre est accepté : il prend le MET de son type.
 */
export const ACTIVITES: ReadonlyArray<{ cle: string; nom: string; type: "boxe" | "cardio" | "hiit" | "maison"; met: number; icone: string }> = [
  { cle: "sac", nom: "Sac de frappe", type: "boxe", met: 5.8, icone: "sports_mma" },
  { cle: "shadow", nom: "Shadow boxing", type: "boxe", met: 5.5, icone: "sports_martial_arts" },
  { cle: "sparring", nom: "Sparring", type: "boxe", met: 7.8, icone: "sports_kabaddi" },
  { cle: "corde", nom: "Corde à sauter", type: "cardio", met: 10, icone: "sprint" },
  { cle: "course", nom: "Course à pied", type: "cardio", met: 9.3, icone: "directions_run" },
  { cle: "velo", nom: "Vélo", type: "cardio", met: 7, icone: "directions_bike" },
  { cle: "marche", nom: "Marche", type: "cardio", met: 3.8, icone: "directions_walk" },
  { cle: "natation", nom: "Natation", type: "cardio", met: 6, icone: "pool" },
  { cle: "hiit", nom: "HIIT", type: "hiit", met: 8, icone: "bolt" },
  { cle: "abdos", nom: "Abdos / gainage", type: "maison", met: 3.8, icone: "self_improvement" },
  { cle: "mobilite", nom: "Mobilité / étirements", type: "maison", met: 2.5, icone: "accessibility_new" },
];

export const EntreeActivite = z.object({
  nom: z.string().trim().min(1).max(60).describe("Ce qui a été fait : « Sac de frappe », « Shadow boxing », « Course à pied »… ou un nom libre"),
  duree_min: z.number().int().min(1).max(300).describe("Durée en minutes"),
  jour: z.string().date().optional().describe("Jour de l'activité (aujourd'hui par défaut, jamais dans le futur)"),
  type: z.enum(["boxe", "cardio", "hiit", "maison"]).optional().describe("Pour un nom libre : la famille (cardio par défaut)"),
  enregistrer: z.boolean().default(false).describe("Garder cette activité dans « Mes séances » pour la retrouver et la planifier"),
});

/** L'activité connue qui porte ce nom (à la casse et aux accents près), ou `undefined`. */
const activiteConnue = (nom: string) => {
  const cle = (t: string) =>
    t
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  return ACTIVITES.find((a) => cle(a.nom) === cle(nom));
};

/** Calories d'une activité pour un poids et une durée (même formule que les séances : MET × kg × h). */
export function kcalActivite(nom: string, dureeMin: number, poidsKg: number, type?: string): number {
  const connue = activiteConnue(nom);
  return kcalPour(connue?.met ?? MET_SEANCE[type ?? "cardio"] ?? 7, poidsKg, dureeMin * 60);
}

/**
 * Note une activité faite en plus du programme : une séance déjà faite, hors programme, sans exercices à cocher,
 * dont les calories comptent dans la journée (cible de Nutrition). Elle s'ajoute à la séance du jour sans la toucher.
 * `enregistrer` la garde dans « Mes séances » (une séance perso du même nom est réutilisée si elle existe).
 */
export async function ajouterActivite(db: KvaliaClient, userId: string, brut: z.input<typeof EntreeActivite>) {
  const e = EntreeActivite.parse(brut);
  const jour = e.jour ?? aujourdhuiIso();
  if (jour > aujourdhuiIso()) throw new Error("Une activité se note le jour même ou après coup, pas à l'avance : planifie plutôt une séance.");
  const connue = activiteConnue(e.nom);
  const nom = connue?.nom ?? e.nom;
  const type = connue?.type ?? e.type ?? "cardio";
  const params = await parametresSport(db, userId);
  const { poids } = await poidsActuel(db, userId, params);
  const kcal = kcalActivite(nom, e.duree_min, poids, type);

  let modeleId: string | null = null;
  if (e.enregistrer) {
    const { data: existant } = await db.from("modeles_seance").select("id").eq("user_id", userId).ilike("nom", nom).limit(1);
    modeleId = existant?.[0]?.id ?? (await creerModeleSeance(db, userId, { nom, type, exercices: [], notes: null })).id;
  }
  const { data, error } = await db
    .from("seances")
    .insert({
      user_id: userId,
      programme_id: null,
      modele_id: modeleId,
      jour,
      type,
      titre: nom,
      duree_min: e.duree_min,
      etat: "faite",
      faite_le: new Date().toISOString(),
      kcal,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { seance_id: data.id, jour, nom, type, duree_min: e.duree_min, kcal, modele_id: modeleId };
}

/** Ses dernières activités en plus (nom, durée) : pour les renoter d'un geste, la plus récente d'abord. */
export async function activitesRecentes(db: KvaliaClient, userId: string, limite = 6): Promise<Array<{ nom: string; type: string; duree_min: number }>> {
  const { data, error } = await db
    .from("seances")
    .select("titre, type, duree_min, jour, debut_le, programme_id")
    .eq("user_id", userId)
    .eq("etat", "faite")
    .in("type", ["boxe", "cardio", "hiit", "maison"])
    .order("jour", { ascending: false })
    .limit(60);
  if (error) throw error;
  const vues = new Map<string, { nom: string; type: string; duree_min: number }>();
  for (const s of data ?? []) {
    if (s.programme_id || s.debut_le || !s.titre || vues.has(s.titre)) continue;
    vues.set(s.titre, { nom: s.titre, type: s.type, duree_min: s.duree_min ?? 15 });
  }
  return [...vues.values()].slice(0, limite);
}
