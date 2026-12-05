/**
 * Base d'aliments : recherche dans le référentiel (`aliments`) — table CIQUAL 2020 de l'ANSES pour les aliments
 * génériques — complétée par Open Food Facts pour les produits de marque et les codes-barres. Ce qui vient d'Open
 * Food Facts est mis en cache dans `aliments` (source « off ») à la recherche, pour avoir un identifiant stable.
 * `fetch` est injectable (tests sans réseau). Valeurs pour 100 g.
 *
 * Sources : https://ciqual.anses.fr (licence ouverte) · https://world.openfoodfacts.org (ODbL).
 */
import { z } from "zod";
import type { TablesInsert } from "./database.types";
import type { KvaliaClient } from "./supabase";

export const AlimentSortie = z.object({
  id: z.string(),
  nom: z.string(),
  marque: z.string().nullable(),
  source: z.string().describe("ciqual (aliment générique), off (produit Open Food Facts) ou perso"),
  kcal: z.number().describe("pour 100 g"),
  prot: z.number(),
  gluc: z.number(),
  lip: z.number(),
  fibres: z.number().nullable(),
  portion_g: z.number().nullable().describe("Portion usuelle en grammes, si connue"),
  portion_nom: z.string().nullable(),
  nutriscore: z.string().nullable(),
  favori: z.boolean().default(false).describe("Dans les favoris de l'utilisateur"),
  unite: z.enum(["g", "ml"]).default("g").describe("Unité de la quantité : ml pour un liquide (les valeurs « pour 100 g » valent alors pour 100 ml)"),
  portions: z
    .array(z.object({ nom: z.string(), quantite: z.number() }))
    .default([])
    .describe("Portions usuelles (« 1 œuf » = 55, « 1 tranche » = 30, « 1 verre » = 200), en g ou en ml selon `unite`"),
});
export type AlimentSortie = z.infer<typeof AlimentSortie>;

const COLONNES = "id, nom, marque, source, kcal, prot, gluc, lip, fibres, portion_g, portion_nom, nutriscore, nom_recherche, groupe, sous_groupe";

/** Minuscules, sans accents ni ponctuation : la forme stockée dans `aliments.nom_recherche`. */
export function normaliser(texte: string): string {
  return texte
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type FetchLike = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

const OFF = "https://world.openfoodfacts.org";
/** Moteur de recherche d'Open Food Facts (Search-a-licious) : l'ancien `cgi/search.pl` ne répond plus (ADR 0024). */
const OFF_RECHERCHE = "https://search.openfoodfacts.org/search";
const CHAMPS_OFF = "code,product_name_fr,product_name,brands,nutriments,serving_quantity,serving_size,quantity,nutriscore_grade,unique_scans_n";
const ENTETES = { "User-Agent": "kvalia-os/1.0 (application personnelle)" };

type ProduitOff = {
  code?: string;
  product_name_fr?: string;
  product_name?: string;
  /** Texte (« Yoplait, Autre ») sur la fiche produit, liste (« xx:Yoplait ») dans le moteur de recherche. */
  brands?: string | string[];
  quantity?: string;
  unique_scans_n?: number;
  nutriments?: Record<string, unknown>;
  serving_quantity?: unknown;
  serving_size?: string;
  nutriscore_grade?: string;
};

const nombre = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : typeof v === "number" ? v : Number.NaN;
  return Number.isFinite(n) ? n : null;
};

/** Produit Open Food Facts → ligne `aliments`, ou `null` s'il manque le nom ou l'énergie. */
export function depuisOpenFoodFacts(p: ProduitOff): TablesInsert<"aliments"> | null {
  const nom = (p.product_name_fr || p.product_name || "").trim();
  const n = p.nutriments ?? {};
  // Certaines fiches n'ont que l'énergie en kilojoules.
  const kj = nombre(n["energy-kj_100g"]) ?? nombre(n.energy_100g);
  const kcal = nombre(n["energy-kcal_100g"]) ?? (kj === null ? null : kj / 4.184);
  if (!p.code || !nom || kcal === null || kcal < 0 || kcal > 950) return null;
  const arrondi = (v: unknown) => {
    const x = nombre(v);
    return x === null ? null : Math.round(x * 10) / 10;
  };
  const portion = nombre(p.serving_quantity);
  const marques = Array.isArray(p.brands) ? p.brands : (p.brands ?? "").split(",");
  const marque = marques.map((m) => m.replace(/^[a-z]{2}:/, "").trim()).find((m) => m && !/^sans marque$/i.test(m)) ?? null;
  // Sans portion déclarée, le conditionnement (« 33 cl », « 4 x 125 g ») dit au moins si c'est un liquide et la taille d'une unité.
  const conditionnement = p.serving_size ?? p.quantity ?? null;
  return {
    id: `off:${p.code}`,
    source: "off",
    nom: nom.slice(0, 200),
    nom_recherche: normaliser(`${nom} ${marque ?? ""}`),
    marque,
    kcal: Math.round(kcal),
    prot: arrondi(n.proteins_100g) ?? 0,
    gluc: arrondi(n.carbohydrates_100g) ?? 0,
    lip: arrondi(n.fat_100g) ?? 0,
    sucres: arrondi(n.sugars_100g),
    fibres: arrondi(n.fiber_100g),
    sel: arrondi(n.salt_100g),
    satures: arrondi(n["saturated-fat_100g"]),
    portion_g: portion && portion > 0 && portion < 2000 ? portion : null,
    portion_nom: conditionnement?.slice(0, 60) ?? null,
    code_barres: p.code,
    nutriscore: p.nutriscore_grade && /^[a-e]$/.test(p.nutriscore_grade) ? p.nutriscore_grade : null,
  };
}

/**
 * Ce que lit la caméra → code-barres à chercher, ou `null` si ce n'est pas un code produit.
 * Accepte les codes EAN / UPC (8 à 14 chiffres) et les QR codes GS1 (« …/01/03017620422003… ») ; un GTIN-14 qui
 * commence par 0 est ramené à l'EAN-13 imprimé sur l'emballage.
 */
export function codeBarresDepuisScan(lu: string): string | null {
  const texte = lu.trim();
  const gs1 = texte.match(/(?:\/01\/|^\(01\)|^01)(\d{14})(?!\d)/);
  const brut = gs1 ? gs1[1] : texte.replace(/[\s-]/g, "");
  if (!/^\d{8,14}$/.test(brut)) return null;
  return brut.length === 14 && brut.startsWith("0") ? brut.slice(1) : brut;
}

/** Les écritures d'un même code : tel que lu, et complété à 13 chiffres (un UPC à 12 chiffres est rangé ainsi). */
const variantesCode = (code: string) => [...new Set([code, code.length < 13 && code.length > 8 ? code.padStart(13, "0") : code])];

async function interrogerOff(url: string, fetchImpl: FetchLike): Promise<ProduitOff[]> {
  const rep = await fetchImpl(url, { signal: AbortSignal.timeout(7000), headers: ENTETES });
  if (!rep.ok) return [];
  const corps = (await rep.json()) as { products?: ProduitOff[]; hits?: ProduitOff[]; product?: ProduitOff };
  return corps.hits ?? corps.products ?? (corps.product ? [corps.product] : []);
}

type PourPortions = { nom: string; groupe?: string | null; sous_groupe?: string | null; portion_g?: number | null; portion_nom?: string | null };

const LIQUIDE_NOM =
  /^(lait|jus|nectar|eau|boisson|soda|limonade|cola|sirop|the|cafe|infusion|tisane|biere|vin|cidre|champagne|smoothie|soupe|bouillon|veloute|potage|huile|vinaigre|creme liquide|kefir|lait de|boisson vegetale)\b/;
const LIQUIDE_SOUS_GROUPE = /^(boissons sans alcool|boisson alcoolisees|eaux|laits|huiles)/;

/** Un liquide se mesure en ml : d'après le conditionnement d'un produit (« 33 cl »), le sous-groupe CIQUAL ou le nom. */
export function uniteAliment(a: PourPortions): "g" | "ml" {
  const n = normaliser(a.nom);
  if (/\b(poudre|seche?|deshydrate|granules?|sachet)\b/.test(n)) return "g";
  if (a.portion_nom && /\d\s*(ml|cl|l)\b/i.test(a.portion_nom) && !/\d\s*k?g\b/i.test(a.portion_nom)) return "ml";
  if (a.sous_groupe && LIQUIDE_SOUS_GROUPE.test(normaliser(a.sous_groupe))) return "ml";
  return LIQUIDE_NOM.test(n) ? "ml" : "g";
}

/**
 * Portions usuelles par aliment (noms normalisés) : la première règle qui correspond gagne, donc les cas précis
 * d'abord. Poids moyens d'usage courant (une banane épluchée, une tranche de pain de mie, un œuf moyen…).
 */
const PORTIONS_USUELLES: Array<[RegExp, Array<[string, number]>]> = [
  [/^oeuf de caille/, [["1 œuf de caille", 10]]],
  [/^oeufs?\b.*\bblanc\b/, [["1 blanc", 33]]],
  [/^oeufs?\b.*\bjaune\b/, [["1 jaune", 17]]],
  [/^(oeuf|oeufs)\b/, [["1 œuf", 55]]],
  [/^blanc d oeuf/, [["1 blanc", 33]]],
  [/^jaune d oeuf/, [["1 jaune", 17]]],
  [/^banane plantain/, [["1 banane plantain", 180]]],
  [/^bananes?\b/, [["1 banane", 120]]],
  [/^pomme de terre|^patate/, [["1 pomme de terre", 150]]],
  [/^pommes?\b/, [["1 pomme", 150]]],
  [/^(clementine|mandarine)/, [["1 clémentine", 70]]],
  [/^oranges?\b/, [["1 orange", 150]]],
  [/^kiwis?\b/, [["1 kiwi", 90]]],
  [/^poires?\b/, [["1 poire", 160]]],
  [/^(peche|nectarine|brugnon)/, [["1 fruit", 150]]],
  [/^abricots?\b/, [["1 abricot", 45]]],
  [/^(fraise|framboise|myrtille|cerise|raisin)/, [["1 poignée", 100]]],
  [/^avocat/, [["½ avocat", 80]]],
  [/^(datte|pruneau|figue seche)/, [["1 fruit", 10]]],
  [/^tomate cerise/, [["5 tomates cerises", 60]]],
  [/^tomates?\b/, [["1 tomate", 120]]],
  [/^carottes?\b/, [["1 carotte", 100]]],
  [/^concombre/, [["½ concombre", 150]]],
  [/^pain de mie/, [["1 tranche", 28]]],
  [
    /^(pain|baguette)\b/,
    [
      ["1 tranche", 30],
      ["¼ de baguette", 60],
    ],
  ],
  [/^biscotte/, [["1 biscotte", 10]]],
  [/^(galette de riz|galette de mais)/, [["1 galette", 8]]],
  [/^wrap|^tortilla/, [["1 galette", 60]]],
  [/^croissant/, [["1 croissant", 60]]],
  [/^pain au chocolat/, [["1 pain au chocolat", 65]]],
  [/^skyr/, [["1 pot", 150]]],
  [/^(yaourt|yogourt|fromage blanc|petit suisse|faisselle)/, [["1 pot", 125]]],
  [/^(camembert|brie|emmental|comte|gruyere|chevre|roquefort|mozzarella|feta|fromage)\b/, [["1 portion", 30]]],
  [/^beurre de (cacahuete|arachide|amande)|^puree d (amande|arachide)/, [["1 c. à soupe", 15]]],
  [/^(beurre|margarine)\b/, [["1 noisette", 10]]],
  [
    /^(miel|confiture|pate a tartiner)/,
    [
      ["1 c. à café", 10],
      ["1 c. à soupe", 20],
    ],
  ],
  [
    /^sucre\b/,
    [
      ["1 morceau", 5],
      ["1 c. à café", 5],
    ],
  ],
  [/^(flocon|muesli|granola|cereales)/, [["1 bol", 40]]],
  [
    /^(riz|pates?|semoule|quinoa|boulgour|ble)\b.*\bcuite?s?\b/,
    [
      ["1 assiette", 200],
      ["1 petite portion", 120],
    ],
  ],
  [/^(riz|pates?|semoule|quinoa|boulgour|ble|lentille|pois chiche)\b.*\bcrue?s?\b/, [["1 portion", 70]]],
  [/^(lentille|pois chiche|haricot)/, [["1 portion", 150]]],
  [/^jambon/, [["1 tranche", 40]]],
  [/^(saucisse|merguez|chipolata)/, [["1 saucisse", 60]]],
  [/^(poulet|dinde).*(escalope|blanc|filet)|^(escalope|blanc) de (poulet|dinde)/, [["1 escalope", 130]]],
  [/^(steak|boeuf).*hache/, [["1 steak", 100]]],
  [/^(saumon|cabillaud|colin|thon).*(pave|filet|darne)|^(pave|filet) de/, [["1 pavé", 130]]],
  [/^thon\b/, [["1 boîte", 100]]],
  [/^sardine/, [["1 boîte", 95]]],
  [/^(amande|noix|noisette|cacahuete|pistache|noix de cajou)/, [["1 poignée", 30]]],
  [
    /^chocolat\b/,
    [
      ["1 carré", 10],
      ["1 barre", 20],
    ],
  ],
  [/^(biscuit|cookie|sable|madeleine)/, [["1 biscuit", 12]]],
  [/^(whey|proteine)/, [["1 dose", 30]]],
  [
    /^huile/,
    [
      ["1 c. à soupe", 10],
      ["1 c. à café", 5],
    ],
  ],
  [/^vinaigre/, [["1 c. à soupe", 15]]],
  [
    /^(cafe|expresso|espresso)/,
    [
      ["1 tasse", 100],
      ["1 expresso", 40],
    ],
  ],
  [/^(the|infusion|tisane)/, [["1 tasse", 250]]],
  [
    /^(biere|cidre)/,
    [
      ["1 demi (25 cl)", 250],
      ["1 pinte", 500],
    ],
  ],
  [/^(vin|champagne)/, [["1 verre", 125]]],
  [
    /^(soda|cola|limonade)/,
    [
      ["1 canette", 330],
      ["1 verre", 200],
    ],
  ],
  [
    /^(jus|nectar|smoothie|boisson)/,
    [
      ["1 verre", 200],
      ["1 briquette", 330],
    ],
  ],
  [/^(soupe|bouillon|veloute|potage)/, [["1 bol", 300]]],
  [
    /^lait\b(?!.*poudre)/,
    [
      ["1 verre", 200],
      ["1 bol", 300],
    ],
  ],
];

/**
 * Les portions proposées pour un aliment : celle que déclare le produit (Open Food Facts : « 1 tranche (39 g) »),
 * puis les portions d'usage de l'aliment, puis pour un liquide le verre et la cuillère. En g, ou en ml pour un liquide.
 */
export function portionsAliment(a: PourPortions): Array<{ nom: string; quantite: number }> {
  const unite = uniteAliment(a);
  const sortie: Array<{ nom: string; quantite: number }> = [];
  const ajouter = (nom: string, quantite: number) => {
    if (quantite > 0 && !sortie.some((p) => p.quantite === quantite)) sortie.push({ nom, quantite });
  };
  if (a.portion_g && a.portion_g > 0) {
    const decrit = a.portion_nom?.match(
      /\(?\b(\d+(?:[.,]\d+)?\s*)?(tranches?|pots?|biscuits?|carres?|barres?|portions?|sachets?|capsules?|bouteilles?|canettes?|verres?|cuilleres?|pieces?)/i,
    );
    ajouter(decrit ? `1 ${decrit[2].toLowerCase().replace(/s$/, "")}` : "1 portion", a.portion_g);
  }
  // Séché ou en poudre : ce n'est plus « une banane » ni « un œuf ».
  const nomNormalise = normaliser(a.nom);
  const regle = /\b(poudre|seche?s?|deshydrate)\b/.test(nomNormalise) ? undefined : PORTIONS_USUELLES.find(([motif]) => motif.test(nomNormalise));
  for (const [nom, quantite] of regle?.[1] ?? []) ajouter(nom, quantite);
  if (unite === "ml" && !regle) {
    ajouter("1 verre", 200);
    ajouter("1 c. à soupe", 15);
  }
  return sortie.slice(0, 4);
}

function versSortie(a: Record<string, unknown>): AlimentSortie {
  const pour: PourPortions = {
    nom: String(a.nom),
    groupe: (a.groupe as string | null) ?? null,
    sous_groupe: (a.sous_groupe as string | null) ?? null,
    portion_g: a.portion_g == null ? null : Number(a.portion_g),
    portion_nom: (a.portion_nom as string | null) ?? null,
  };
  return {
    id: String(a.id),
    nom: String(a.nom),
    marque: (a.marque as string | null) ?? null,
    source: String(a.source),
    kcal: Number(a.kcal),
    prot: Number(a.prot ?? 0),
    gluc: Number(a.gluc ?? 0),
    lip: Number(a.lip ?? 0),
    fibres: a.fibres == null ? null : Number(a.fibres),
    portion_g: a.portion_g == null ? null : Number(a.portion_g),
    portion_nom: (a.portion_nom as string | null) ?? null,
    nutriscore: (a.nutriscore as string | null) ?? null,
    favori: false,
    unite: uniteAliment(pour),
    portions: portionsAliment(pour),
  };
}

/** Identifiants des aliments favoris de l'utilisateur. */
export async function alimentsFavoris(db: KvaliaClient, userId: string): Promise<Set<string>> {
  const { data, error } = await db.from("aliments_favoris").select("aliment_id").eq("user_id", userId);
  if (error) throw error;
  return new Set((data ?? []).map((x) => x.aliment_id));
}

export type ResultatRecherche = {
  aliments: AlimentSortie[];
  /** Open Food Facts : consulté, ignoré (recherche locale suffisante ou désactivée) ou injoignable. */
  open_food_facts: "consulte" | "ignore" | "indisponible";
};

/**
 * Cherche un aliment par son nom (tous les mots doivent y figurer) ou par code-barres (8 à 14 chiffres).
 * Les aliments génériques (CIQUAL) sortent d'abord ; Open Food Facts complète avec les produits de marque quand
 * `distant` est vrai — toujours pour un code-barres.
 */
export async function chercherAliments(
  db: KvaliaClient,
  requete: string,
  options: { limite?: number; distant?: boolean; fetch?: FetchLike; userId?: string } = {},
): Promise<ResultatRecherche> {
  const r = await rechercher(db, requete, options);
  if (!options.userId || !r.aliments.length) return r;
  // Les favoris de l'utilisateur sont marqués et passent devant, dans l'ordre de la recherche.
  const favoris = await alimentsFavoris(db, options.userId);
  const marques = r.aliments.map((a) => ({ ...a, favori: favoris.has(a.id) }));
  return { ...r, aliments: [...marques.filter((a) => a.favori), ...marques.filter((a) => !a.favori)] };
}

async function rechercher(db: KvaliaClient, requete: string, options: { limite?: number; distant?: boolean; fetch?: FetchLike }): Promise<ResultatRecherche> {
  const limite = options.limite ?? 25;
  const q = normaliser(requete);
  const fetchImpl = options.fetch ?? (globalThis.fetch as unknown as FetchLike | undefined);
  const code = requete.replace(/\s/g, "");

  // Code-barres : la base d'abord, sinon la fiche produit d'Open Food Facts.
  if (/^\d{8,14}$/.test(code)) {
    const { data: connu, error } = await db.from("aliments").select(COLONNES).in("code_barres", variantesCode(code)).limit(1);
    if (error) throw error;
    if (connu?.length) return { aliments: connu.map(versSortie), open_food_facts: "ignore" };
    if (!fetchImpl) return { aliments: [], open_food_facts: "indisponible" };
    try {
      const produits = await interrogerOff(`${OFF}/api/v2/product/${code}.json?fields=${CHAMPS_OFF}`, fetchImpl);
      const lignes = produits.map((p) => depuisOpenFoodFacts({ ...p, code: p.code ?? code })).filter((x): x is TablesInsert<"aliments"> => x !== null);
      if (lignes.length) await db.from("aliments").upsert(lignes, { onConflict: "id" });
      return { aliments: lignes.map(versSortie), open_food_facts: "consulte" };
    } catch {
      return { aliments: [], open_food_facts: "indisponible" };
    }
  }

  const mots = q
    .split(" ")
    .filter((m) => m.length >= 2)
    .slice(0, 5);
  if (!mots.length) return { aliments: [], open_food_facts: "ignore" };
  let locale = db.from("aliments").select(COLONNES);
  for (const m of mots) locale = locale.ilike("nom_recherche", `%${m}%`);
  const { data: trouves, error } = await locale.limit(80);
  if (error) throw error;
  // Les plus proches d'abord : l'aliment lui-même (« Banane, pulpe, crue » pour « banane ») avant ses dérivés
  // (« Nectar de banane »), la forme de base (cru, nature) avant les préparations, le générique avant la marque.
  const rang = (a: Record<string, unknown>) => {
    const n = String(a.nom_recherche);
    const tete = normaliser(String(a.nom).split(/[,(]/)[0]);
    const proximite = tete === q || tete === `${q}s` ? 0 : n.startsWith(q) ? 1 : n.startsWith(mots[0]) ? 2 : 3;
    const base = /\b(crue?s?|cuite?s?|nature|frais|fraiche|entier|pulpe)\b/.test(n) ? 0 : 40;
    return proximite * 1000 + (a.source === "ciqual" || a.source === "perso" ? 0 : 200) + base + Math.min(150, n.length);
  };
  const locaux = [...(trouves ?? [])].sort((a, b) => rang(a) - rang(b));

  if (!options.distant || !fetchImpl) return { aliments: locaux.slice(0, limite).map(versSortie), open_food_facts: "ignore" };
  try {
    // Produits vendus en France, par pertinence ; à pertinence égale, les plus scannés (donc les plus courants) d'abord.
    const question = `${requete.trim().replace(/["():]/g, " ")} countries:"en:france"`;
    const url = `${OFF_RECHERCHE}?q=${encodeURIComponent(question)}&langs=fr&page_size=24&fields=${CHAMPS_OFF}`;
    const produits = await interrogerOff(url, fetchImpl);
    const lignes = produits.map(depuisOpenFoodFacts).filter((x): x is TablesInsert<"aliments"> => x !== null);
    // Open Food Facts renvoie large : les produits dont le nom contient vraiment les mots cherchés passent devant.
    const contient = (l: TablesInsert<"aliments">) => mots.every((m) => l.nom_recherche.includes(m));
    const nouveaux = lignes.filter((l) => !locaux.some((a) => a.id === l.id)).sort((a, b) => Number(contient(b)) - Number(contient(a)));
    if (lignes.length) await db.from("aliments").upsert(lignes, { onConflict: "id" });
    // Génériques d'abord (quelques-uns), puis les produits de marque, puis le reste.
    const tete = locaux.filter((a) => a.source === "ciqual").slice(0, 8);
    const reste = locaux.filter((a) => !tete.includes(a));
    const fusion = [...tete.map(versSortie), ...nouveaux.map(versSortie), ...reste.map(versSortie)];
    return { aliments: fusion.slice(0, limite + 10), open_food_facts: "consulte" };
  } catch {
    return { aliments: locaux.slice(0, limite).map(versSortie), open_food_facts: "indisponible" };
  }
}

/** Un aliment par son identifiant, ou `null`. */
export async function aliment(db: KvaliaClient, id: string): Promise<AlimentSortie | null> {
  const { data, error } = await db.from("aliments").select(COLONNES).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? versSortie(data) : null;
}

// ---------- Aliments perso (ajoutés à la main ou par l'agent) ----------

export const AlimentEntree = z.object({
  nom: z.string().trim().min(1).max(200),
  marque: z.string().trim().max(80).nullable().optional(),
  kcal: z.number().min(0).max(900).describe("kcal pour 100 g (ou 100 ml)"),
  prot: z.number().min(0).max(100).default(0).describe("protéines, g pour 100 g"),
  gluc: z.number().min(0).max(100).default(0).describe("glucides, g pour 100 g"),
  lip: z.number().min(0).max(100).default(0).describe("lipides, g pour 100 g"),
  fibres: z.number().min(0).max(100).nullable().optional(),
  portion_g: z.number().positive().max(2000).nullable().optional().describe("Portion usuelle en grammes (un pot, une tranche…)"),
  portion_nom: z.string().trim().max(40).nullable().optional().describe("Nom de la portion : « 1 pot », « 1 tranche »"),
  code_barres: z
    .string()
    .regex(/^\d{8,14}$/)
    .nullable()
    .optional(),
});
export type AlimentEntree = z.input<typeof AlimentEntree>;

/** Ajoute un aliment perso à la base (valeurs pour 100 g). Il se retrouve ensuite par chercher_aliment, comme les autres. */
export async function creerAliment(db: KvaliaClient, userId: string, brut: AlimentEntree): Promise<AlimentSortie> {
  const e = AlimentEntree.parse(brut);
  const ligne: TablesInsert<"aliments"> = {
    id: `perso:${globalThis.crypto.randomUUID()}`,
    source: "perso",
    nom: e.nom,
    nom_recherche: normaliser(`${e.nom} ${e.marque ?? ""}`),
    marque: e.marque || null,
    kcal: e.kcal,
    prot: e.prot,
    gluc: e.gluc,
    lip: e.lip,
    fibres: e.fibres ?? null,
    portion_g: e.portion_g ?? null,
    portion_nom: e.portion_nom || null,
    code_barres: e.code_barres ?? null,
    cree_par: userId,
  };
  const { error } = await db.from("aliments").insert(ligne);
  if (error) throw error;
  return versSortie(ligne);
}

/** Les aliments favoris de l'utilisateur, par ordre alphabétique. */
export async function listerAlimentsFavoris(db: KvaliaClient, userId: string): Promise<AlimentSortie[]> {
  const ids = [...(await alimentsFavoris(db, userId))];
  if (!ids.length) return [];
  const { data, error } = await db.from("aliments").select(COLONNES).in("id", ids);
  if (error) throw error;
  return (data ?? []).map((a) => ({ ...versSortie(a), favori: true })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
}

/** Met un aliment en favori, ou l'en retire. */
export async function marquerAlimentFavori(db: KvaliaClient, userId: string, alimentId: string, favori: boolean) {
  if (!favori) {
    const { error } = await db.from("aliments_favoris").delete().eq("user_id", userId).eq("aliment_id", alimentId);
    if (error) throw error;
    return;
  }
  if (!(await aliment(db, alimentId))) throw new Error("Aliment introuvable : relance la recherche.");
  const { error } = await db.from("aliments_favoris").upsert({ user_id: userId, aliment_id: alimentId }, { onConflict: "user_id,aliment_id" });
  if (error) throw error;
}
