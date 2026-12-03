/**
 * Pilulier (Nutrition) : les compléments qu'on prend — vitamine D3, K2, créatine, magnésium… — avec leur posologie :
 * une dose, un moment de la journée, des jours de la semaine (tous les jours, certains jours, une fois par semaine).
 * On coche chaque prise, jour par jour. C'est une option : sans complément, rien ne s'affiche.
 * Pour les compléments courants, un repère de dose et de moment est proposé à la saisie (`REPERES_COMPLEMENTS`) ;
 * l'utilisateur garde la main sur tout.
 * Utilisé par les outils lister_complements / creer_complement / modifier_complement / noter_complement /
 * supprimer_complement, l'onglet Pilulier de Nutrition et le récap du jour (Home, Sport, Nutrition).
 * Tables : `complements`, `complements_prises` (migration 20261203090000_complements.sql).
 */
import { z } from "zod";
import { normaliser } from "./aliments";
import { aujourdhuiIso, decalerJour } from "./dates";
import { libelleJours } from "./defis";
import type { KvaliaClient } from "./supabase";

// ---------- Moments et unités ----------

/** Quand le prendre de préférence. `libre` = peu importe l'heure. */
export const MomentPrise = z.enum(["matin", "midi", "soir", "coucher", "avant_seance", "apres_seance", "libre"]);
export type MomentPrise = z.infer<typeof MomentPrise>;

/** Les moments dans l'ordre de la journée, avec leur libellé et leur icône (Material Symbols). */
export const MOMENTS_PRISE: Record<MomentPrise, { libelle: string; court: string; icone: string; ordre: number }> = {
  matin: { libelle: "Le matin", court: "Matin", icone: "wb_twilight", ordre: 0 },
  midi: { libelle: "Le midi", court: "Midi", icone: "light_mode", ordre: 1 },
  avant_seance: { libelle: "Avant la séance", court: "Avant séance", icone: "bolt", ordre: 2 },
  apres_seance: { libelle: "Après la séance", court: "Après séance", icone: "fitness_center", ordre: 3 },
  soir: { libelle: "Le soir", court: "Soir", icone: "nights_stay", ordre: 4 },
  coucher: { libelle: "Au coucher", court: "Coucher", icone: "bedtime", ordre: 5 },
  libre: { libelle: "Quand tu veux", court: "Dans la journée", icone: "schedule", ordre: 6 },
};
export const ORDRE_MOMENTS: MomentPrise[] = (Object.keys(MOMENTS_PRISE) as MomentPrise[]).sort((a, b) => MOMENTS_PRISE[a].ordre - MOMENTS_PRISE[b].ordre);

export const UniteDose = z.enum(["g", "mg", "µg", "UI", "ml", "gélule", "comprimé", "goutte", "dose"]);
export type UniteDose = z.infer<typeof UniteDose>;
export const UNITES_DOSE: UniteDose[] = UniteDose.options;

/** « 5 g », « 2 000 UI », « 2 gélules » ; rien si la dose n'est pas renseignée. */
export function libelleDose(dose: number | null, unite: string | null): string {
  if (dose == null) return "";
  const n = dose.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
  if (!unite) return n;
  const pluriel = dose > 1 && ["gélule", "comprimé", "goutte", "dose"].includes(unite) ? "s" : "";
  return `${n} ${unite}${pluriel}`;
}

// ---------- Repères : dose et moment usuels des compléments courants ----------

export type RepereComplement = {
  /** Nom proposé. */
  nom: string;
  /** Autres façons de l'écrire (minuscules, sans accents). */
  alias: string[];
  dose: number;
  unite: UniteDose;
  moment: MomentPrise;
  /** Une phrase : la fourchette usuelle et comment le prendre. */
  conseil: string;
};

/**
 * Doses et moments qu'on trouve couramment sur les étiquettes et dans les recommandations grand public. Ce sont des
 * repères pour pré-remplir la saisie, pas un avis médical : la dose se règle librement, l'étiquette du produit et
 * l'avis d'un professionnel de santé priment.
 */
export const REPERES_COMPLEMENTS: RepereComplement[] = [
  {
    nom: "Créatine",
    alias: ["creatine", "creatine monohydrate", "crea"],
    dose: 5,
    unite: "g",
    moment: "libre",
    conseil: "3 à 5 g par jour, tous les jours, séance ou pas. L’heure ne compte pas : choisis un moment que tu n’oublieras pas.",
  },
  {
    nom: "Vitamine D3",
    alias: ["d3", "vitamine d", "vit d", "vit d3", "cholecalciferol"],
    dose: 2000,
    unite: "UI",
    moment: "matin",
    conseil: "1 000 à 2 000 UI par jour, au cours d’un repas qui contient du gras. Souvent prise avec la K2.",
  },
  {
    nom: "Vitamine K2 (MK-7)",
    alias: ["k2", "vitamine k2", "vit k2", "mk7", "mk 7", "menaquinone"],
    dose: 100,
    unite: "µg",
    moment: "matin",
    conseil: "75 à 200 µg par jour, avec la D3, au cours d’un repas. À éviter sans avis médical si tu prends un anticoagulant.",
  },
  {
    nom: "Magnésium",
    alias: ["magnesium", "bisglycinate", "magnesium bisglycinate", "citrate de magnesium"],
    dose: 300,
    unite: "mg",
    moment: "soir",
    conseil: "200 à 400 mg de magnésium par jour, plutôt le soir. Bisglycinate ou citrate : mieux tolérés.",
  },
  {
    nom: "Oméga-3",
    alias: ["omega 3", "omega3", "omegas 3", "huile de poisson", "epa dha", "epa"],
    dose: 2,
    unite: "gélule",
    moment: "midi",
    conseil: "De quoi apporter 1 à 2 g d’EPA + DHA par jour (voir l’étiquette), au cours d’un repas.",
  },
  {
    nom: "Zinc",
    alias: ["zinc", "bisglycinate de zinc"],
    dose: 10,
    unite: "mg",
    moment: "soir",
    conseil: "10 à 15 mg par jour, au cours d’un repas (à jeun, il peut donner la nausée).",
  },
  {
    nom: "Vitamine C",
    alias: ["vitamine c", "vit c", "acide ascorbique"],
    dose: 500,
    unite: "mg",
    moment: "matin",
    conseil: "250 à 500 mg par jour, le matin ou le midi.",
  },
  {
    nom: "Multivitamines",
    alias: ["multivitamine", "multivitamines", "multi", "multi vitamines"],
    dose: 1,
    unite: "gélule",
    moment: "matin",
    conseil: "La dose de l’étiquette, au petit-déjeuner.",
  },
  {
    nom: "Whey",
    alias: ["whey", "proteine", "proteines", "proteine en poudre", "isolat"],
    dose: 30,
    unite: "g",
    moment: "apres_seance",
    conseil: "25 à 30 g de poudre, après la séance ou pour compléter les protéines du jour.",
  },
  {
    nom: "Caféine",
    alias: ["cafeine", "pre workout", "preworkout", "booster"],
    dose: 200,
    unite: "mg",
    moment: "avant_seance",
    conseil: "100 à 200 mg, 30 à 60 min avant la séance. Pas en fin de journée : elle retarde le sommeil.",
  },
  {
    nom: "Citrulline",
    alias: ["citrulline", "citrulline malate"],
    dose: 6,
    unite: "g",
    moment: "avant_seance",
    conseil: "6 à 8 g de citrulline malate, 30 à 60 min avant la séance.",
  },
  {
    nom: "Bêta-alanine",
    alias: ["beta alanine", "betaalanine"],
    dose: 3,
    unite: "g",
    moment: "libre",
    conseil: "3 à 5 g par jour, tous les jours. Les picotements sont normaux ; fractionner la dose les réduit.",
  },
  {
    nom: "Ashwagandha",
    alias: ["ashwagandha", "ashwaganda", "ksm 66", "ksm66"],
    dose: 300,
    unite: "mg",
    moment: "soir",
    conseil: "300 à 600 mg d’extrait par jour, plutôt le soir.",
  },
  {
    nom: "Mélatonine",
    alias: ["melatonine"],
    dose: 1,
    unite: "mg",
    moment: "coucher",
    conseil: "1 mg, 30 à 60 min avant le coucher. Plutôt ponctuelle que tous les soirs.",
  },
  {
    nom: "Collagène",
    alias: ["collagene", "peptides de collagene"],
    dose: 10,
    unite: "g",
    moment: "matin",
    conseil: "10 g par jour, avec de la vitamine C.",
  },
];

/** Le repère d'un complément d'après ce qui est tapé (« creatine », « D3 », « vit k2 ») ; `null` s'il n'est pas connu. */
export function repereComplement(nom: string): RepereComplement | null {
  const n = normaliser(nom);
  if (n.length < 2) return null;
  const cles = (r: RepereComplement) => [normaliser(r.nom), ...r.alias];
  return (
    REPERES_COMPLEMENTS.find((r) => cles(r).includes(n)) ??
    // Sinon le nom le plus long contenu dans la saisie (« vitamine d3 nutrimuscle » → Vitamine D3, pas « vitamine d »).
    REPERES_COMPLEMENTS.flatMap((r) => cles(r).map((c) => ({ r, c })))
      .filter(({ c }) => c.length >= 4 && ` ${n} `.includes(` ${c} `))
      .sort((a, b) => b.c.length - a.c.length)[0]?.r ??
    null
  );
}

// ---------- Schémas ----------

const TOUS_LES_JOURS = [0, 1, 2, 3, 4, 5, 6];

export const ComplementEntree = z.object({
  nom: z.string().trim().min(1).max(60).describe("Le complément : « Créatine », « Vitamine D3 », « Magnésium »…"),
  dose: z.number().positive().max(100000).nullable().optional().describe("Quantité par prise (ex. 5, 2000, 1). Vide : le repère usuel s'il est connu."),
  unite: UniteDose.nullable().optional().describe("g, mg, µg, UI, ml, gélule, comprimé, goutte, dose"),
  moment: MomentPrise.optional().describe("matin, midi, soir, coucher, avant_seance, apres_seance, libre. Vide : le repère usuel, sinon libre."),
  jours_semaine: z
    .array(z.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .optional()
    .describe("Jours de prise (0 = dimanche … 6 = samedi). Tous les jours par défaut ; un seul jour = une fois par semaine."),
  note: z.string().trim().max(200).nullable().optional().describe("Consigne libre : « avec un repas », « dans le shaker »…"),
});
export type ComplementEntree = z.input<typeof ComplementEntree>;

export const ModificationComplement = ComplementEntree.partial().extend({
  id: z.string().uuid(),
  actif: z.boolean().optional().describe("false = mettre en pause (il n'apparaît plus dans le pilulier, l'historique reste)"),
});
export type ModificationComplement = z.input<typeof ModificationComplement>;

export const NotationComplement = z.object({
  complement_id: z.string().uuid().optional().describe("Un complément précis (lister_complements)"),
  moment: MomentPrise.optional().describe("À la place : tous les compléments de ce moment-là"),
  tous: z.boolean().optional().describe("À la place : tous les compléments du jour"),
  jour: z.string().date().optional().describe("Jour concerné (aujourd'hui par défaut, jamais dans le futur)"),
  pris: z.boolean().default(true).describe("false pour décocher"),
});
export type NotationComplement = z.input<typeof NotationComplement>;

// ---------- État du jour ----------

type LigneComplement = {
  id: string;
  nom: string;
  dose: number | null;
  unite: string | null;
  moment: string;
  jours_semaine: number[];
  note: string | null;
  actif: boolean;
};
const COLONNES = "id, nom, dose, unite, moment, jours_semaine, note, actif";

const jourSemaine = (jour: string) => new Date(`${jour}T12:00:00Z`).getUTCDay();
const momentDe = (m: string): MomentPrise => (MomentPrise.safeParse(m).success ? (m as MomentPrise) : "libre");

/** Le complément se prend-il ce jour-là (actif, un de ses jours de la semaine) ? */
export function complementDuJour(c: Pick<LigneComplement, "actif" | "jours_semaine">, jour: string): boolean {
  return c.actif && c.jours_semaine.includes(jourSemaine(jour));
}

/** Série : nombre de jours de prise consécutifs tenus en remontant depuis `jour` (le jour même ne la casse pas tant qu'il n'est pas coché). */
export function serieComplement(c: Pick<LigneComplement, "jours_semaine">, prises: Set<string>, jour: string): number {
  let n = 0;
  let j = prises.has(jour) ? jour : decalerJour(jour, -1);
  for (let garde = 0; garde < 120; garde++, j = decalerJour(j, -1)) {
    if (!c.jours_semaine.includes(jourSemaine(j))) continue;
    if (prises.has(j)) n++;
    else break;
  }
  return n;
}

export type EtatComplement = {
  id: string;
  nom: string;
  dose: number | null;
  unite: string | null;
  /** « 5 g », « 2 000 UI » ; vide sans dose. */
  libelle_dose: string;
  moment: MomentPrise;
  libelle_moment: string;
  jours_semaine: number[];
  libelle_jours: string;
  note: string | null;
  actif: boolean;
  /** À prendre ce jour-là. */
  du_jour: boolean;
  pris: boolean;
  /** Jours de prise tenus d'affilée. */
  serie: number;
};

/**
 * Tous les compléments de l'utilisateur et leur état pour `jour` (aujourd'hui par défaut), dans l'ordre de la
 * journée (matin → coucher) puis par nom. Ceux en pause sont inclus (`actif: false`).
 */
export async function listerComplements(db: KvaliaClient, userId: string, jour = aujourdhuiIso()): Promise<EtatComplement[]> {
  const { data, error } = await db.from("complements").select(COLONNES).eq("user_id", userId).order("created_at");
  if (error) throw error;
  if (!data?.length) return [];
  const { data: prises, error: errP } = await db
    .from("complements_prises")
    .select("complement_id, jour")
    .eq("user_id", userId)
    .gte("jour", decalerJour(jour, -120))
    .lte("jour", jour);
  if (errP) throw errP;
  const parComplement = new Map<string, Set<string>>();
  for (const p of prises ?? []) {
    if (!parComplement.has(p.complement_id)) parComplement.set(p.complement_id, new Set());
    parComplement.get(p.complement_id)!.add(p.jour);
  }
  return data
    .map((l) => {
      const c: LigneComplement = { ...l, dose: l.dose == null ? null : Number(l.dose) };
      const moment = momentDe(c.moment);
      const faits = parComplement.get(c.id) ?? new Set<string>();
      return {
        id: c.id,
        nom: c.nom,
        dose: c.dose,
        unite: c.unite,
        libelle_dose: libelleDose(c.dose, c.unite),
        moment,
        libelle_moment: MOMENTS_PRISE[moment].libelle,
        jours_semaine: c.jours_semaine,
        libelle_jours: libelleJours(c.jours_semaine),
        note: c.note,
        actif: c.actif,
        du_jour: complementDuJour(c, jour),
        pris: faits.has(jour),
        serie: c.actif ? serieComplement(c, faits, jour) : 0,
      };
    })
    .sort((a, b) => MOMENTS_PRISE[a.moment].ordre - MOMENTS_PRISE[b.moment].ordre || a.nom.localeCompare(b.nom, "fr"));
}

export type GroupePilulier = { moment: MomentPrise; libelle: string; court: string; icone: string; complements: EtatComplement[]; pris: number };

/** Le pilulier d'un jour : les compléments à prendre, rangés par moment de la journée. Fonction pure. */
export function pilulierDuJour(complements: EtatComplement[]): { total: number; pris: number; groupes: GroupePilulier[] } {
  const duJour = complements.filter((c) => c.du_jour);
  const groupes = ORDRE_MOMENTS.map((moment) => {
    const cs = duJour.filter((c) => c.moment === moment);
    return { moment, ...MOMENTS_PRISE[moment], complements: cs, pris: cs.filter((c) => c.pris).length };
  })
    .filter((g) => g.complements.length)
    .map(({ ordre: _ordre, ...g }) => g);
  return { total: duJour.length, pris: duJour.filter((c) => c.pris).length, groupes };
}

// ---------- Écritures ----------

/**
 * Ajoute un complément au pilulier. Dose, unité et moment non précisés prennent le repère usuel du complément s'il
 * est connu (créatine, D3, K2, magnésium…) ; sinon pas de dose et « quand tu veux ». Tous les jours par défaut.
 */
export async function creerComplement(db: KvaliaClient, userId: string, entree: ComplementEntree) {
  const e = ComplementEntree.parse(entree);
  const repere = repereComplement(e.nom);
  const avecRepere = e.dose == null && !!repere;
  const ligne = {
    user_id: userId,
    nom: e.nom,
    dose: e.dose ?? (avecRepere ? repere!.dose : null),
    unite: e.dose != null ? (e.unite ?? null) : avecRepere ? repere!.unite : null,
    moment: e.moment ?? repere?.moment ?? "libre",
    jours_semaine: [...new Set(e.jours_semaine ?? TOUS_LES_JOURS)].sort((a, b) => a - b),
    note: e.note || null,
  };
  const { data, error } = await db.from("complements").insert(ligne).select("id").single();
  if (error) throw error;
  return {
    id: data.id,
    nom: ligne.nom,
    dose: ligne.dose,
    unite: ligne.unite,
    libelle_dose: libelleDose(ligne.dose, ligne.unite),
    moment: ligne.moment as MomentPrise,
    libelle_jours: libelleJours(ligne.jours_semaine),
    /** Le repère usuel de ce complément, s'il est connu : à dire à l'utilisateur, surtout si la dose en vient. */
    repere: repere?.conseil ?? null,
  };
}

/** Modifie un complément (seuls les champs donnés changent) ou le met en pause / le relance. L'historique des prises ne bouge pas. */
export async function modifierComplement(db: KvaliaClient, userId: string, entree: ModificationComplement) {
  const { id, ...m } = ModificationComplement.parse(entree);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (m.nom !== undefined) patch.nom = m.nom;
  if (m.dose !== undefined) patch.dose = m.dose;
  if (m.unite !== undefined) patch.unite = m.unite;
  if (m.moment !== undefined) patch.moment = m.moment;
  if (m.jours_semaine !== undefined) patch.jours_semaine = [...new Set(m.jours_semaine)].sort((a, b) => a - b);
  if (m.note !== undefined) patch.note = m.note || null;
  if (m.actif !== undefined) patch.actif = m.actif;
  const { data, error } = await db
    .from("complements")
    .update(patch as never)
    .eq("id", id)
    .eq("user_id", userId)
    .select(COLONNES)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Complément introuvable.");
  const dose = data.dose == null ? null : Number(data.dose);
  return {
    id: data.id,
    nom: data.nom,
    dose,
    unite: data.unite,
    libelle_dose: libelleDose(dose, data.unite),
    moment: momentDe(data.moment),
    libelle_jours: libelleJours(data.jours_semaine),
    actif: data.actif,
  };
}

/** Supprime un complément et l'historique de ses prises. Pour l'arrêter en gardant l'historique : `actif: false`. */
export async function supprimerComplement(db: KvaliaClient, userId: string, id: string) {
  const { data, error } = await db.from("complements").select("id").eq("id", id).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) return { id, supprime: false };
  const { error: errP } = await db.from("complements_prises").delete().eq("complement_id", id).eq("user_id", userId);
  if (errP) throw errP;
  const { error: errC } = await db.from("complements").delete().eq("id", id).eq("user_id", userId);
  if (errC) throw errC;
  return { id, supprime: true };
}

/**
 * Coche (ou décoche) une prise pour un jour (aujourd'hui par défaut, jamais dans le futur) : un complément précis,
 * tous ceux d'un moment (« j'ai pris ceux du matin »), ou tous ceux du jour. Rend le pilulier du jour mis à jour.
 */
export async function noterComplement(db: KvaliaClient, userId: string, entree: NotationComplement) {
  const e = NotationComplement.parse(entree);
  const auj = aujourdhuiIso();
  const jour = e.jour ?? auj;
  if (jour > auj) throw new Error("On ne coche pas une prise pour un jour à venir.");
  if (!e.complement_id && !e.moment && !e.tous) throw new Error("Dire quoi cocher : complement_id, moment ou tous.");
  const avant = await listerComplements(db, userId, jour);
  let cibles: EtatComplement[];
  if (e.complement_id) {
    const c = avant.find((x) => x.id === e.complement_id);
    if (!c) throw new Error("Complément introuvable.");
    if (!c.du_jour && e.pris) throw new Error(`« ${c.nom} » ne se prend pas ce jour-là (${c.libelle_jours.toLowerCase()}${c.actif ? "" : ", en pause"}).`);
    cibles = [c];
  } else cibles = avant.filter((c) => c.du_jour && (e.tous || c.moment === e.moment));
  for (const c of cibles) {
    if (e.pris) {
      const { error } = await db.from("complements_prises").upsert({ user_id: userId, complement_id: c.id, jour }, { onConflict: "complement_id,jour" });
      if (error) throw error;
    } else {
      const { error } = await db.from("complements_prises").delete().eq("user_id", userId).eq("complement_id", c.id).eq("jour", jour);
      if (error) throw error;
    }
  }
  const ids = new Set(cibles.map((c) => c.id));
  const apres = pilulierDuJour(avant.map((c) => (ids.has(c.id) ? { ...c, pris: e.pris } : c)));
  return { jour, notes: cibles.map((c) => c.nom), pris: apres.pris, total: apres.total };
}
