import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chercherAliments, codeBarresDepuisScan, creerAliment, depuisOpenFoodFacts, normaliser, portionsAliment, uniteAliment } from "../src/aliments";
import {
  ajouterAuJournal,
  cibleMacros,
  creerRecette,
  creerRepasEnregistre,
  derniersRepas,
  journalDuJour,
  listerFavoris,
  listerRecettes,
  listerRepasEnregistres,
  marquerFavori,
  modifierRecette,
  noterRepasEnregistre,
  parcoursRepas,
  repeterRepas,
  repasDuMoment,
  supprimerDuJournal,
} from "../src/nutrition";
import { ajusterElement, estimerRepasPhoto, nettoyerEstimation } from "../src/photo";
import { executer } from "../src/actions";
import { USER, fausseDb } from "./fausse-db";

// « Maintenant » = mercredi 18 nov. 2026, 16 h 30 à Paris (l'heure de l'encas).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T15:30:00Z"));
});
afterEach(() => vi.useRealTimers());

const aliments = () => [
  {
    id: "ciqual:9125",
    source: "ciqual",
    nom: "Riz basmati, cuit, non salé",
    nom_recherche: "riz basmati cuit non sale",
    kcal: 117,
    prot: 2.7,
    gluc: 25,
    lip: 0.3,
    fibres: 0.6,
  },
  {
    id: "ciqual:9119",
    source: "ciqual",
    nom: "Riz thaï ou basmati, cru",
    nom_recherche: "riz thai ou basmati cru",
    kcal: 353,
    prot: 7,
    gluc: 78,
    lip: 0.6,
    fibres: 1,
  },
  { id: "ciqual:13005", source: "ciqual", nom: "Banane, pulpe, crue", nom_recherche: "banane pulpe crue", kcal: 90, prot: 1.1, gluc: 20, lip: 0.2, fibres: 2 },
];
const base = (plus: Record<string, any[]> = {}) =>
  fausseDb({
    aliments: aliments(),
    journal_repas: [],
    recettes: [],
    repas_enregistres: [],
    aliments_favoris: [],
    seances: [],
    programmes: [],
    profils: [{ id: USER, reglages: { nutrition: { cible_kcal: 2400, proteines_g: 160, ajuster_avec_sport: true } } }],
    ...plus,
  });

describe("aliments", () => {
  it("normalise : minuscules, sans accents ni ponctuation", () => {
    expect(normaliser("Pâtes à l'Œuf, crues")).toBe("pates a l oeuf crues");
    expect(normaliser("  Skyr   NATURE 0% ")).toBe("skyr nature 0");
  });

  it("recherche locale : tous les mots, le nom qui commence par la recherche d'abord", async () => {
    const r = await chercherAliments(base(), "riz basmati");
    expect(r.open_food_facts).toBe("ignore");
    expect(r.aliments.map((a) => a.id)).toEqual(["ciqual:9125", "ciqual:9119"]);
    expect((await chercherAliments(base(), "banane crue")).aliments).toHaveLength(1);
    expect((await chercherAliments(base(), "x")).aliments).toEqual([]);
  });

  it("Open Food Facts complète avec les produits de marque et les met en cache ; hors ligne, la base suffit", async () => {
    const db = base();
    const off = {
      code: "3329770077003",
      product_name_fr: "Skyr nature 0%",
      brands: "Yoplait, Autre",
      serving_quantity: "140",
      nutriscore_grade: "a",
      nutriments: { "energy-kcal_100g": 57, proteins_100g: 9.5, carbohydrates_100g: 3.6, fat_100g: 0.5 },
    };
    const fetch = async () => ({ ok: true, json: async () => ({ products: [off, { code: "1", product_name: "Sans énergie", nutriments: {} }] }) });
    const r = await chercherAliments(db, "skyr", { distant: true, fetch });
    expect(r.open_food_facts).toBe("consulte");
    expect(r.aliments).toEqual([expect.objectContaining({ id: "off:3329770077003", marque: "Yoplait", kcal: 57, portion_g: 140, nutriscore: "a" })]);
    expect(db.tables.aliments.some((a: any) => a.id === "off:3329770077003")).toBe(true);
    const panne = await chercherAliments(db, "riz", { distant: true, fetch: async () => Promise.reject(new Error("réseau")) });
    expect(panne.open_food_facts).toBe("indisponible");
    expect(panne.aliments.length).toBeGreaterThan(0);
    expect(depuisOpenFoodFacts({ code: "2", product_name: "Trop", nutriments: { "energy-kcal_100g": 4000 } })).toBeNull();
  });

  it("code-barres : la base d'abord, sinon la fiche Open Food Facts", async () => {
    const db = base();
    const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ product: { product_name: "Barre", nutriments: { "energy-kcal_100g": 400 } } }) }));
    expect((await chercherAliments(db, "3017620422003", { fetch })).aliments[0]).toMatchObject({ id: "off:3017620422003", kcal: 400 });
    await chercherAliments(db, "3017620422003", { fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("classement : l'aliment lui-même avant ses dérivés, la forme de base d'abord ; « œuf » se cherche comme « oeuf »", async () => {
    const db = base({
      aliments: [
        ...aliments(),
        { id: "ciqual:2366", source: "ciqual", nom: "Nectar de banane", nom_recherche: "nectar de banane", kcal: 57, prot: 0.3, gluc: 13, lip: 0.1 },
        { id: "ciqual:13089", source: "ciqual", nom: "Banane, pulpe, sèche", nom_recherche: "banane pulpe seche", kcal: 365, prot: 3, gluc: 80, lip: 1 },
        { id: "off:1", source: "off", nom: "Banane", marque: "Bio", nom_recherche: "banane bio", kcal: 89, prot: 1, gluc: 20, lip: 0.3 },
        { id: "ciqual:22000", source: "ciqual", nom: "Oeuf, cru", nom_recherche: "oeuf cru", kcal: 140, prot: 12.7, gluc: 0.3, lip: 9.8 },
      ],
    });
    expect((await chercherAliments(db, "banane")).aliments.map((a) => a.id)).toEqual(["ciqual:13005", "ciqual:13089", "off:1", "ciqual:2366"]);
    expect((await chercherAliments(db, "œuf")).aliments[0]).toMatchObject({ id: "ciqual:22000", portions: [{ nom: "1 œuf", quantite: 55 }], unite: "g" });
  });

  it("unité et portions : liquides en ml, portions d'usage, portion déclarée par le produit", () => {
    expect(uniteAliment({ nom: "Lait demi-écrémé, UHT", sous_groupe: "laits" })).toBe("ml");
    expect(uniteAliment({ nom: "Lait en poudre, entier", sous_groupe: "laits" })).toBe("g");
    expect(uniteAliment({ nom: "Jus d'orange, à base de concentré" })).toBe("ml");
    expect(uniteAliment({ nom: "Orange", portion_nom: "33 cl" })).toBe("ml");
    expect(uniteAliment({ nom: "Banane, pulpe, crue" })).toBe("g");
    expect(portionsAliment({ nom: "Banane, pulpe, crue" })).toEqual([{ nom: "1 banane", quantite: 120 }]);
    expect(portionsAliment({ nom: "Banane, pulpe, sèche" })).toEqual([]);
    expect(portionsAliment({ nom: "Oeuf, blanc (blanc d'oeuf), cru" })).toEqual([{ nom: "1 blanc", quantite: 33 }]);
    expect(portionsAliment({ nom: "Pain de mie, courant" })).toEqual([{ nom: "1 tranche", quantite: 28 }]);
    expect(portionsAliment({ nom: "Lait demi-écrémé, UHT", sous_groupe: "laits" })).toEqual([
      { nom: "1 verre", quantite: 200 },
      { nom: "1 bol", quantite: 300 },
    ]);
    // Le produit déclare sa portion : elle passe devant celle d'usage.
    expect(portionsAliment({ nom: "Pain de mie", portion_g: 39.3, portion_nom: "39.3 g (1 tranche)" })).toEqual([
      { nom: "1 tranche", quantite: 39.3 },
      { nom: "1 tranche", quantite: 28 },
    ]);
    expect(portionsAliment({ nom: "Poulet, viande, crue" })).toEqual([]);
  });

  it("Open Food Facts, nouveau moteur : marques en liste, conditionnement repris quand la portion manque", () => {
    const l = depuisOpenFoodFacts({
      code: "3",
      product_name: "Orange",
      brands: ["xx:Sans marque", "xx:Joker"],
      quantity: "33 cl",
      nutriments: { "energy-kcal_100g": 45 },
    });
    expect(l).toMatchObject({ id: "off:3", marque: "Joker", portion_nom: "33 cl", portion_g: null });
  });

  it("scan : codes EAN / UPC et QR codes GS1 → code à chercher ; le reste est ignoré", () => {
    expect(codeBarresDepuisScan(" 3017620422003 ")).toBe("3017620422003");
    expect(codeBarresDepuisScan("96385074")).toBe("96385074");
    expect(codeBarresDepuisScan("https://id.gs1.org/01/03017620422003/10/LOT1?17=270101")).toBe("3017620422003");
    expect(codeBarresDepuisScan("(01)03017620422003(17)270101")).toBe("3017620422003");
    expect(codeBarresDepuisScan("https://exemple.fr/promo")).toBeNull();
    expect(codeBarresDepuisScan("1234")).toBeNull();
  });

  it("code-barres : un UPC à 12 chiffres retrouve la fiche rangée sur 13 ; énergie en kJ convertie", async () => {
    const db = base();
    const fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({ product: { code: "0012345678905", product_name: "Beurre de cacahuète", nutriments: { "energy-kj_100g": 2510 } } }),
    }));
    expect((await chercherAliments(db, "012345678905", { fetch })).aliments[0]).toMatchObject({ id: "off:0012345678905", kcal: 600 });
    expect((await chercherAliments(db, "012345678905", { fetch })).aliments).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("journal", () => {
  it("un aliment : macros = valeurs pour 100 g × quantité, figées dans la ligne ; repas du moment par défaut", async () => {
    const db = base();
    const l = await ajouterAuJournal(db, USER, { aliment_id: "ciqual:9125", quantite_g: 200 });
    expect(l).toMatchObject({ jour: "2026-11-18", repas: "encas", kcal: 234, prot: 5.4, gluc: 50 });
    expect(db.tables.journal_repas[0]).toMatchObject({ aliment_id: "ciqual:9125", quantite_g: 200, user_id: USER });
  });

  it("saisie libre et recette ; le journal regroupe par repas et calcule le reste", async () => {
    const db = base();
    const poulet = await creerRecette(db, USER, { nom: "Poulet riz", repas: ["dejeuner"], kcal: 520, prot: 45, gluc: 60, lip: 9 });
    await ajouterAuJournal(db, USER, { repas: "dejeuner", recette_id: poulet.id, portions: 1.5 });
    await ajouterAuJournal(db, USER, { repas: "petit_dej", libelle: "Croissant", kcal: 230, prot: 5 });
    const j = await journalDuJour(db, USER, "2026-11-18");
    expect(j.repas.map((r) => r.repas)).toEqual(["petit_dej", "collation", "dejeuner", "encas", "diner"]);
    expect(j.repas[2].kcal).toBe(Math.round(poulet.kcal * 1.5));
    expect(j.consomme).toBe(230 + Math.round(poulet.kcal * 1.5));
    expect(j.reste).toBe(2400 - j.consomme);
    expect(j.macros_cible).toEqual(cibleMacros(2400, 160));
    const id = j.repas[0].lignes[0].id;
    expect(await supprimerDuJournal(db, USER, id)).toEqual({ id, supprime: true });
    expect((await journalDuJour(db, USER, "2026-11-18")).repas[0].lignes).toHaveLength(0);
    await expect(ajouterAuJournal(db, USER, { libelle: "Sans calories" })).rejects.toThrow(/aliment|recette|saisie/);
  });

  it("le repas du moment suit l'heure de Paris", () => {
    expect(repasDuMoment(new Date("2026-11-18T06:30:00Z"))).toBe("petit_dej");
    expect(repasDuMoment(new Date("2026-11-18T10:00:00Z"))).toBe("collation");
    expect(repasDuMoment(new Date("2026-11-18T12:00:00Z"))).toBe("dejeuner");
    expect(repasDuMoment(new Date("2026-11-18T16:00:00Z"))).toBe("encas");
    expect(repasDuMoment(new Date("2026-11-18T19:30:00Z"))).toBe("diner");
  });
});

describe("ma base : aliments perso, recettes, repas enregistrés, favoris", () => {
  it("un aliment perso se retrouve à la recherche et se note comme les autres", async () => {
    const db = base();
    const a = await executer(
      "creer_aliment",
      { nom: "Skyr nature", marque: "Maison", kcal: 62, prot: 11, gluc: 4, lip: 0.2, portion_g: 150, portion_nom: "1 pot" },
      { db, userId: USER },
    );
    expect(a.id).toMatch(/^perso:/);
    expect(a).toMatchObject({ source: "perso", portion_g: 150, favori: false });
    const r = await chercherAliments(db, "skyr maison", { distant: false });
    expect(r.aliments.map((x) => x.id)).toEqual([a.id]);
    // Sans quantité : la portion usuelle.
    const l = await ajouterAuJournal(db, USER, { aliment_id: a.id });
    expect(l).toMatchObject({ libelle: "Skyr nature · Maison", kcal: 93, prot: 16.5 });
    await expect(creerAliment(db, USER, { nom: " ", kcal: 10 })).rejects.toThrow();
  });

  it("une recette avec ingrédients : macros par portion calculées depuis les aliments ; modifier les recalcule", async () => {
    const db = base();
    const r = await executer(
      "creer_recette",
      {
        nom: "Riz banane",
        repas: ["petit_dej"],
        portions: 2,
        ingredients: [
          { aliment_id: "ciqual:9125", quantite_g: 300 },
          { aliment_id: "ciqual:13005", quantite_g: 200 },
        ],
        etapes: ["Mélanger."],
      },
      { db, userId: USER },
    );
    // (117 × 3 + 90 × 2) / 2 = 265,5 kcal ; protéines (2,7 × 3 + 1,1 × 2) / 2 = 5,15
    expect(r).toMatchObject({ nom: "Riz banane", portions: 2, kcal: 266, prot: 5, favori: false, etapes: ["Mélanger."] });
    expect(r.ingredients).toEqual([
      { aliment_id: "ciqual:9125", nom: "Riz basmati, cuit, non salé", g: 300 },
      { aliment_id: "ciqual:13005", nom: "Banane, pulpe, crue", g: 200 },
    ]);
    const m = await modifierRecette(db, USER, { id: r.id, portions: 1, nom: "Riz banane XL" });
    expect(m).toMatchObject({ nom: "Riz banane XL", portions: 1, kcal: 531 });
    expect(m.ingredients).toHaveLength(2);
    const l = await ajouterAuJournal(db, USER, { recette_id: r.id, portions: 0.5, repas: "petit_dej" });
    expect(l.kcal).toBe(266);
    await expect(creerRecette(db, USER, { nom: "Vide" })).rejects.toThrow(/ingrédients|kcal/);
    await expect(creerRecette(db, USER, { nom: "Fantôme", ingredients: [{ aliment_id: "ciqual:0", quantite_g: 100 }] })).rejects.toThrow(/introuvable/);
  });

  it("lister_recettes : seulement les siennes (plus de recettes de départ), favoris d'abord ; supprimer la retire sans toucher au journal", async () => {
    const db = base({ recettes: [{ id: "r-base", user_id: USER, nom: "Ancienne recette de départ", ref: "base:porridge", kcal: 400, repas: ["petit_dej"] }] });
    const a = await creerRecette(db, USER, { nom: "Omelette", repas: ["diner"], kcal: 320, prot: 24 });
    const b = await creerRecette(db, USER, { nom: "Wrap poulet", kcal: 450, prot: 35 });
    await marquerFavori(db, USER, { genre: "recette", id: b.id });
    await ajouterAuJournal(db, USER, { recette_id: a.id });
    const toutes = await executer("lister_recettes", {}, { db, userId: USER });
    expect(toutes.map((r) => [r.nom, r.favori, r.utilisations])).toEqual([
      ["Wrap poulet", true, 0],
      ["Omelette", false, 1],
    ]);
    // Une recette sans repas précisé a sa place partout.
    expect((await listerRecettes(db, USER, { repas: "petit_dej" })).map((r) => r.nom)).toEqual(["Wrap poulet"]);
    expect((await listerRecettes(db, USER, { favoris: true })).map((r) => r.nom)).toEqual(["Wrap poulet"]);
    expect(await executer("supprimer_recette", { id: a.id }, { db, userId: USER })).toEqual({ id: a.id, supprime: true });
    expect((await listerRecettes(db, USER)).map((r) => r.nom)).toEqual(["Wrap poulet"]);
    expect((await journalDuJour(db, USER)).consomme).toBe(320);
  });

  it("un repas enregistré : des éléments aux macros figées, noté d'un geste au journal", async () => {
    const db = base();
    const omelette = await creerRecette(db, USER, { nom: "Omelette", kcal: 320, prot: 24 });
    const r = await executer(
      "creer_repas",
      {
        nom: "Petit-déj habituel",
        repas: "petit_dej",
        elements: [{ aliment_id: "ciqual:13005", quantite_g: 120 }, { recette_id: omelette.id }, { libelle: "Café au lait", kcal: 60, prot: 3 }],
      },
      { db, userId: USER },
    );
    expect(r).toMatchObject({ nom: "Petit-déj habituel", repas: "petit_dej", favori: false, kcal: 108 + 320 + 60 });
    expect(r.elements.map((e) => e.libelle)).toEqual(["Banane, pulpe, crue", "Omelette", "Café au lait"]);
    const note = await executer("noter_repas", { repas_id: r.id }, { db, userId: USER });
    expect(note).toMatchObject({ jour: "2026-11-18", repas: "petit_dej", lignes: 3, kcal: 488 });
    const j = await journalDuJour(db, USER);
    expect(j.repas[0].lignes.map((l) => l.libelle)).toEqual(["Banane, pulpe, crue", "Omelette", "Café au lait"]);
    expect(j.repas[0].lignes[0].quantite_g).toBe(120);
    expect(j.consomme).toBe(488);
    // Un autre repas, un autre jour.
    expect(await noterRepasEnregistre(db, USER, { repas_id: r.id, repas: "diner", jour: "2026-11-19" })).toMatchObject({ jour: "2026-11-19", repas: "diner" });
    const m = await executer("modifier_repas", { id: r.id, nom: "Petit-déj léger", elements: [{ libelle: "Café", kcal: 5 }] }, { db, userId: USER });
    expect(m).toMatchObject({ nom: "Petit-déj léger", kcal: 5, repas: "petit_dej" });
    expect(await executer("supprimer_repas", { id: r.id }, { db, userId: USER })).toEqual({ id: r.id, supprime: true });
    expect(await listerRepasEnregistres(db, USER)).toEqual([]);
    await expect(creerRepasEnregistre(db, USER, { nom: "Rien" })).rejects.toThrow(/éléments|depuis/);
  });

  it("enregistrer un repas depuis le journal : ce qui a été noté ce jour-là à ce repas", async () => {
    const db = base();
    await ajouterAuJournal(db, USER, { repas: "dejeuner", aliment_id: "ciqual:9125", quantite_g: 200 });
    await ajouterAuJournal(db, USER, { repas: "dejeuner", libelle: "Poulet grillé", kcal: 250, prot: 45 });
    await ajouterAuJournal(db, USER, { repas: "diner", libelle: "Soupe", kcal: 150 });
    const r = await creerRepasEnregistre(db, USER, { nom: "Poulet riz", depuis: { jour: "2026-11-18", repas: "dejeuner" } });
    expect(r).toMatchObject({ repas: "dejeuner", kcal: 234 + 250 });
    expect(r.elements.map((e) => [e.libelle, e.aliment_id, e.quantite_g])).toEqual([
      ["Riz basmati, cuit, non salé", "ciqual:9125", 200],
      ["Poulet grillé", null, null],
    ]);
    await expect(creerRepasEnregistre(db, USER, { nom: "Vide", depuis: { jour: "2026-11-17", repas: "dejeuner" } })).rejects.toThrow(/Rien de noté/);
  });

  it("favoris : aliments, recettes et repas ; les aliments favoris sortent en tête de recherche", async () => {
    const db = base();
    const ctx = { db, userId: USER };
    const recette = await creerRecette(db, USER, { nom: "Omelette", kcal: 320 });
    const repas = await creerRepasEnregistre(db, USER, { nom: "Encas", elements: [{ libelle: "Amandes", kcal: 180 }] });
    expect(await executer("marquer_favori", { genre: "aliment", id: "ciqual:9119" }, ctx)).toEqual({ genre: "aliment", id: "ciqual:9119", favori: true });
    await executer("marquer_favori", { genre: "aliment", id: "ciqual:9119" }, ctx); // deux fois : toujours un seul favori
    await executer("marquer_favori", { genre: "recette", id: recette.id }, ctx);
    await executer("marquer_favori", { genre: "repas", id: repas.id }, ctx);
    const f = await executer("lister_favoris", {}, ctx);
    expect(f.aliments.map((a) => [a.id, a.favori])).toEqual([["ciqual:9119", true]]);
    expect(f.recettes.map((r) => r.nom)).toEqual(["Omelette"]);
    expect(f.repas.map((r) => r.nom)).toEqual(["Encas"]);
    // Sans favori, le riz cuit sort d'abord ; avec, le favori passe devant.
    const r = await executer("chercher_aliment", { requete: "riz basmati", distant: false }, ctx);
    expect(r.aliments.map((a) => [a.id, a.favori])).toEqual([
      ["ciqual:9119", true],
      ["ciqual:9125", false],
    ]);
    await executer("marquer_favori", { genre: "aliment", id: "ciqual:9119", favori: false }, ctx);
    await marquerFavori(db, USER, { genre: "repas", id: repas.id, favori: false });
    expect(await listerFavoris(db, USER)).toMatchObject({ aliments: [], repas: [] });
    await expect(marquerFavori(db, USER, { genre: "aliment", id: "ciqual:0" })).rejects.toThrow(/introuvable/);
    await expect(marquerFavori(db, USER, { genre: "recette", id: "11111111-1111-4111-8111-111111111111" })).rejects.toThrow(/introuvable/);
  });
});

describe("parcours du jour", () => {
  const journal = (saisis: Record<string, number>) => ({
    repas: (["petit_dej", "collation", "dejeuner", "encas", "diner"] as const).map((r) => ({ repas: r, kcal: saisis[r] ?? 0, lignes: saisis[r] ? [{}] : [] })),
  });

  it("états : noté, passé sans rien, maintenant, à venir", () => {
    const p = parcoursRepas(journal({ petit_dej: 500 }), "dejeuner");
    expect(p.focus).toBe("dejeuner");
    expect(p.repas.map((r) => r.etat)).toEqual(["note", "passe", "maintenant", "a_venir", "a_venir"]);
  });

  it("un autre jour qu'aujourd'hui : rien n'est « maintenant », les repas vides sont passés", () => {
    const p = parcoursRepas(journal({ diner: 700 }), null);
    expect(p.focus).toBeNull();
    expect(p.repas.map((r) => r.etat)).toEqual(["passe", "passe", "passe", "passe", "note"]);
  });

  it("refaire un repas : recopie la dernière occurrence, macros comprises ; erreur claire s'il n'y a rien", async () => {
    const ligne = (jour: string, repas: string, libelle: string, kcal: number) => ({
      user_id: USER,
      jour,
      repas,
      libelle,
      kcal,
      prot: 10,
      gluc: 20,
      lip: 5,
      portions: 1,
    });
    const db = base({
      journal_repas: [
        ligne("2026-11-15", "petit_dej", "Vieux porridge", 400),
        ligne("2026-11-17", "petit_dej", "Skyr", 120),
        ligne("2026-11-17", "petit_dej", "Banane", 90),
        ligne("2026-11-17", "diner", "Poulet riz", 650),
      ],
    });
    const derniers = await derniersRepas(db, USER, "2026-11-18");
    expect(derniers.petit_dej).toEqual({ jour: "2026-11-17", kcal: 210, libelles: ["Skyr", "Banane"] });
    expect(derniers.dejeuner).toBeUndefined();
    const r = await executer("repeter_repas", { repas: "petit_dej" }, { db, userId: USER });
    expect(r).toEqual({ jour: "2026-11-18", repas: "petit_dej", depuis: "2026-11-17", lignes: 2, kcal: 210 });
    const j = await journalDuJour(db, USER, "2026-11-18");
    expect(j.repas[0]).toMatchObject({ kcal: 210 });
    expect(j.repas[0].lignes.map((l) => l.libelle)).toEqual(["Skyr", "Banane"]);
    await expect(repeterRepas(db, USER, { repas: "dejeuner" })).rejects.toThrow("rien à refaire");
  });
});

describe("photo d'un repas", () => {
  const image_base64 = "A".repeat(200);
  const vu = {
    est_un_repas: true,
    plat: "Poulet, riz et brocolis",
    elements: [
      { libelle: "Blanc de poulet grillé", quantite_g: 150, kcal: 248, prot: 46, gluc: 0, lip: 5.4 },
      // Calories annoncées incohérentes avec les macros (≈ 234) : recalculées.
      { libelle: "Riz basmati cuit", quantite_g: 180, kcal: 900, prot: 4.9, gluc: 52, lip: 0.7 },
      { libelle: "", quantite_g: 50, kcal: 10, prot: 0, gluc: 2, lip: 0 },
      { libelle: "Brocolis vapeur", quantite_g: 0, kcal: 0, prot: 0, gluc: 0, lip: 0 },
    ],
    confiance: "moyenne",
    remarque: "Huile de cuisson non visible.",
  };

  it("nettoie la réponse du modèle : éléments vides écartés, calories recalculées si incohérentes, total", async () => {
    const analyseur = vi.fn(async () => vu);
    const r = await executer("estimer_repas_photo", { image_base64, precision: "riz basmati" }, { db: base(), userId: USER, vision: analyseur });
    expect(analyseur).toHaveBeenCalledWith({ donnees: image_base64, type: "image/jpeg", precision: "riz basmati" });
    expect(r.elements.map((e) => e.libelle)).toEqual(["Blanc de poulet grillé", "Riz basmati cuit"]);
    expect(r.elements[1].kcal).toBe(234);
    expect(r.total).toEqual({ kcal: 482, prot: 50.9, gluc: 52, lip: 6.1 });
    expect(r.confiance).toBe("moyenne");
  });

  it("pas un repas, réponse hors schéma ou analyse non configurée : erreurs claires", async () => {
    expect(() => nettoyerEstimation({ ...vu, est_un_repas: false, elements: [] })).toThrow("pas de repas");
    expect(() => nettoyerEstimation({ plat: "?" })).toThrow();
    await expect(estimerRepasPhoto(undefined, { image_base64 })).rejects.toThrow("ANTHROPIC_API_KEY");
  });

  it("ajuster la quantité d'un élément : calories et macros suivent en proportion", () => {
    expect(ajusterElement({ libelle: "Riz", quantite_g: 180, kcal: 234, prot: 4.9, gluc: 52, lip: 0.7 }, 90)).toEqual({
      libelle: "Riz",
      quantite_g: 90,
      kcal: 117,
      prot: 2.5,
      gluc: 26,
      lip: 0.4,
    });
  });
});
