import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  REPERES_COMPLEMENTS,
  creerComplement,
  libelleDose,
  listerComplements,
  modifierComplement,
  noterComplement,
  pilulierDuJour,
  repereComplement,
  serieComplement,
} from "../src/complements";
import { executer } from "../src/actions";
import { USER, fausseDb } from "./fausse-db";

// « Aujourd'hui » = mercredi 18 nov. 2026 (Paris).
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-18T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

const base = () => fausseDb({ complements: [], complements_prises: [] });
const ctx = (db: any) => ({ db, userId: USER });

describe("repères", () => {
  it("reconnaît les compléments courants, quelle que soit la façon de les écrire", () => {
    expect(repereComplement("créatine")).toMatchObject({ nom: "Créatine", dose: 5, unite: "g", moment: "libre" });
    expect(repereComplement("D3")?.nom).toBe("Vitamine D3");
    expect(repereComplement("Vit K2")?.nom).toBe("Vitamine K2 (MK-7)");
    expect(repereComplement("mk7")?.moment).toBe("matin");
    expect(repereComplement("Vitamine D3 Nutrimuscle")?.nom).toBe("Vitamine D3");
    expect(repereComplement("Magnésium bisglycinate")?.moment).toBe("soir");
    expect(repereComplement("spiruline")).toBeNull();
    expect(repereComplement("d")).toBeNull();
  });

  it("chaque repère a une dose, un moment et une phrase ; aucun alias en double", () => {
    const alias = REPERES_COMPLEMENTS.flatMap((r) => r.alias);
    expect(new Set(alias).size).toBe(alias.length);
    for (const r of REPERES_COMPLEMENTS) {
      expect(r.dose).toBeGreaterThan(0);
      expect(r.conseil.length).toBeGreaterThan(20);
      expect(repereComplement(r.nom)?.nom).toBe(r.nom);
    }
  });

  it("libelleDose : unité, pluriel des unités comptables, séparateur français", () => {
    expect(libelleDose(5, "g")).toBe("5 g");
    expect(libelleDose(2, "gélule")).toBe("2 gélules");
    expect(libelleDose(1, "gélule")).toBe("1 gélule");
    expect(libelleDose(2.5, "mg")).toBe("2,5 mg");
    expect(libelleDose(null, null)).toBe("");
    expect(libelleDose(2000, "UI")).toMatch(/^2.000 UI$/);
  });
});

describe("créer un complément", () => {
  it("un complément connu sans dose prend son repère : dose, unité, moment ; tous les jours", async () => {
    const db = base();
    const c = await executer("creer_complement", { nom: "Créatine" }, ctx(db));
    expect(c).toMatchObject({ nom: "Créatine", dose: 5, unite: "g", libelle_dose: "5 g", moment: "libre", libelle_jours: "Tous les jours" });
    expect(c.repere).toMatch(/3 à 5 g/);
    expect(db.tables.complements[0]).toMatchObject({ user_id: USER, actif: true, jours_semaine: [0, 1, 2, 3, 4, 5, 6] });
  });

  it("ce qu'on donne passe avant le repère ; un complément inconnu n'a pas de dose inventée", async () => {
    const db = base();
    const d3 = await creerComplement(db, USER, { nom: "Vitamine D3", dose: 4000, unite: "UI", moment: "soir", jours_semaine: [0], note: "avec le dîner" });
    expect(d3).toMatchObject({ dose: 4000, unite: "UI", moment: "soir", libelle_jours: "dim." });
    // Dose donnée sans unité : on ne plaque pas l'unité du repère dessus.
    expect(await creerComplement(db, USER, { nom: "Magnésium", dose: 2 })).toMatchObject({ dose: 2, unite: null, moment: "soir" });
    const inconnu = await creerComplement(db, USER, { nom: "Spiruline" });
    expect(inconnu).toMatchObject({ dose: null, unite: null, libelle_dose: "", moment: "libre", repere: null });
  });
});

describe("pilulier du jour", () => {
  const pilulier = async () => {
    const db = base();
    const d3 = await creerComplement(db, USER, { nom: "Vitamine D3" });
    const k2 = await creerComplement(db, USER, { nom: "K2" });
    const crea = await creerComplement(db, USER, { nom: "Créatine" });
    const mag = await creerComplement(db, USER, { nom: "Magnésium" });
    // Une fois par semaine, le dimanche : pas aujourd'hui (mercredi).
    const hebdo = await creerComplement(db, USER, { nom: "Oméga-3", jours_semaine: [0] });
    return { db, d3, k2, crea, mag, hebdo };
  };

  it("range les compléments du jour du matin au coucher ; ceux d'un autre jour n'y sont pas", async () => {
    const { db } = await pilulier();
    const tous = await executer("lister_complements", {}, ctx(db));
    expect(tous.map((c) => [c.nom, c.du_jour])).toEqual([
      ["K2", true],
      ["Vitamine D3", true],
      ["Oméga-3", false],
      ["Magnésium", true],
      ["Créatine", true],
    ]);
    const p = pilulierDuJour(await listerComplements(db, USER));
    expect(p).toMatchObject({ total: 4, pris: 0 });
    expect(p.groupes.map((g) => [g.court, g.complements.map((c) => c.nom)])).toEqual([
      ["Matin", ["K2", "Vitamine D3"]],
      ["Soir", ["Magnésium"]],
      ["Dans la journée", ["Créatine"]],
    ]);
    expect(pilulierDuJour(await listerComplements(db, USER, "2026-11-22")).total).toBe(5);
  });

  it("cocher un complément, tout un moment, ou tout le jour ; décocher", async () => {
    const { db, crea, hebdo } = await pilulier();
    expect(await executer("noter_complement", { complement_id: crea.id }, ctx(db))).toEqual({ jour: "2026-11-18", notes: ["Créatine"], pris: 1, total: 4 });
    // Deux fois : toujours une seule prise.
    await noterComplement(db, USER, { complement_id: crea.id });
    expect(db.tables.complements_prises).toHaveLength(1);
    expect(await noterComplement(db, USER, { moment: "matin" })).toMatchObject({ notes: ["K2", "Vitamine D3"], pris: 3, total: 4 });
    expect(await noterComplement(db, USER, { tous: true })).toMatchObject({ pris: 4, total: 4 });
    expect(await noterComplement(db, USER, { complement_id: crea.id, pris: false })).toMatchObject({ pris: 3 });
    expect((await listerComplements(db, USER)).find((c) => c.id === crea.id)?.pris).toBe(false);
    // Hier se coche encore ; demain non ; un complément qui ne se prend pas ce jour-là non plus.
    expect((await noterComplement(db, USER, { tous: true, jour: "2026-11-17" })).pris).toBe(4);
    await expect(noterComplement(db, USER, { tous: true, jour: "2026-11-19" })).rejects.toThrow(/à venir/);
    await expect(noterComplement(db, USER, { complement_id: hebdo.id })).rejects.toThrow(/ne se prend pas/);
    await expect(noterComplement(db, USER, {})).rejects.toThrow(/quoi cocher/);
  });

  it("série : les jours de prise tenus d'affilée ; aujourd'hui pas encore coché ne la casse pas", async () => {
    const { db, crea } = await pilulier();
    for (const jour of ["2026-11-15", "2026-11-16", "2026-11-17"]) await noterComplement(db, USER, { complement_id: crea.id, jour });
    const serie = async () => (await listerComplements(db, USER)).find((c) => c.id === crea.id)?.serie;
    expect(await serie()).toBe(3);
    await noterComplement(db, USER, { complement_id: crea.id });
    expect(await serie()).toBe(4);
    // Hebdomadaire : seuls ses jours comptent.
    expect(serieComplement({ jours_semaine: [0] }, new Set(["2026-11-15", "2026-11-08"]), "2026-11-18")).toBe(2);
    expect(serieComplement({ jours_semaine: [0] }, new Set(["2026-11-08"]), "2026-11-18")).toBe(0);
  });

  it("modifier, mettre en pause, supprimer", async () => {
    const { db, mag, crea } = await pilulier();
    const m = await executer("modifier_complement", { id: mag.id, dose: 400, moment: "coucher" }, ctx(db));
    expect(m).toMatchObject({ nom: "Magnésium", dose: 400, unite: "mg", libelle_dose: "400 mg", moment: "coucher", actif: true });
    await modifierComplement(db, USER, { id: mag.id, actif: false });
    expect(pilulierDuJour(await listerComplements(db, USER)).total).toBe(3);
    await expect(noterComplement(db, USER, { complement_id: mag.id })).rejects.toThrow(/en pause/);
    await noterComplement(db, USER, { complement_id: crea.id });
    expect(await executer("supprimer_complement", { id: crea.id }, ctx(db))).toEqual({ id: crea.id, supprime: true });
    expect(db.tables.complements_prises).toHaveLength(0);
    expect((await listerComplements(db, USER)).map((c) => c.nom)).not.toContain("Créatine");
    await expect(modifierComplement(db, USER, { id: "11111111-1111-4111-8111-111111111111", nom: "X" })).rejects.toThrow(/introuvable/);
  });
});
