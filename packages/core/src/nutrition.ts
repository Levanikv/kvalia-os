/**
 * Nutrition : la cible calorique du jour = base (réglages) + dépense sport du jour (kcal des séances, figées à
 * « Terminer ») ; le journal des repas ; et la base perso de l'utilisateur — ses recettes, ses repas enregistrés,
 * ses favoris. Rien n'est généré ni conseillé : on note ce qu'on a mangé, on garde ce qu'on mange souvent.
 * Aliments (CIQUAL, Open Food Facts, perso) : aliments.ts.
 */
import { z } from "zod";
import { aliment, listerAlimentsFavoris, marquerAlimentFavori } from "./aliments";
import { aujourdhuiIso, decalerJour, FUSEAU } from "./dates";
import type { KvaliaClient } from "./supabase";

/** Les repas de la journée, dans l'ordre. Collation = dans la matinée ; encas = l'après-midi, autour de la séance. */
export const Repas = z.enum(["petit_dej", "collation", "dejeuner", "encas", "diner"]);
export type Repas = z.infer<typeof Repas>;
export const REPAS: Repas[] = ["petit_dej", "collation", "dejeuner", "encas", "diner"];
export const LIBELLES_REPAS: Record<Repas, string> = {
  petit_dej: "Petit-déjeuner",
  collation: "Collation",
  dejeuner: "Déjeuner",
  encas: "Encas",
  diner: "Dîner",
};
export const ICONES_REPAS: Record<Repas, string> = {
  petit_dej: "bakery_dining",
  collation: "nutrition",
  dejeuner: "restaurant",
  encas: "cookie",
  diner: "dinner_dining",
};

/** Le repas du moment, à l'heure de l'utilisateur (Europe/Paris). */
export function repasDuMoment(maintenant = new Date()): Repas {
  const h = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: FUSEAU, hour: "2-digit", hour12: false }).format(maintenant).slice(0, 2));
  if (h < 10) return "petit_dej";
  if (h < 12) return "collation";
  if (h < 15) return "dejeuner";
  if (h < 19) return "encas";
  return "diner";
}

/** Cibles de macros du jour : protéines des réglages, lipides ≈ 28 % de l'énergie, glucides = le reste. */
export function cibleMacros(cibleKcal: number, proteinesG: number): { prot: number; gluc: number; lip: number } {
  const lip = Math.round((cibleKcal * 0.28) / 9);
  return { prot: proteinesG, lip, gluc: Math.max(0, Math.round((cibleKcal - proteinesG * 4 - lip * 9) / 4)) };
}

export const ParametresNutrition = z.object({
  /** Dépense de base + activité hors sport (TDEE sans séance). */
  cible_kcal: z.number().int().min(1000).max(6000).default(2200),
  proteines_g: z.number().int().min(50).max(400).default(160),
  /** Reverser les kcal brûlées dans la cible du jour. */
  ajuster_avec_sport: z.boolean().default(true),
});
export type ParametresNutrition = z.infer<typeof ParametresNutrition>;
export const PARAMETRES_NUTRITION_DEFAUT: ParametresNutrition = ParametresNutrition.parse({});

export async function parametresNutrition(db: KvaliaClient, userId: string): Promise<ParametresNutrition> {
  const { data } = await db.from("profils").select("reglages").eq("id", userId).maybeSingle();
  const brut = (data?.reglages as Record<string, unknown> | null)?.nutrition ?? {};
  const r = ParametresNutrition.safeParse(brut);
  return r.success ? r.data : PARAMETRES_NUTRITION_DEFAUT;
}

export async function enregistrerParametresNutrition(db: KvaliaClient, userId: string, params: ParametresNutrition) {
  const { data } = await db.from("profils").select("reglages").eq("id", userId).maybeSingle();
  const reglages = { ...((data?.reglages as Record<string, unknown>) ?? {}), nutrition: params };
  const { error } = await db.from("profils").update({ reglages }).eq("id", userId);
  if (error) throw error;
}

/** Bilan énergétique du jour : base, brûlé par le sport, cible ajustée, consommé (journal), reste. */
export async function bilanJour(db: KvaliaClient, userId: string, jour: string) {
  const params = await parametresNutrition(db, userId);
  const [{ data: seances }, { data: repas }] = await Promise.all([
    db.from("seances").select("id, titre, type, etat, kcal").eq("user_id", userId).eq("jour", jour),
    db.from("journal_repas").select("kcal, prot, gluc, lip, fibres").eq("user_id", userId).eq("jour", jour),
  ]);
  const brule = (seances ?? []).reduce((a, s) => a + Number(s.kcal ?? 0), 0);
  const consomme = (repas ?? []).reduce((a, r) => a + Number(r.kcal ?? 0), 0);
  const proteines = (repas ?? []).reduce((a, r) => a + Number(r.prot ?? 0), 0);
  const somme = (k: "gluc" | "lip" | "fibres") => Math.round((repas ?? []).reduce((a, r) => a + Number(r[k] ?? 0), 0));
  const cible = params.cible_kcal + (params.ajuster_avec_sport ? brule : 0);
  return {
    glucides: somme("gluc"),
    lipides: somme("lip"),
    fibres: somme("fibres"),
    macros_cible: cibleMacros(cible, params.proteines_g),
    jour,
    base: params.cible_kcal,
    brule,
    cible,
    consomme: Math.round(consomme),
    reste: Math.round(cible - consomme),
    proteines: Math.round(proteines),
    proteines_cible: params.proteines_g,
    seances: (seances ?? []).map((s) => ({ id: s.id, titre: s.titre, type: s.type, etat: s.etat, kcal: Number(s.kcal ?? 0) })),
  };
}

// ---------- Journal des repas ----------

/** Un élément mangé : un aliment de la base, une recette, ou une saisie libre. Sert au journal et aux repas enregistrés. */
export const ElementRepas = z.object({
  aliment_id: z.string().optional().describe("Identifiant d'un aliment trouvé par chercher_aliment (avec quantite_g)"),
  quantite_g: z.number().positive().max(5000).optional().describe("Quantité en grammes (ou ml) pour un aliment"),
  recette_id: z.string().uuid().optional().describe("Identifiant d'une recette (avec portions)"),
  portions: z.number().positive().max(10).optional().describe("Nombre de portions de la recette (1 par défaut)"),
  libelle: z.string().trim().min(1).max(120).optional().describe("Saisie libre : ce qui a été mangé (avec kcal)"),
  kcal: z.number().min(0).max(5000).optional(),
  prot: z.number().min(0).max(500).optional(),
  gluc: z.number().min(0).max(1000).optional(),
  lip: z.number().min(0).max(500).optional(),
});
export type ElementRepas = z.input<typeof ElementRepas>;

export const EntreeJournal = ElementRepas.extend({
  jour: z.string().date().optional().describe("Jour concerné (aujourd'hui par défaut)"),
  repas: Repas.optional().describe("petit_dej, collation (matin), dejeuner, encas (après-midi), diner ; par défaut le repas du moment"),
});
export type EntreeJournal = z.input<typeof EntreeJournal>;

const arrondi1 = (x: number) => Math.round(x * 10) / 10;

/** Un élément résolu : libellé et macros figés au moment de la saisie. */
export type LigneRepas = {
  libelle: string;
  kcal: number;
  prot: number;
  gluc: number;
  lip: number;
  fibres: number | null;
  aliment_id: string | null;
  quantite_g: number | null;
  recette_id: string | null;
  portions: number;
};

/**
 * Résout un élément : un aliment de la base (macros = valeurs pour 100 g × quantité), une recette (macros par
 * portion × portions) ou une saisie libre.
 */
async function resoudreElement(db: KvaliaClient, userId: string, e: z.infer<typeof ElementRepas>): Promise<LigneRepas> {
  if (e.aliment_id) {
    const a = await aliment(db, e.aliment_id);
    if (!a) throw new Error("Aliment introuvable : relance la recherche.");
    const g = e.quantite_g ?? a.portion_g ?? 100;
    const f = g / 100;
    return {
      libelle: a.marque ? `${a.nom} · ${a.marque}` : a.nom,
      kcal: Math.round(a.kcal * f),
      prot: arrondi1(a.prot * f),
      gluc: arrondi1(a.gluc * f),
      lip: arrondi1(a.lip * f),
      fibres: a.fibres == null ? null : arrondi1(a.fibres * f),
      aliment_id: a.id,
      quantite_g: g,
      recette_id: null,
      portions: 1,
    };
  }
  if (e.recette_id) {
    const { data: r, error } = await db.from("recettes").select("id, nom, kcal, prot, gluc, lip, fibres").eq("id", e.recette_id).eq("user_id", userId).single();
    if (error) throw error;
    const p = e.portions ?? 1;
    return {
      libelle: r.nom,
      kcal: Math.round(Number(r.kcal ?? 0) * p),
      prot: arrondi1(Number(r.prot ?? 0) * p),
      gluc: arrondi1(Number(r.gluc ?? 0) * p),
      lip: arrondi1(Number(r.lip ?? 0) * p),
      fibres: r.fibres == null ? null : arrondi1(Number(r.fibres) * p),
      aliment_id: null,
      quantite_g: null,
      recette_id: r.id,
      portions: p,
    };
  }
  if (e.libelle && e.kcal !== undefined)
    return {
      libelle: e.libelle,
      kcal: Math.round(e.kcal),
      prot: e.prot ?? 0,
      gluc: e.gluc ?? 0,
      lip: e.lip ?? 0,
      fibres: null,
      aliment_id: null,
      quantite_g: null,
      recette_id: null,
      portions: 1,
    };
  throw new Error("Donner un aliment (aliment_id + quantite_g), une recette (recette_id) ou une saisie libre (libelle + kcal).");
}

/** Ajoute une ligne au journal (aliment, recette ou saisie libre). Les macros sont figées dans la ligne au moment de la saisie. */
export async function ajouterAuJournal(db: KvaliaClient, userId: string, entree: EntreeJournal, source: "manuel" | "phrase" | "plan" = "manuel") {
  const e = EntreeJournal.parse(entree);
  const jour = e.jour ?? aujourdhuiIso();
  const repas = e.repas ?? repasDuMoment();
  const ligne = await resoudreElement(db, userId, e);
  const { data, error } = await db
    .from("journal_repas")
    .insert({ user_id: userId, jour, repas, source, ...ligne })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, jour, repas, libelle: ligne.libelle, kcal: ligne.kcal, prot: ligne.prot, gluc: ligne.gluc, lip: ligne.lip };
}

/** Retire une ligne du journal. */
export async function supprimerDuJournal(db: KvaliaClient, userId: string, id: string) {
  const { data, error } = await db.from("journal_repas").select("id").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return { id, supprime: false };
  const { error: errDel } = await db.from("journal_repas").delete().eq("id", id).eq("user_id", userId);
  if (errDel) throw errDel;
  return { id, supprime: true };
}

export type LigneJournal = {
  id: string;
  repas: Repas;
  libelle: string;
  kcal: number;
  prot: number;
  gluc: number;
  lip: number;
  quantite_g: number | null;
  portions: number;
  recette_id: string | null;
};

/** Le journal d'un jour : bilan (cible, mangé, reste, macros) et lignes regroupées par repas, dans l'ordre de la journée. */
export async function journalDuJour(db: KvaliaClient, userId: string, jour = aujourdhuiIso()) {
  const [bilan, { data, error }] = await Promise.all([
    bilanJour(db, userId, jour),
    db
      .from("journal_repas")
      .select("id, repas, libelle, kcal, prot, gluc, lip, quantite_g, portions, recette_id, created_at")
      .eq("user_id", userId)
      .eq("jour", jour)
      .order("created_at"),
  ]);
  if (error) throw error;
  const lignes: LigneJournal[] = (data ?? []).map((l) => ({
    id: l.id,
    repas: Repas.safeParse(l.repas).success ? (l.repas as Repas) : "encas",
    libelle: l.libelle ?? "Sans nom",
    kcal: Math.round(Number(l.kcal ?? 0)),
    prot: Number(l.prot ?? 0),
    gluc: Number(l.gluc ?? 0),
    lip: Number(l.lip ?? 0),
    quantite_g: l.quantite_g == null ? null : Number(l.quantite_g),
    portions: Number(l.portions ?? 1),
    recette_id: l.recette_id,
  }));
  const repas = REPAS.map((r) => {
    const ls = lignes.filter((l) => l.repas === r);
    return { repas: r, libelle: LIBELLES_REPAS[r], kcal: ls.reduce((a, l) => a + l.kcal, 0), lignes: ls };
  });
  return { ...bilan, repas };
}

// ---------- Parcours du jour : où en est chaque repas, refaire un repas ----------

/** Où en est un repas dans la journée : déjà noté, passé sans rien, c'est le moment, ou à venir. */
export type EtatRepas = "note" | "passe" | "maintenant" | "a_venir";

/**
 * Pour chaque repas du jour, son état. `moment` = repas du moment si le jour est aujourd'hui ; `null` pour un autre
 * jour (rien n'est « maintenant »). `focus` = le repas à mettre en avant : celui du moment, sinon rien.
 */
export function parcoursRepas(
  j: { repas: Array<{ repas: Repas; lignes: unknown[] }> },
  moment: Repas | null,
): { focus: Repas | null; repas: Array<{ repas: Repas; etat: EtatRepas }> } {
  const iMoment = moment ? REPAS.indexOf(moment) : -1;
  return {
    focus: moment,
    repas: j.repas.map((r) => {
      const i = REPAS.indexOf(r.repas);
      const etat: EtatRepas = r.repas === moment ? "maintenant" : r.lignes.length ? "note" : moment && i > iMoment ? "a_venir" : "passe";
      return { repas: r.repas, etat };
    }),
  };
}

/** La dernière fois qu'un repas a été noté avant `jour` : de quoi le refaire d'un geste. */
export type RepasPrecedent = { jour: string; kcal: number; libelles: string[] };

const COLONNES_COPIE = "repas, jour, libelle, kcal, prot, gluc, lip, fibres, aliment_id, quantite_g, recette_id, portions";

/** Pour chaque repas, sa dernière occurrence dans les 14 jours avant `jour` (rien si jamais noté). */
export async function derniersRepas(db: KvaliaClient, userId: string, jour = aujourdhuiIso()): Promise<Partial<Record<Repas, RepasPrecedent>>> {
  const { data, error } = await db
    .from("journal_repas")
    .select("repas, jour, libelle, kcal")
    .eq("user_id", userId)
    .lt("jour", jour)
    .gte("jour", decalerJour(jour, -14))
    .order("jour", { ascending: false })
    .limit(300);
  if (error) throw error;
  const sortie: Partial<Record<Repas, RepasPrecedent>> = {};
  for (const l of data ?? []) {
    const r = Repas.safeParse(l.repas);
    if (!r.success) continue;
    const vu = sortie[r.data];
    if (vu && vu.jour !== l.jour) continue;
    const cible: RepasPrecedent = vu ?? { jour: l.jour, kcal: 0, libelles: [] };
    sortie[r.data] = cible;
    cible.kcal += Math.round(Number(l.kcal ?? 0));
    cible.libelles.push(l.libelle ?? "Sans nom");
  }
  return sortie;
}

export const EntreeRepeterRepas = z.object({
  repas: Repas.describe("Le repas à refaire"),
  jour: z.string().date().optional().describe("Jour où le noter (aujourd'hui par défaut)"),
  depuis: z.string().date().optional().describe("Jour à recopier (par défaut : la dernière fois que ce repas a été noté, dans les 14 jours)"),
});

/**
 * Refait un repas : recopie dans `jour` les lignes de ce repas telles qu'elles ont été notées la dernière fois
 * (ou le jour `depuis`), macros comprises.
 */
export async function repeterRepas(db: KvaliaClient, userId: string, entree: z.input<typeof EntreeRepeterRepas>) {
  const e = EntreeRepeterRepas.parse(entree);
  const jour = e.jour ?? aujourdhuiIso();
  const depuis = e.depuis ?? (await derniersRepas(db, userId, jour))[e.repas]?.jour;
  if (!depuis) throw new Error(`Aucun ${LIBELLES_REPAS[e.repas].toLowerCase()} noté ces 14 derniers jours : rien à refaire.`);
  if (depuis === jour) throw new Error("Le jour à recopier est le jour lui-même.");
  const { data, error } = await db
    .from("journal_repas")
    .select(COLONNES_COPIE)
    .eq("user_id", userId)
    .eq("jour", depuis)
    .eq("repas", e.repas)
    .order("created_at");
  if (error) throw error;
  if (!data?.length) throw new Error(`Rien de noté pour ${LIBELLES_REPAS[e.repas].toLowerCase()} le ${depuis}.`);
  const lignes = data.map(({ jour: _jour, ...l }) => ({ ...l, user_id: userId, jour, source: "manuel" as const }));
  const { error: errInsert } = await db.from("journal_repas").insert(lignes);
  if (errInsert) throw errInsert;
  return { jour, repas: e.repas, depuis, lignes: lignes.length, kcal: lignes.reduce((a, l) => a + Math.round(Number(l.kcal ?? 0)), 0) };
}

// ---------- Mes recettes ----------

export const IngredientRecette = z.object({
  aliment_id: z.string().describe("Identifiant d'un aliment (chercher_aliment, creer_aliment)"),
  quantite_g: z.number().positive().max(5000).describe("Quantité en grammes pour toute la recette"),
});

export const RecetteEntree = z.object({
  nom: z.string().trim().min(1).max(120),
  repas: z.array(Repas).max(5).default([]).describe("Repas où elle a sa place (vide = tous)"),
  portions: z.number().int().min(1).max(20).default(1).describe("Nombre de portions que donne la recette"),
  temps_min: z.number().int().min(0).max(600).nullable().optional(),
  ingredients: z.array(IngredientRecette).max(40).default([]).describe("Les aliments de la recette : les macros par portion en sont calculées"),
  kcal: z.number().min(0).max(5000).optional().describe("Par portion — seulement sans ingrédients (recette saisie à la main)"),
  prot: z.number().min(0).max(500).optional(),
  gluc: z.number().min(0).max(1000).optional(),
  lip: z.number().min(0).max(500).optional(),
  fibres: z.number().min(0).max(200).nullable().optional(),
  etapes: z.array(z.string().trim().min(1).max(500)).max(30).default([]),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]).describe("Étiquettes libres"),
  favori: z.boolean().optional(),
});
export type RecetteEntree = z.input<typeof RecetteEntree>;
export const ModificationRecette = RecetteEntree.partial().extend({ id: z.string().uuid() });
export type ModificationRecette = z.input<typeof ModificationRecette>;

export type RecetteSortie = {
  id: string;
  nom: string;
  repas: string[];
  tags: string[];
  temps_min: number | null;
  /** Nombre de portions que donne la recette ; les macros sont par portion. */
  portions: number;
  kcal: number;
  prot: number;
  gluc: number;
  lip: number;
  fibres: number | null;
  favori: boolean;
  ingredients: Array<{ aliment_id: string | null; nom: string; g: number }>;
  etapes: string[];
  /** Nombre de fois où elle a été notée au journal. */
  utilisations: number;
};
const COLONNES_RECETTE = "id, nom, repas, tags, temps_min, portions, kcal, prot, gluc, lip, fibres, favori, ingredients_detail, etapes, ref";

type LigneRecette = {
  id: string;
  nom: string;
  repas: string[] | null;
  tags: string[] | null;
  temps_min: number | null;
  portions: number | null;
  kcal: number | null;
  prot: number | null;
  gluc: number | null;
  lip: number | null;
  fibres: number | null;
  favori: boolean | null;
  ingredients_detail: unknown;
  etapes: string[] | null;
};
function versRecette(r: LigneRecette, utilisations = 0): RecetteSortie {
  return {
    id: r.id,
    nom: r.nom,
    repas: r.repas ?? [],
    tags: r.tags ?? [],
    temps_min: r.temps_min,
    portions: Number(r.portions ?? 1),
    kcal: Math.round(Number(r.kcal ?? 0)),
    prot: Math.round(Number(r.prot ?? 0)),
    gluc: Math.round(Number(r.gluc ?? 0)),
    lip: Math.round(Number(r.lip ?? 0)),
    fibres: r.fibres == null ? null : Math.round(Number(r.fibres)),
    favori: r.favori === true,
    ingredients: (Array.isArray(r.ingredients_detail) ? r.ingredients_detail : []) as RecetteSortie["ingredients"],
    etapes: r.etapes ?? [],
    utilisations,
  };
}

/**
 * Les recettes de l'utilisateur (celles qu'il a créées, lui ou l'agent), favoris d'abord puis par nom.
 * Les anciennes recettes de départ (`ref`) ne sont plus proposées.
 */
export async function listerRecettes(db: KvaliaClient, userId: string, filtre: { repas?: Repas; favoris?: boolean } = {}): Promise<RecetteSortie[]> {
  const [{ data, error }, { data: notees, error: errNotees }] = await Promise.all([
    db.from("recettes").select(COLONNES_RECETTE).eq("user_id", userId).eq("actif", true).not("kcal", "is", null).order("nom"),
    db.from("journal_repas").select("recette_id").eq("user_id", userId).not("recette_id", "is", null).limit(2000),
  ]);
  if (error) throw error;
  if (errNotees) throw errNotees;
  const utilisations = new Map<string, number>();
  for (const l of notees ?? []) if (l.recette_id) utilisations.set(l.recette_id, (utilisations.get(l.recette_id) ?? 0) + 1);
  return (data ?? [])
    .filter((r) => r.ref == null)
    .filter((r) => !filtre.repas || !(r.repas ?? []).length || (r.repas ?? []).includes(filtre.repas))
    .filter((r) => !filtre.favoris || r.favori === true)
    .map((r) => versRecette(r, utilisations.get(r.id) ?? 0))
    .sort((a, b) => Number(b.favori) - Number(a.favori) || a.nom.localeCompare(b.nom, "fr"));
}

/** Macros par portion et détail des ingrédients, depuis la base d'aliments. */
async function composerRecette(db: KvaliaClient, ingredients: Array<z.infer<typeof IngredientRecette>>, portions: number) {
  const detail: RecetteSortie["ingredients"] = [];
  const total = { kcal: 0, prot: 0, gluc: 0, lip: 0, fibres: 0 };
  for (const i of ingredients) {
    const a = await aliment(db, i.aliment_id);
    if (!a) throw new Error(`Aliment introuvable (${i.aliment_id}) : relance la recherche.`);
    const f = i.quantite_g / 100;
    total.kcal += a.kcal * f;
    total.prot += a.prot * f;
    total.gluc += a.gluc * f;
    total.lip += a.lip * f;
    total.fibres += (a.fibres ?? 0) * f;
    detail.push({ aliment_id: a.id, nom: a.marque ? `${a.nom} · ${a.marque}` : a.nom, g: i.quantite_g });
  }
  return {
    ingredients_detail: detail,
    kcal: Math.round(total.kcal / portions),
    prot: arrondi1(total.prot / portions),
    gluc: arrondi1(total.gluc / portions),
    lip: arrondi1(total.lip / portions),
    fibres: arrondi1(total.fibres / portions),
  };
}

const typeRecette = (repas: Repas[]) => {
  // `type` (ancien champ, un seul repas) : le premier repas ; « collation » y devient « encas ».
  const premier = repas[0] ?? "dejeuner";
  return premier === "collation" ? "encas" : premier;
};

/**
 * Crée une recette : avec des ingrédients (aliments + grammes), les macros par portion sont calculées ; sans
 * ingrédients, elles sont saisies à la main (kcal obligatoire).
 */
export async function creerRecette(db: KvaliaClient, userId: string, brut: RecetteEntree): Promise<RecetteSortie> {
  const e = RecetteEntree.parse(brut);
  if (!e.ingredients.length && e.kcal === undefined) throw new Error("Donner les ingrédients de la recette, ou ses calories par portion (kcal).");
  const macros = e.ingredients.length
    ? await composerRecette(db, e.ingredients, e.portions)
    : { ingredients_detail: [], kcal: Math.round(e.kcal ?? 0), prot: e.prot ?? 0, gluc: e.gluc ?? 0, lip: e.lip ?? 0, fibres: e.fibres ?? null };
  const { data, error } = await db
    .from("recettes")
    .insert({
      user_id: userId,
      nom: e.nom,
      type: typeRecette(e.repas),
      portions: e.portions,
      repas: e.repas,
      tags: e.tags,
      temps_min: e.temps_min ?? null,
      etapes: e.etapes,
      instructions: e.etapes.join("\n") || null,
      favori: e.favori ?? false,
      ...macros,
    })
    .select(COLONNES_RECETTE)
    .single();
  if (error) throw error;
  return versRecette(data);
}

/** Modifie une recette (seuls les champs donnés changent). De nouveaux ingrédients ou portions recalculent les macros. */
export async function modifierRecette(db: KvaliaClient, userId: string, brut: ModificationRecette): Promise<RecetteSortie> {
  const { id, ...m } = ModificationRecette.parse(brut);
  const { data: avant, error: errLu } = await db.from("recettes").select(COLONNES_RECETTE).eq("id", id).eq("user_id", userId).eq("actif", true).maybeSingle();
  if (errLu) throw errLu;
  if (!avant) throw new Error("Recette introuvable.");
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (m.nom !== undefined) patch.nom = m.nom;
  if (m.repas !== undefined) {
    patch.repas = m.repas;
    patch.type = typeRecette(m.repas);
  }
  if (m.tags !== undefined) patch.tags = m.tags;
  if (m.temps_min !== undefined) patch.temps_min = m.temps_min;
  if (m.favori !== undefined) patch.favori = m.favori;
  if (m.etapes !== undefined) {
    patch.etapes = m.etapes;
    patch.instructions = m.etapes.join("\n") || null;
  }
  const portions = m.portions ?? Number(avant.portions ?? 1);
  if (m.portions !== undefined) patch.portions = m.portions;
  const anciens = versRecette(avant).ingredients.flatMap((i) => (i.aliment_id ? [{ aliment_id: i.aliment_id, quantite_g: i.g }] : []));
  if (m.ingredients?.length) Object.assign(patch, await composerRecette(db, m.ingredients, portions));
  else if (m.ingredients) Object.assign(patch, { ingredients_detail: [] });
  else if (m.portions !== undefined && anciens.length) Object.assign(patch, await composerRecette(db, anciens, portions));
  // Macros saisies à la main : seulement pour une recette sans ingrédients.
  if (!(m.ingredients?.length ?? anciens.length)) for (const k of ["kcal", "prot", "gluc", "lip", "fibres"] as const) if (m[k] !== undefined) patch[k] = m[k];
  const { data, error } = await db
    .from("recettes")
    .update(patch as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select(COLONNES_RECETTE)
    .single();
  if (error) throw error;
  return versRecette(data);
}

/** Retire une recette de la base (les lignes déjà notées au journal restent telles quelles). */
export async function supprimerRecette(db: KvaliaClient, userId: string, id: string) {
  const { data, error } = await db.from("recettes").update({ actif: false, favori: false }).eq("id", id).eq("user_id", userId).select("id");
  if (error) throw error;
  return { id, supprime: (data ?? []).length > 0 };
}

// ---------- Mes repas (repas enregistrés : plusieurs éléments notés d'un geste) ----------

export const RepasEnregistreEntree = z.object({
  nom: z.string().trim().min(1).max(80),
  repas: Repas.nullable().optional().describe("Repas habituel (facultatif) : celui où il sera noté par défaut"),
  elements: z.array(ElementRepas).max(30).optional().describe("Ce qui compose le repas : aliments, recettes ou saisies libres"),
  depuis: z
    .object({ jour: z.string().date(), repas: Repas })
    .optional()
    .describe("À la place d'`elements` : reprendre ce qui a été noté au journal ce jour-là, à ce repas"),
  favori: z.boolean().optional(),
});
export type RepasEnregistreEntree = z.input<typeof RepasEnregistreEntree>;
export const ModificationRepasEnregistre = RepasEnregistreEntree.omit({ depuis: true }).partial().extend({ id: z.string().uuid() });
export type ModificationRepasEnregistre = z.input<typeof ModificationRepasEnregistre>;

export type RepasEnregistre = {
  id: string;
  nom: string;
  repas: Repas | null;
  favori: boolean;
  kcal: number;
  prot: number;
  gluc: number;
  lip: number;
  elements: LigneRepas[];
};

function versRepasEnregistre(r: { id: string; nom: string; repas: string | null; favori: boolean | null; elements: unknown }): RepasEnregistre {
  const elements = (Array.isArray(r.elements) ? r.elements : []) as LigneRepas[];
  const somme = (k: "kcal" | "prot" | "gluc" | "lip") => Math.round(elements.reduce((a, l) => a + Number(l[k] ?? 0), 0));
  const repas = Repas.safeParse(r.repas);
  return {
    id: r.id,
    nom: r.nom,
    repas: repas.success ? repas.data : null,
    favori: r.favori === true,
    kcal: somme("kcal"),
    prot: somme("prot"),
    gluc: somme("gluc"),
    lip: somme("lip"),
    elements,
  };
}
const COLONNES_REPAS = "id, nom, repas, favori, elements";

/** Les repas enregistrés de l'utilisateur, favoris d'abord puis par nom. */
export async function listerRepasEnregistres(db: KvaliaClient, userId: string, filtre: { favoris?: boolean } = {}): Promise<RepasEnregistre[]> {
  const { data, error } = await db.from("repas_enregistres").select(COLONNES_REPAS).eq("user_id", userId).order("nom");
  if (error) throw error;
  return (data ?? [])
    .map(versRepasEnregistre)
    .filter((r) => !filtre.favoris || r.favori)
    .sort((a, b) => Number(b.favori) - Number(a.favori) || a.nom.localeCompare(b.nom, "fr"));
}

async function resoudreElements(db: KvaliaClient, userId: string, elements: Array<z.infer<typeof ElementRepas>>): Promise<LigneRepas[]> {
  const lignes: LigneRepas[] = [];
  for (const e of elements) lignes.push(await resoudreElement(db, userId, e));
  return lignes;
}

/**
 * Enregistre un repas réutilisable : une liste d'éléments (aliments, recettes, saisies libres), ou ce qui a été
 * noté au journal un jour donné à un repas donné (`depuis`). Les macros de chaque élément sont figées.
 */
export async function creerRepasEnregistre(db: KvaliaClient, userId: string, brut: RepasEnregistreEntree): Promise<RepasEnregistre> {
  const e = RepasEnregistreEntree.parse(brut);
  let elements: LigneRepas[];
  if (e.elements?.length) elements = await resoudreElements(db, userId, e.elements);
  else if (e.depuis) {
    const { data, error } = await db
      .from("journal_repas")
      .select("libelle, kcal, prot, gluc, lip, fibres, aliment_id, quantite_g, recette_id, portions")
      .eq("user_id", userId)
      .eq("jour", e.depuis.jour)
      .eq("repas", e.depuis.repas)
      .order("created_at");
    if (error) throw error;
    elements = (data ?? []).map((l) => ({
      libelle: l.libelle ?? "Sans nom",
      kcal: Math.round(Number(l.kcal ?? 0)),
      prot: Number(l.prot ?? 0),
      gluc: Number(l.gluc ?? 0),
      lip: Number(l.lip ?? 0),
      fibres: l.fibres == null ? null : Number(l.fibres),
      aliment_id: l.aliment_id,
      quantite_g: l.quantite_g == null ? null : Number(l.quantite_g),
      recette_id: l.recette_id,
      portions: Number(l.portions ?? 1),
    }));
    if (!elements.length) throw new Error(`Rien de noté pour ${LIBELLES_REPAS[e.depuis.repas].toLowerCase()} le ${e.depuis.jour}.`);
  } else throw new Error("Donner les éléments du repas (elements), ou le repas du journal à reprendre (depuis).");
  const { data, error } = await db
    .from("repas_enregistres")
    .insert({ user_id: userId, nom: e.nom, repas: e.repas ?? e.depuis?.repas ?? null, favori: e.favori ?? false, elements })
    .select(COLONNES_REPAS)
    .single();
  if (error) throw error;
  return versRepasEnregistre(data);
}

/** Modifie un repas enregistré (seuls les champs donnés changent ; `elements` remplace toute la liste). */
export async function modifierRepasEnregistre(db: KvaliaClient, userId: string, brut: ModificationRepasEnregistre): Promise<RepasEnregistre> {
  const { id, ...m } = ModificationRepasEnregistre.parse(brut);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (m.nom !== undefined) patch.nom = m.nom;
  if (m.repas !== undefined) patch.repas = m.repas;
  if (m.favori !== undefined) patch.favori = m.favori;
  if (m.elements !== undefined) {
    if (!m.elements.length) throw new Error("Un repas enregistré garde au moins un élément : supprime-le plutôt.");
    patch.elements = await resoudreElements(db, userId, m.elements);
  }
  const { data, error } = await db
    .from("repas_enregistres")
    .update(patch as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select(COLONNES_REPAS)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Repas enregistré introuvable.");
  return versRepasEnregistre(data);
}

export async function supprimerRepasEnregistre(db: KvaliaClient, userId: string, id: string) {
  const { data, error } = await db.from("repas_enregistres").select("id").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return { id, supprime: false };
  const { error: errDel } = await db.from("repas_enregistres").delete().eq("id", id).eq("user_id", userId);
  if (errDel) throw errDel;
  return { id, supprime: true };
}

export const EntreeNoterRepas = z.object({
  repas_id: z.string().uuid().describe("Repas enregistré (lister_repas)"),
  jour: z.string().date().optional().describe("Jour où le noter (aujourd'hui par défaut)"),
  repas: Repas.optional().describe("Par défaut : le repas habituel du repas enregistré, sinon le repas du moment"),
});

/** Note un repas enregistré au journal : tous ses éléments, d'un geste. */
export async function noterRepasEnregistre(db: KvaliaClient, userId: string, entree: z.input<typeof EntreeNoterRepas>) {
  const e = EntreeNoterRepas.parse(entree);
  const { data, error } = await db.from("repas_enregistres").select(COLONNES_REPAS).eq("id", e.repas_id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Repas enregistré introuvable.");
  const r = versRepasEnregistre(data);
  const jour = e.jour ?? aujourdhuiIso();
  const repas = e.repas ?? r.repas ?? repasDuMoment();
  const lignes = r.elements.map((l) => ({ ...l, user_id: userId, jour, repas, source: "manuel" as const }));
  const { error: errInsert } = await db.from("journal_repas").insert(lignes);
  if (errInsert) throw errInsert;
  return { jour, repas, nom: r.nom, lignes: lignes.length, kcal: r.kcal };
}

// ---------- Favoris (aliments, recettes, repas enregistrés) ----------

export const EntreeFavori = z.object({
  genre: z.enum(["aliment", "recette", "repas"]),
  id: z.string().min(1).describe("Identifiant de l'aliment, de la recette ou du repas enregistré"),
  favori: z.boolean().default(true).describe("false pour le retirer des favoris"),
});

/** Met en favori (ou retire des favoris) un aliment, une recette ou un repas enregistré. */
export async function marquerFavori(db: KvaliaClient, userId: string, entree: z.input<typeof EntreeFavori>) {
  const e = EntreeFavori.parse(entree);
  if (e.genre === "aliment") await marquerAlimentFavori(db, userId, e.id, e.favori);
  else {
    const { data, error } = await db
      .from(e.genre === "recette" ? "recettes" : "repas_enregistres")
      .update({ favori: e.favori })
      .eq("id", e.id)
      .eq("user_id", userId)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error(e.genre === "recette" ? "Recette introuvable." : "Repas enregistré introuvable.");
  }
  return { genre: e.genre, id: e.id, favori: e.favori };
}

/** Tous les favoris : aliments, recettes et repas enregistrés. */
export async function listerFavoris(db: KvaliaClient, userId: string) {
  const [aliments, recettes, repas] = await Promise.all([
    listerAlimentsFavoris(db, userId),
    listerRecettes(db, userId, { favoris: true }),
    listerRepasEnregistres(db, userId, { favoris: true }),
  ]);
  return { aliments, recettes, repas };
}
