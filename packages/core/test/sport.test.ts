import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  enregistrerSeanceFavorite,
  activitesRecentes,
  ajouterActivite,
  annulerSeanceLibre,
  PARAMETRES_SPORT_DEFAUT,
  ParametresSport,
  CLASSIQUES,
  appliquerProfil,
  arreterProgramme,
  chargerModeles,
  chercherExercices,
  chronoSeance,
  chronoSecondes,
  ciblesDepuisProfil,
  cocherExercice,
  creerModeleSeance,
  creerProgramme,
  defiSemaine,
  demarrerSeance,
  deplacerSeance,
  equivalents,
  exerciceEnCours,
  joursDeSeance,
  kcalPour,
  masseMaigre,
  modifierModeleSeance,
  modifierProgramme,
  nomUsuel,
  parametresSport,
  peutDemarrer,
  planifierModeleSeance,
  poidsCibleParDefaut,
  premierJourSeance,
  recalerSeancesManquees,
  reinitialiserSport,
  remplacerExercice,
  repsPrescrites,
  seancesDuJour,
  seriesFaites,
  simplicite,
  supprimerModeleSeance,
  terminerSeance,
  trierSeancesDuJour,
  validerSerie,
  volumeSeance,
} from "../src/sport";
import { executer } from "../src/actions";
import { deroulerCircuit, dureeCircuit, resumeCircuit, tabata } from "../src/circuit";
import { USER, exercicesRef, fausseDb } from "./fausse-db";

const refs = exercicesRef();
const idDe = (nom: string) => refs.find((r) => r.nom === nom)!.id as string;
const base = (plus: Record<string, any[]> = {}) =>
  fausseDb({
    exercices_ref: refs,
    programmes: [],
    seances: [],
    exercices_seance: [],
    pesees: [],
    modeles_seance: [],
    modeles_seance_exercices: [],
    profils: [{ id: USER, reglages: { sport: { poids_kg: 80 } } }],
    ...plus,
  });
const ctx = (db: any) => ({ db, userId: USER });
const jourSemaine = (jour: string) => new Date(jour + "T12:00:00Z").getUTCDay();

/** Les séances de l'utilisateur, telles qu'il les aurait créées lui-même. */
const SEANCES: Record<string, { type: "upper" | "lower" | "push" | "pull" | "legs"; exercices: string[] }> = {
  "Upper A": { type: "upper", exercices: ["Barbell Bench Press", "Cable Seated Row", "Dumbbell Seated Shoulder Press", "Dumbbell Biceps Curl"] },
  "Lower A": { type: "lower", exercices: ["Barbell Full Squat", "Barbell Romanian Deadlift", "Lever Leg Extension"] },
  "Upper B": { type: "upper", exercices: ["Cable Pulldown (Pro Lat Bar)", "Dumbbell Incline Bench Press", "Dumbbell Lateral Raise", "Cable Pushdown"] },
  "Lower B": { type: "lower", exercices: ["Sled 45° Leg Press", "Lever Lying Leg Curl", "Lever Leg Extension"] },
  Push: { type: "push", exercices: ["Barbell Bench Press", "Dumbbell Seated Shoulder Press", "Cable Pushdown"] },
  Pull: { type: "pull", exercices: ["Cable Pulldown (Pro Lat Bar)", "Cable Seated Row", "Dumbbell Biceps Curl"] },
  Legs: { type: "legs", exercices: ["Barbell Full Squat", "Lever Lying Leg Curl", "Lever Leg Extension"] },
};
const creerSeance = async (db: any, nom: string) =>
  (
    await creerModeleSeance(db, USER, {
      nom,
      type: SEANCES[nom].type,
      exercices: SEANCES[nom].exercices.map((n, i) => ({
        exercice_id: idDe(n),
        series: i === 0 ? 4 : 3,
        reps: i === 0 ? "6-8" : "10-12",
        repos_s: i === 0 ? 120 : 75,
      })),
    })
  ).id;
const creerBoxe = async (db: any) => (await creerModeleSeance(db, USER, { nom: "Boxe", type: "boxe", notes: "8 rounds de 3 min", exercices: [] })).id;

/** Le programme type des tests : Upper / Lower lun. mar. jeu. ven. + boxe le mercredi, 12 semaines. */
async function installer(
  db: any,
  debut: string,
  o: { jours?: Record<number, string>; boxe?: number | null; semaines?: number } = {},
): Promise<Awaited<ReturnType<typeof creerProgramme>>> {
  const jours = o.jours ?? { 1: "Upper A", 2: "Lower A", 4: "Upper B", 5: "Lower B" };
  const seances: Array<{ jour: number; modele_id: string }> = [];
  for (const [jour, nom] of Object.entries(jours)) seances.push({ jour: Number(jour), modele_id: await creerSeance(db, nom) });
  const boxe = o.boxe === undefined ? 3 : o.boxe;
  if (boxe !== null) seances.push({ jour: boxe, modele_id: await creerBoxe(db) });
  return creerProgramme(db, USER, { nom: "Upper / Lower", semaines: o.semaines ?? 12, seances, debut });
}

// « Aujourd'hui » = lundi 9 nov. 2026, 11 h à Paris, sauf mention contraire.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-09T10:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("kcalPour", () => {
  it("MET × poids × durée (h), arrondi", () => {
    expect(kcalPour(5, 80, 3600)).toBe(400);
    expect(kcalPour(7.8, 80, 1800)).toBe(312);
  });
});

describe("ParametresSport", () => {
  it("a des valeurs par défaut cohérentes (4 salle + 1 boxe, 60 min, 12 semaines, mode programme)", () => {
    expect(PARAMETRES_SPORT_DEFAUT.rythme).toEqual({ salle: 4, boxe: 1 });
    expect(PARAMETRES_SPORT_DEFAUT.duree_min).toBe(60);
    expect(PARAMETRES_SPORT_DEFAUT.semaines).toBe(12);
    expect(PARAMETRES_SPORT_DEFAUT.mode).toBe("programme");
  });
  it("rejette un rythme impossible", () => {
    expect(ParametresSport.safeParse({ rythme: { salle: 9, boxe: 0 } }).success).toBe(false);
  });
  it("regler_sport change le mode sans toucher au reste ; l'ancien mode « à la carte » se lit « mes_seances »", async () => {
    const db = base();
    const p = await executer("regler_sport", { mode: "mes_seances" }, ctx(db));
    expect(p.mode).toBe("mes_seances");
    expect(p.duree_min).toBe(PARAMETRES_SPORT_DEFAUT.duree_min);
    db.tables.profils[0].reglages.sport = { mode: "a_la_carte", duree_min: 45 };
    expect(await parametresSport(db, USER)).toMatchObject({ mode: "mes_seances", duree_min: 45 });
  });
});

describe("chercher un exercice", () => {
  it("tous les mots du nom, les classiques d'abord, sous leur nom d'usage", async () => {
    const r = await executer("chercher_exercice", { requete: "bench press" }, ctx(base()));
    expect(r.length).toBeGreaterThan(3);
    expect(r[0]).toMatchObject({ id: idDe("Barbell Bench Press"), nom: "Barbell Bench Press", classique: true });
    expect(r.slice(0, 3).every((x) => x.classique && /bench press/i.test(x.nom))).toBe(true);
    expect((await chercherExercices(base(), { requete: "lat pulldown" }))[0].id).toBe(idDe("Cable Pulldown (Pro Lat Bar)"));
  });
  it("filtre par partie du corps et matériel ; sans requête, les classiques de la partie", async () => {
    const r = await chercherExercices(base(), { partie: "back", equipement: "cable", limite: 50 });
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((x) => x.partie_corps === "back" && x.equipement === "cable")).toBe(true);
    expect(r[0].classique).toBe(true);
    expect(await chercherExercices(base(), { requete: "zzzz" })).toEqual([]);
  });
});

describe("creerProgramme : une semaine type faite de ses propres séances", () => {
  it("pose 12 semaines × (4 salle + 1 boxe) à partir d'un lundi, avec les exercices et prescriptions des séances", async () => {
    const db = base();
    const r = await installer(db, "2026-11-09");
    expect(r).toMatchObject({ nom: "Upper / Lower", debut: "2026-11-09", fin: "2027-01-31", nb_seances: 60 });
    const prog = db.tables.programmes[0];
    expect(prog).toMatchObject({ nom: "Upper / Lower", actif: true, genere_par: "manuel" });
    expect(prog.rythme.semaines).toBe(12);
    const lundi = db.tables.seances.find((s: any) => s.jour === "2026-11-09");
    expect(lundi).toMatchObject({ titre: "Upper A", type: "upper", semaine: 1, etat: "prevue", bloc: null, focus: null });
    const exos = db.tables.exercices_seance.filter((e: any) => e.seance_id === lundi.id).sort((a: any, b: any) => a.ordre - b.ordre);
    expect(exos.map((e: any) => e.exercice_id)).toEqual(SEANCES["Upper A"].exercices.map(idDe));
    expect(exos[0]).toMatchObject({ series: 4, reps: "6-8", repos_s: 120 });
    expect(exos[0].kcal).toBe(kcalPour(6, 80, 4 * (40 + 120)));
    // Toutes les semaines sont identiques : rien n'est généré, pas de décharge.
    const lundis = db.tables.seances.filter((s: any) => s.titre === "Upper A");
    expect(lundis).toHaveLength(12);
    expect(lundis.map((s: any) => s.semaine)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(
      new Set(lundis.map((s: any) => db.tables.exercices_seance.filter((e: any) => e.seance_id === s.id).reduce((a: number, e: any) => a + e.series, 0))).size,
    ).toBe(1);
    // Les réglages suivent la semaine type.
    const p = await parametresSport(db, USER);
    expect(p).toMatchObject({ mode: "programme", jours_salle: [1, 2, 4, 5], jours_boxe: [3], rythme: { salle: 4, boxe: 1 }, semaines: 12 });
    expect(p.seances_perso).toHaveLength(5);
  });

  it("par l'outil : creer_programme puis programme_actif (semaine type, avancement)", async () => {
    const db = base();
    const a = await creerSeance(db, "Push");
    const b = await creerSeance(db, "Pull");
    expect((await executer("programme_actif", {}, ctx(db))).programme).toBeNull();
    const r = await executer(
      "creer_programme",
      {
        semaines: 4,
        seances: [
          { jour: 4, modele_id: b },
          { jour: 2, modele_id: a },
        ],
      },
      ctx(db),
    );
    expect(r).toMatchObject({ nom: "Mon programme", debut: "2026-11-10", fin: "2026-12-07", nb_seances: 8, nb_exercices: 24 });
    const { programme } = await executer("programme_actif", {}, ctx(db));
    expect(programme).toMatchObject({ nom: "Mon programme", semaines: 4, seances: { total: 8, faites: 0, a_venir: 8 } });
    expect(programme!.semaine_type.map((x) => [x.jour, x.nom])).toEqual([
      [2, "Push"],
      [4, "Pull"],
    ]);
  });

  it("refuse une séance inconnue, deux séances de salle le même jour, un début passé", async () => {
    const db = base();
    const a = await creerSeance(db, "Push");
    const b = await creerSeance(db, "Pull");
    const boxe = await creerBoxe(db);
    await expect(creerProgramme(db, USER, { seances: [{ jour: 1, modele_id: "11111111-1111-4111-8111-111111111111" }] })).rejects.toThrow(/introuvable/);
    await expect(
      creerProgramme(db, USER, {
        seances: [
          { jour: 1, modele_id: a },
          { jour: 1, modele_id: b },
        ],
      }),
    ).rejects.toThrow(/une seule/);
    await expect(creerProgramme(db, USER, { seances: [{ jour: 1, modele_id: a }], debut: "2026-11-02" })).rejects.toThrow(/passé/);
    expect(db.tables.programmes).toHaveLength(0);
    // Salle + boxe le même jour : c'est permis.
    await creerProgramme(db, USER, {
      semaines: 1,
      seances: [
        { jour: 1, modele_id: a },
        { jour: 1, modele_id: boxe },
      ],
    });
    expect((await seancesDuJour(db, USER, "2026-11-09")).map((s) => s.type)).toEqual(["push", "boxe"]);
  });

  it("un nouveau programme remplace l'ancien à partir de SA date de début : avant, l'ancien continue ; les faites restent", async () => {
    vi.setSystemTime(new Date("2026-11-11T12:00:00Z"));
    const db = base();
    vi.setSystemTime(new Date("2026-11-09T12:00:00Z"));
    await installer(db, "2026-11-09");
    vi.setSystemTime(new Date("2026-11-11T12:00:00Z"));
    const premier = db.tables.programmes[0].id;
    const avantDebut = db.tables.seances.filter((s: any) => s.programme_id === premier && s.jour < "2026-11-23").map((s: any) => s.id);
    expect(avantDebut.some((id: string) => db.tables.seances.find((s: any) => s.id === id).jour > "2026-11-11")).toBe(true);
    await installer(db, "2026-11-23", { jours: { 1: "Push", 3: "Pull", 5: "Legs" }, boxe: null });
    const ancien = db.tables.programmes.find((p: any) => p.id === premier);
    expect(ancien.actif).toBe(false);
    expect(ancien.fin).toBe("2026-11-22");
    // L'ancien garde tout ce qui précède le 23 (même les séances à venir d'ici là) et rien après.
    expect(
      db.tables.seances
        .filter((s: any) => s.programme_id === premier)
        .map((s: any) => s.id)
        .sort(),
    ).toEqual([...avantDebut].sort());
    expect(db.tables.programmes.filter((p: any) => p.actif)).toHaveLength(1);
  });

  it("un programme qui démarre aujourd'hui écrase la séance du jour (même en cours) mais ne double pas une séance faite", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const premier = db.tables.programmes[0].id;
    const duJour = db.tables.seances.find((s: any) => s.jour === "2026-11-09" && s.type !== "boxe");
    await demarrerSeance(db, USER, duJour.id);
    await installer(db, "2026-11-09");
    expect(db.tables.seances.find((s: any) => s.id === duJour.id)).toBeUndefined();
    const nouvelles = db.tables.seances.filter((s: any) => s.jour === "2026-11-09" && s.type !== "boxe");
    expect(nouvelles).toHaveLength(1);
    expect(nouvelles[0].programme_id).not.toBe(premier);
    // Séance du jour terminée puis nouveau programme : elle reste, et aucune séance de salle n'est ajoutée ce jour-là.
    await terminerSeance(db, USER, nouvelles[0].id);
    await installer(db, "2026-11-09");
    const ceJour = db.tables.seances.filter((s: any) => s.jour === "2026-11-09" && s.type !== "boxe");
    expect(ceJour).toHaveLength(1);
    expect(ceJour[0].etat).toBe("faite");
  });

  it("commence au premier jour de séance : samedi sans séance → lundi ; un jour de séance → le jour même, prêt à démarrer", async () => {
    vi.setSystemTime(new Date("2026-11-14T10:00:00Z")); // samedi
    const db = base();
    const r = await installer(db, "2026-11-14", { jours: { 1: "Push", 4: "Pull" }, boxe: null });
    expect(r.debut).toBe("2026-11-16");
    expect(db.tables.seances.find((s: any) => s.jour < "2026-11-16")).toBeUndefined();
    vi.setSystemTime(new Date("2026-11-12T10:00:00Z")); // jeudi
    const db2 = base();
    await installer(db2, "2026-11-12", { jours: { 1: "Push", 4: "Pull" }, boxe: null });
    const duJour = db2.tables.seances.find((s: any) => s.jour === "2026-11-12");
    expect((await demarrerSeance(db2, USER, duJour.id)).etat).toBe("en_cours");
  });

  it("premierJourSeance / joursDeSeance : la semaine type d'abord, sinon les jours cochés dans les réglages", () => {
    const p = ParametresSport.parse({ rythme: { salle: 2, boxe: 0 }, jours_salle: [1, 4], jours_boxe: [] });
    expect(joursDeSeance(p)).toEqual([1, 4]);
    expect(premierJourSeance(p, "2026-11-14")).toBe("2026-11-16"); // samedi → lundi
    expect(premierJourSeance(p, "2026-11-12")).toBe("2026-11-12"); // jeudi = jour de séance
    expect(joursDeSeance(ParametresSport.parse({ ...p, seances_perso: [{ jour: 6, modele_id: "11111111-1111-4111-8111-111111111111" }] }))).toEqual([6]);
  });

  it("arrêter le programme : les séances à venir disparaissent, les faites restent, les séances perso aussi", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const lundi = db.tables.seances.find((s: any) => s.jour === "2026-11-09" && s.type !== "boxe");
    await terminerSeance(db, USER, lundi.id);
    vi.setSystemTime(new Date("2026-11-11T10:00:00Z"));
    const r = await executer("arreter_programme", {}, ctx(db));
    expect(r.seances_supprimees).toBe(58);
    expect(db.tables.programmes[0]).toMatchObject({ actif: false, fin: "2026-11-10" });
    // Restent la séance faite et celle de mardi, manquée.
    expect(db.tables.seances.map((s: any) => s.jour).sort()).toEqual(["2026-11-09", "2026-11-10"]);
    expect(Object.keys(await chargerModeles(db, USER))).toHaveLength(5);
    expect((await parametresSport(db, USER)).seances_perso).toEqual([]);
    expect(await arreterProgramme(db, USER)).toEqual({ programme_id: null, seances_supprimees: 0 });
  });
});

describe("suivi d'une séance", () => {
  it("cocher crédite les kcal et démarre la séance ; tout décocher la remet en prévue", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const s = db.tables.seances.find((x: any) => x.jour === "2026-11-09");
    const exos = db.tables.exercices_seance.filter((e: any) => e.seance_id === s.id);
    const r1 = await cocherExercice(db, USER, exos[0].id, true);
    expect(r1.kcal).toBe(exos[0].kcal);
    expect(s.etat).toBe("en_cours");
    await cocherExercice(db, USER, exos[0].id, false);
    expect(s.etat).toBe("prevue");
    expect(s.debut_le).toBeNull();
  });

  it("terminer compte le reste comme fait et fige les kcal", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const s = db.tables.seances.find((x: any) => x.jour === "2026-11-09");
    const total = db.tables.exercices_seance.filter((e: any) => e.seance_id === s.id).reduce((a: number, e: any) => a + e.kcal, 0);
    const r = await terminerSeance(db, USER, s.id, 4);
    expect(r.kcal).toBe(total);
    expect(s.etat).toBe("faite");
    expect(db.tables.exercices_seance.filter((e: any) => e.seance_id === s.id).every((e: any) => e.fait)).toBe(true);
  });

  it("une séance de boxe (sans exercices) dure la durée des réglages et vaut MET 7,8 × poids × durée", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const boxe = db.tables.seances.find((x: any) => x.type === "boxe");
    expect(boxe).toMatchObject({ titre: "Boxe", duree_min: 60, notes: "8 rounds de 3 min" });
    vi.setSystemTime(new Date(boxe.jour + "T10:00:00Z"));
    const r = await terminerSeance(db, USER, boxe.id);
    expect(r.kcal).toBe(kcalPour(7.8, 80, 60 * 60));
  });

  it("deux séances le même jour : salle d'abord, puis boxe ; seance_du_jour rend les deux", async () => {
    const db = base();
    await installer(db, "2026-11-09", { boxe: 1 });
    expect((await seancesDuJour(db, USER, "2026-11-09")).map((s) => s.type)).toEqual(["upper", "boxe"]);
    const out = await executer("seance_du_jour", { jour: "2026-11-09" }, ctx(db));
    expect(out.seances).toHaveLength(2);
    expect(out.seance?.type).toBe("upper");
    expect(
      trierSeancesDuJour([
        { type: "boxe", created_at: "2026-11-09T08:00:00Z" },
        { type: "lower", created_at: "2026-11-09T09:00:00Z" },
      ]).map((s) => s.type),
    ).toEqual(["lower", "boxe"]);
  });
});

describe("equivalents / remplacerExercice", () => {
  it("propose des exercices du même muscle cible, matériel disponible", async () => {
    const eq = await equivalents(base(), "gv-0025", PARAMETRES_SPORT_DEFAUT.materiel, [], 5); // Barbell Bench Press
    expect(eq.length).toBe(5);
    expect(eq.every((e) => e.muscles.map((m) => m.toLowerCase()).includes("pectorals"))).toBe(true);
    expect(eq.find((e) => e.id === "gv-0025")).toBeUndefined();
  });

  it("remplace dans toutes les séances à venir du programme, avec kcal recalculées et substitut_de renseigné", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const premiere = db.tables.exercices_seance.find((e: any) => e.exercice_id === "gv-0025");
    const occurrences = db.tables.exercices_seance.filter((e: any) => e.exercice_id === "gv-0025").length;
    const r = await remplacerExercice(db, USER, premiere.id, "gv-0308", "programme");
    expect(r.remplaces).toBe(occurrences);
    expect(db.tables.exercices_seance.filter((e: any) => e.exercice_id === "gv-0025")).toHaveLength(0);
    expect(premiere.exercice_id).toBe("gv-0308");
    expect(premiere.substitut_de).toBe("gv-0025");
    expect(premiere.kcal).toBe(kcalPour(4.5, 80, premiere.duree_s));
  });

  it("tous les classiques existent dans le référentiel, aucun n'est classé farfelu ; les équivalents les mettent en tête", async () => {
    const connus = new Set(refs.map((e) => e.nom));
    expect(
      Object.values(CLASSIQUES)
        .flat()
        .filter((n) => !connus.has(n)),
    ).toEqual([]);
    expect(simplicite("Barbell Bench Press")).toBe("classique");
    expect(simplicite("Dumbbell Fly On Exercise Ball")).toBe("farfelu");
    expect(simplicite("Lever Kneeling Leg Curl")).toBe("farfelu");
    const eq = await equivalents(base(), idDe("Barbell Prone Incline Curl"), PARAMETRES_SPORT_DEFAUT.materiel);
    expect(simplicite(eq[0].nom)).toBe("classique");
    expect(eq.slice(0, 3).filter((e) => simplicite(e.nom) === "farfelu")).toEqual([]);
  });

  it("noms d'usage en anglais : ceux qu'on entend en salle", () => {
    expect(nomUsuel("Barbell Bench Press")).toBe("Barbell Bench Press");
    expect(nomUsuel("Sled 45° Leg Press")).toBe("Leg Press");
    expect(nomUsuel("Barbell Romanian Deadlift")).toBe("Romanian Deadlift");
    expect(nomUsuel("Cable Pulldown (Pro Lat Bar)")).toBe("Lat Pulldown");
    expect(nomUsuel("Smith Bench Press")).toBe("Smith Machine Bench Press");
    expect(nomUsuel("Lever Seated Fly")).toBe("Pec Deck");
    // Hors table : le jargon du référentiel est seulement nettoyé.
    expect(nomUsuel("Lever Kneeling Leg Curl")).toBe("Machine Kneeling Leg Curl");
    expect(nomUsuel("Smith Deadlift")).toBe("Smith Machine Deadlift");
  });
});

describe("onboarding → réglages", () => {
  it("traduit les réponses en réglages (salle seule, sans boxe)", () => {
    const p = appliquerProfil(PARAMETRES_SPORT_DEFAUT, {
      seances_semaine: 4,
      jours: [5, 1, 3, 6],
      duree_min: 75,
      objectifs: ["masse", "force"],
      niveau: "beginner",
      echeance_semaines: 30,
      lieu: "les_deux",
      salle: "basique",
      materiel_maison: ["kettlebell", "elastiques"],
      poids_kg: 78.5,
    });
    expect(p.rythme).toEqual({ salle: 4, boxe: 0 });
    expect(p.jours_salle).toEqual([1, 3, 5, 6]);
    expect(p.jours_boxe).toEqual([]);
    expect(p.duree_min).toBe(75);
    expect(p.objectif).toBe("force"); // ordre de l'écran : Force avant Prise de muscle
    expect(p.niveau).toBe("beginner");
    expect(p.semaines).toBe(24); // borné
    expect(p.materiel).toEqual(expect.arrayContaining(["dumbbell", "cable", "kettlebell", "band", "body weight"]));
    expect(p.materiel).not.toContain("barbell");
    expect(p.poids_kg).toBe(78.5);
  });

  it("calcule les cibles kcal et protéines (Mifflin-St Jeor, objectif de poids)", () => {
    expect(ciblesDepuisProfil({ sexe: "homme", age: 31 })).toBeNull();
    const profil = { sexe: "homme", age: 31, taille_cm: 178, poids_kg: 78.5, activite: "actif", objectifs: ["force", "masse"], duree_min: 75 } as const;
    expect(poidsCibleParDefaut(profil)).toBe(81.5);
    // BMR = 785 + 1112,5 − 155 + 5 = 1747,5 ; × 1,45 = 2533,9 ; × 1,08 (prise) = 2736,6
    expect(ciblesDepuisProfil({ ...profil, objectifs: [...profil.objectifs] })).toEqual({ kcal_repos: 2740, kcal_seance: 3160, proteines_g: 163 });
  });

  it("à poids égal, costaud et rond n'ont pas les mêmes cibles (masse maigre)", () => {
    const commun = { sexe: "homme" as const, age: 30, taille_cm: 180, poids_kg: 95, activite: "actif" as const, objectifs: ["sante" as const] };
    const costaud = ciblesDepuisProfil({ ...commun, morpho: "costaud" })!;
    const rond = ciblesDepuisProfil({ ...commun, morpho: "rond" })!;
    expect(masseMaigre({ ...commun, morpho: "costaud" })).toBe(76);
    expect(masseMaigre({ ...commun, morpho: "rond" })).toBe(66.5);
    expect(costaud.kcal_repos).toBeGreaterThan(rond.kcal_repos + 100);
    expect(costaud.proteines_g).toBe(182);
    expect(rond.proteines_g).toBe(160);
    expect(ciblesDepuisProfil(commun)!.proteines_g).toBe(190);
  });

  it("regler_sport fusionne le profil et règle la nutrition si demandé", async () => {
    const db = base({ profils: [{ id: USER, reglages: {} }] });
    await executer("regler_sport", { profil: { seances_semaine: 3, jours: [1, 3, 5] }, onboarding: { etape: 6 } }, ctx(db));
    const r = await executer(
      "regler_sport",
      { profil: { sexe: "homme", age: 31, taille_cm: 178, poids_kg: 78.5, activite: "actif", objectifs: ["force"], nutrition: "ia" } },
      ctx(db),
    );
    expect(r.profil?.jours).toEqual([1, 3, 5]); // conservé
    expect(r.rythme).toEqual({ salle: 3, boxe: 0 });
    expect(r.onboarding?.etape).toBe(6);
    const { parametresNutrition } = await import("../src/nutrition");
    const n = await parametresNutrition(db, USER);
    expect(n.cible_kcal).toBe(2530); // force seule : maintien
    expect(n.proteines_g).toBe(157);
  });
});

describe("séance en direct (workflow Home → séance)", () => {
  const seanceDuLundi = async () => {
    const db = base();
    await installer(db, "2026-11-09");
    const s = db.tables.seances.find((x: any) => x.jour === "2026-11-09" && x.type !== "boxe");
    const exos = db.tables.exercices_seance.filter((e: any) => e.seance_id === s.id).sort((a: any, b: any) => a.ordre - b.ordre);
    return { db, s, exos };
  };

  it("chronoSecondes déduit les pauses et se fige pendant une pause et à la fin", () => {
    const t0 = "2026-11-09T18:00:00Z";
    const maintenant = new Date("2026-11-09T18:40:00Z");
    expect(chronoSecondes({ debut_le: null }, maintenant)).toBe(0);
    expect(chronoSecondes({ debut_le: t0, pause_cumul_s: 300 }, maintenant)).toBe(35 * 60);
    expect(chronoSecondes({ debut_le: t0, pause_le: "2026-11-09T18:30:00Z", pause_cumul_s: 0 }, maintenant)).toBe(30 * 60);
    expect(chronoSecondes({ debut_le: t0, faite_le: "2026-11-09T19:02:00Z", pause_cumul_s: 120 }, maintenant)).toBe(60 * 60);
  });

  it("démarrer lance le chrono sans rien cocher ; pause puis reprise cumulent le temps de pause", async () => {
    const { db, s, exos } = await seanceDuLundi();
    vi.setSystemTime(new Date("2026-11-09T18:00:00Z"));
    const r = await demarrerSeance(db, USER, s.id);
    expect(r.etat).toBe("en_cours");
    expect(s.debut_le).toBe("2026-11-09T18:00:00.000Z");
    expect(exos.every((e: any) => !e.fait)).toBe(true);
    expect(exerciceEnCours(exos, s.etat)?.id).toBe(exos[0].id);
    vi.setSystemTime(new Date("2026-11-09T18:10:00Z"));
    expect((await chronoSeance(db, USER, s.id, "pause")).en_pause).toBe(true);
    vi.setSystemTime(new Date("2026-11-09T18:15:00Z"));
    const rep = await chronoSeance(db, USER, s.id, "reprendre");
    expect(rep.en_pause).toBe(false);
    expect(s.pause_cumul_s).toBe(300);
    expect(rep.chrono_s).toBe(600);
    // redémarrer ne remet pas le chrono à zéro
    await demarrerSeance(db, USER, s.id);
    expect(s.debut_le).toBe("2026-11-09T18:00:00.000Z");
  });

  it("valider_serie empile les séries ; la dernière coche l'exercice et crédite ses kcal", async () => {
    const { db, s, exos } = await seanceDuLundi();
    const e = exos[0];
    for (let i = 1; i < e.series; i++) {
      const r = await validerSerie(db, USER, e.id, { charge_kg: 80 });
      expect(r.series_faites).toBe(i);
      expect(r.exercice_fait).toBe(false);
    }
    expect(s.etat).toBe("en_cours");
    expect(seriesFaites(e)).toBe(e.series - 1);
    const fin = await validerSerie(db, USER, e.id);
    expect(fin.exercice_fait).toBe(true);
    expect(fin.kcal).toBe(e.kcal);
    expect(e.fait).toBe(true);
    expect(e.charge_kg).toBe(80);
    expect(e.realise.series.at(-1).charge_kg).toBe(80);
    expect(exerciceEnCours(exos, s.etat)?.id).toBe(exos[1].id);
  });

  it("terminer avec un exercice raté : non compté, reprogrammé en fin de la prochaine séance prévue", async () => {
    const { db, s, exos } = await seanceDuLundi();
    await demarrerSeance(db, USER, s.id);
    const rate = exos[exos.length - 1];
    const r = await terminerSeance(db, USER, s.id, 4, undefined, [rate.id]);
    expect(rate.fait).toBe(false);
    expect(rate.realise.rate).toBe(true);
    expect(r.kcal).toBe(exos.filter((e: any) => e.id !== rate.id).reduce((a: number, e: any) => a + e.kcal, 0));
    expect(r.rates).toHaveLength(1);
    const cible = r.rates[0].reprogramme!;
    expect(cible.jour > s.jour).toBe(true);
    const ajoute = db.tables.exercices_seance.filter((e: any) => e.seance_id === cible.seance_id && e.exercice_id === rate.exercice_id);
    expect(ajoute).toHaveLength(1);
    expect(ajoute[0].series).toBe(rate.series);
    expect(rate.realise.reprogramme.seance_id).toBe(cible.seance_id);
  });

  it("volume, reps prescrites et défi de la semaine", () => {
    expect(repsPrescrites("8")).toBe(8);
    expect(repsPrescrites("8-10")).toBe(8);
    expect(repsPrescrites("30s")).toBe(0);
    expect(
      volumeSeance([
        { fait: true, series: 5, reps: "5", charge_kg: 80, realise: null },
        {
          fait: false,
          series: 3,
          reps: "8",
          charge_kg: 15,
          realise: {
            series: [
              { reps: 8, charge_kg: 15, le: "" },
              { reps: 6, charge_kg: null, le: "" },
            ],
          },
        },
        { fait: false, series: 3, reps: "12", charge_kg: 20, realise: null },
      ]),
    ).toBe(5 * 5 * 80 + 8 * 15 + 6 * 15);
    expect(
      defiSemaine([
        { type: "push", etat: "faite" },
        { type: "boxe", etat: "prevue" },
        { type: "pull", etat: "faite" },
      ]),
    ).toEqual({ total: 2, faites: 2, releve: true });
    expect(defiSemaine([])).toEqual({ total: 0, faites: 0, releve: false });
  });

  it("les outils passent par executer (agent et app : même règle)", async () => {
    const { db, s, exos } = await seanceDuLundi();
    await executer("demarrer_seance", { seance_id: s.id }, ctx(db));
    await executer("valider_serie", { exercice_seance_id: exos[0].id }, ctx(db));
    expect(seriesFaites(exos[0])).toBe(1);
    const r = await executer("terminer_seance", { seance_id: s.id, rates: [] }, ctx(db));
    expect(r.rates).toEqual([]);
    expect(s.etat).toBe("faite");
  });
});

describe("jour J : une séance ne se démarre que le jour prévu", () => {
  it("peutDemarrer : jour J, ou déjà en cours / faite", () => {
    expect(peutDemarrer({ jour: "2026-11-11", etat: "prevue" }, "2026-11-11")).toBe(true);
    expect(peutDemarrer({ jour: "2026-11-12", etat: "prevue" }, "2026-11-11")).toBe(false);
    expect(peutDemarrer({ jour: "2026-11-09", etat: "prevue" }, "2026-11-11")).toBe(false);
    expect(peutDemarrer({ jour: "2026-11-10", etat: "en_cours" }, "2026-11-11")).toBe(true);
  });

  it("démarrer, cocher, valider une série ou terminer une séance d'un autre jour est refusé (rien n'est écrit)", async () => {
    const db = base();
    await installer(db, "2026-11-09");
    vi.setSystemTime(new Date("2026-11-12T10:00:00Z")); // jeudi
    for (const jour of ["2026-11-09", "2026-11-13"]) {
      const s = db.tables.seances.find((x: any) => x.jour === jour && x.type !== "boxe");
      const e = db.tables.exercices_seance.find((x: any) => x.seance_id === s.id);
      await expect(demarrerSeance(db, USER, s.id)).rejects.toThrow(/ne peut être démarrée que ce jour-là/);
      await expect(cocherExercice(db, USER, e.id, true)).rejects.toThrow(/jour-là/);
      await expect(validerSerie(db, USER, e.id)).rejects.toThrow(/jour-là/);
      await expect(terminerSeance(db, USER, s.id)).rejects.toThrow(/jour-là/);
      expect(s.etat).toBe("prevue");
      expect(e.fait).toBe(false);
      expect(e.realise).toBeNull();
    }
    // Le jour J, ça passe.
    const auj = db.tables.seances.find((x: any) => x.jour === "2026-11-12" && x.type !== "boxe");
    expect((await demarrerSeance(db, USER, auj.id)).etat).toBe("en_cours");
  });
});

describe("Mes séances (séances perso) et modifier le programme", () => {
  // Programme Push / Pull / Legs lun. mer. ven. démarré lun. 9 nov. ; « aujourd'hui » = mer. 11 nov.
  const avecProgramme = async () => {
    const db = base();
    await installer(db, "2026-11-09", { jours: { 1: "Push", 3: "Pull", 5: "Legs" }, boxe: null });
    vi.setSystemTime(new Date("2026-11-11T10:00:00Z"));
    return db;
  };
  const exosRef = () => refs.filter((r) => r.equipement === "dumbbell").slice(0, 3);

  it("crée une séance perso (exercices dans l'ordre, durée estimée) et la relit ; sans exercice, seulement boxe / cardio / HIIT", async () => {
    const db = base();
    const [a, b] = exosRef();
    const r = await executer(
      "creer_seance_perso",
      {
        nom: "Bras du jeudi",
        type: "upper",
        exercices: [
          { exercice_id: a.id, series: 4, reps: "10", repos_s: 60 },
          { exercice_id: b.id, series: 3, reps: "12", repos_s: 60, charge_kg: 12 },
        ],
      },
      ctx(db),
    );
    expect(r.duree_min).toBeGreaterThan(10);
    const m = (await chargerModeles(db, USER))[r.id];
    expect(m.nom).toBe("Bras du jeudi");
    expect(m.exercices.map((x) => x.exercice_id)).toEqual([a.id, b.id]);
    expect(m.exercices[1].charge_kg).toBe(12);
    await expect(creerModeleSeance(db, USER, { nom: "Vide", type: "upper", exercices: [] })).rejects.toThrow(/au moins un exercice/);
    expect((await creerModeleSeance(db, USER, { nom: "Footing", type: "cardio", exercices: [] })).nb_exercices).toBe(0);
    const liste = await executer("lister_seances_perso", {}, ctx(db));
    expect(liste.map((x) => x.nom)).toEqual(["Bras du jeudi", "Footing"]);
  });

  it("chaque jeudi à partir d'aujourd'hui : elle entre dans la semaine type, les autres jours et le passé ne bougent pas", async () => {
    const db = await avecProgramme();
    const [a, b] = exosRef();
    const { id } = await creerModeleSeance(db, USER, {
      nom: "Bras",
      type: "upper",
      exercices: [
        { exercice_id: a.id, series: 4, reps: "10", repos_s: 60 },
        { exercice_id: b.id, series: 3, reps: "12", repos_s: 60 },
      ],
    });
    const lundi = db.tables.seances.find((s: any) => s.jour === "2026-11-09");
    const r = await planifierModeleSeance(db, USER, { modele_id: id, jour_semaine: 4 });
    expect(r).toMatchObject({ mode: "chaque_semaine", jour_semaine: 4 });
    const jeudis = db.tables.seances.filter((s: any) => jourSemaine(s.jour) === 4);
    expect(jeudis.length).toBe(12);
    expect(jeudis.every((s: any) => s.modele_id === id && s.titre === "Bras")).toBe(true);
    expect(db.tables.exercices_seance.filter((e: any) => e.seance_id === jeudis[3].id).map((e: any) => e.series)).toEqual([4, 3]);
    expect(db.tables.seances.find((s: any) => s.id === lundi.id)).toBeDefined();
    expect(db.tables.seances.filter((s: any) => s.jour >= "2026-11-11" && [1, 3, 5].includes(jourSemaine(s.jour))).length).toBe(35);
    expect((await parametresSport(db, USER)).jours_salle).toEqual([1, 3, 4, 5]);
    // Un autre modèle le même jour prend sa place ; la boxe, elle, s'ajoute.
    const { id: autre } = await creerModeleSeance(db, USER, { nom: "Bras bis", exercices: [{ exercice_id: a.id, series: 3, reps: "10", repos_s: 60 }] });
    await planifierModeleSeance(db, USER, { modele_id: autre, jour_semaine: 4 });
    await planifierModeleSeance(db, USER, { modele_id: await creerBoxe(db), jour_semaine: 4 });
    expect(
      db.tables.seances
        .filter((s: any) => s.jour === "2026-11-12")
        .map((s: any) => s.titre)
        .sort(),
    ).toEqual(["Boxe", "Bras bis"]);
  });

  it("une seule fois à une date : remplace la séance de salle prévue ce jour-là ; marche aussi sans programme", async () => {
    const db = await avecProgramme();
    const [a] = exosRef();
    const { id } = await creerModeleSeance(db, USER, { nom: "Express", exercices: [{ exercice_id: a.id, series: 3, reps: "15", repos_s: 45 }] });
    const r = await planifierModeleSeance(db, USER, { modele_id: id, date: "2026-11-13" });
    expect(r.mode).toBe("une_fois");
    const ceJour = db.tables.seances.filter((s: any) => s.jour === "2026-11-13");
    expect(ceJour).toHaveLength(1);
    expect(ceJour[0].modele_id).toBe(id);
    await expect(planifierModeleSeance(db, USER, { modele_id: id, date: "2026-11-10" })).rejects.toThrow(/passé/);
    // Sans programme : la séance est posée ce jour-là, hors programme, prête à démarrer.
    const libre = base();
    const push = await creerSeance(libre, "Push");
    const pose = await executer("planifier_seance_perso", { modele_id: push, date: "2026-11-11" }, ctx(libre));
    const se = libre.tables.seances.find((s: any) => s.id === pose.seance_id);
    expect(se).toMatchObject({ jour: "2026-11-11", titre: "Push", programme_id: null });
    expect((await demarrerSeance(libre, USER, se.id)).etat).toBe("en_cours");
    await expect(planifierModeleSeance(libre, USER, { modele_id: push, jour_semaine: 2 })).rejects.toThrow(/Pas de programme actif/);
  });

  it("modifier le programme : nouvelle semaine type et durée à partir d'une date, même programme, faites intactes, fin recalculée", async () => {
    const db = await avecProgramme();
    const prog = db.tables.programmes.find((p: any) => p.actif);
    const lundi = db.tables.seances.find((s: any) => s.jour === "2026-11-09");
    lundi.etat = "faite";
    const [push, pull] = Object.values(await chargerModeles(db, USER));
    const r = await executer(
      "modifier_programme",
      {
        nom: "Deux jours",
        semaines: 8,
        a_partir_de: "2026-11-16",
        seances: [
          { jour: 2, modele_id: push.id },
          { jour: 4, modele_id: pull.id },
        ],
      },
      ctx(db),
    );
    expect(r).toMatchObject({ programme_id: prog.id, nom: "Deux jours", depuis: "2026-11-16", fin: "2027-01-03" });
    expect(prog).toMatchObject({ nom: "Deux jours", fin: "2027-01-03" });
    const apres = db.tables.seances.filter((s: any) => s.jour >= "2026-11-16");
    expect(new Set(apres.map((s: any) => jourSemaine(s.jour)))).toEqual(new Set([2, 4]));
    expect(apres.every((s: any) => s.programme_id === prog.id && s.jour <= "2027-01-03")).toBe(true);
    // Avant le 16 : inchangé (dont la séance faite) ; la semaine 2 garde son numéro.
    expect(db.tables.seances.find((s: any) => s.id === lundi.id).etat).toBe("faite");
    expect(apres.find((s: any) => s.jour === "2026-11-17").semaine).toBe(2);
    // Une date passée est ramenée à aujourd'hui.
    expect((await modifierProgramme(db, USER, { a_partir_de: "2026-11-01" })).depuis).toBe("2026-11-11");
  });

  it("modifier une séance perso met à jour ses séances à venir ; la supprimer la sort du programme, qui s'arrête s'il n'en reste aucune", async () => {
    const db = await avecProgramme();
    const [a, b, c] = exosRef();
    const { id } = await creerModeleSeance(db, USER, { nom: "Bras", exercices: [{ exercice_id: a.id, series: 3, reps: "10", repos_s: 60 }] });
    await planifierModeleSeance(db, USER, { modele_id: id, jour_semaine: 4 });
    await modifierModeleSeance(db, USER, id, {
      nom: "Bras v2",
      type: "upper",
      exercices: [
        { exercice_id: b.id, series: 4, reps: "8", repos_s: 90 },
        { exercice_id: c.id, series: 3, reps: "12", repos_s: 60 },
      ],
    });
    const jeudi = db.tables.seances.find((s: any) => s.jour === "2026-11-12");
    expect(jeudi.titre).toBe("Bras v2");
    expect(db.tables.exercices_seance.filter((e: any) => e.seance_id === jeudi.id).map((e: any) => e.exercice_id)).toEqual([b.id, c.id]);
    await supprimerModeleSeance(db, USER, id);
    expect(db.tables.seances.filter((s: any) => s.jour >= "2026-11-12" && jourSemaine(s.jour) === 4)).toEqual([]);
    expect(db.tables.seances.filter((s: any) => s.jour >= "2026-11-12").length).toBe(34);
    expect(db.tables.programmes[0].actif).toBe(true);
    for (const m of Object.values(await chargerModeles(db, USER))) await executer("supprimer_seance_perso", { id: m.id }, ctx(db));
    expect(db.tables.programmes[0].actif).toBe(false);
    expect(db.tables.seances.filter((s: any) => s.jour >= "2026-11-11")).toEqual([]);
  });

  it("favori : une séance devient une séance perso, une seule fois ; annuler : seulement hors programme et pas commencée", async () => {
    const db = await avecProgramme();
    const duProgramme = db.tables.seances.find((s: any) => s.jour === "2026-11-11");
    // Elle vient déjà d'une séance perso : on rend celle-ci.
    expect(await executer("enregistrer_seance_favorite", { seance_id: duProgramme.id }, ctx(db))).toMatchObject({ nom: "Pull", deja: true });
    // Une séance sans modèle (ancien programme) devient une nouvelle séance perso.
    duProgramme.modele_id = null;
    const f = await executer("enregistrer_seance_favorite", { seance_id: duProgramme.id, nom: "Mon Pull" }, ctx(db));
    expect(f).toMatchObject({ nom: "Mon Pull", nb_exercices: 3, deja: false });
    expect((await chargerModeles(db, USER))[f.modele_id].exercices.map((e) => e.exercice_id)).toEqual(SEANCES.Pull.exercices.map(idDe));
    expect(duProgramme.modele_id).toBe(f.modele_id);
    await expect(executer("annuler_seance", { seance_id: duProgramme.id }, ctx(db))).rejects.toThrow(/programme/);
    // Hors programme : une séance posée une seule fois s'annule tant qu'elle n'est pas commencée.
    const libre = base();
    const pose = await planifierModeleSeance(libre, USER, { modele_id: await creerSeance(libre, "Push"), date: "2026-11-14" });
    expect(await executer("annuler_seance", { seance_id: pose.seance_id! }, ctx(libre))).toEqual({ seance_id: pose.seance_id, supprime: true });
    expect(libre.tables.seances).toHaveLength(0);
    expect(libre.tables.exercices_seance).toHaveLength(0);
  });
});

describe("remise à zéro Sport (temporaire)", () => {
  it("supprime programmes, séances, séances perso et réglages Sport ; garde les pesées et la nutrition", async () => {
    const db = base({
      pesees: [{ id: "p1", user_id: USER, jour: "2026-11-01", poids_kg: 80 }],
      profils: [{ id: USER, reglages: { nutrition: { cible_kcal: 2500 } } }],
    });
    await installer(db, "2026-11-09");
    const r = await reinitialiserSport(db, USER);
    expect(r.supprime.programmes).toBe(1);
    expect(r.supprime.seances).toBe(60);
    expect(r.supprime.seances_perso).toBe(5);
    for (const t of ["programmes", "seances", "exercices_seance", "modeles_seance", "modeles_seance_exercices"]) expect(db.tables[t]).toHaveLength(0);
    expect(db.tables.profils[0].reglages).toEqual({ nutrition: { cible_kcal: 2500 } });
    expect(db.tables.pesees).toHaveLength(1);
  });
});

describe("déplacer une séance : empêchement ou jour en plus, le programme suit", () => {
  // Lundi 9 nov. 2026 ; programme des tests : salle lun. mar. jeu. ven., boxe mer.
  const programme = async () => {
    const db = base();
    await installer(db, "2026-11-09");
    return db;
  };
  const salle = (db: any) => db.tables.seances.filter((s: any) => s.type !== "boxe").sort((a: any, b: any) => a.jour.localeCompare(b.jour));
  const le = (db: any, jour: string) => salle(db).filter((s: any) => s.jour === jour);
  const sansDoublon = (db: any) => new Set(salle(db).map((s: any) => s.jour)).size === salle(db).length;

  it("vers un jour libre : seule cette séance bouge, la boxe du jour reste", async () => {
    const db = await programme();
    const lundi = le(db, "2026-11-09")[0];
    const r = await executer("deplacer_seance", { seance_id: lundi.id, jour: "2026-11-11" }, ctx(db));
    expect(r.deplacees).toEqual([{ id: lundi.id, titre: lundi.titre, de: "2026-11-09", vers: "2026-11-11" }]);
    expect(le(db, "2026-11-09")).toEqual([]);
    expect(
      db.tables.seances
        .filter((s: any) => s.jour === "2026-11-11")
        .map((s: any) => s.type)
        .sort(),
    ).toEqual(["boxe", "upper"]);
    expect(sansDoublon(db)).toBe(true);
  });

  it("vers un jour pris, « décaler » : tout glisse d'un créneau dans l'ordre, jamais deux séances le même jour, la fin suit", async () => {
    const db = await programme();
    const avant = salle(db).map((s: any) => ({ id: s.id, jour: s.jour }));
    const finAvant = db.tables.programmes[0].fin;
    const r = await deplacerSeance(db, USER, { seance_id: avant[0].id, jour: "2026-11-10" });
    const apres = salle(db);
    // Même ordre, chaque séance a pris le créneau de la suivante ; la dernière passe au jour de salle d'après.
    expect(apres.map((s: any) => s.id)).toEqual(avant.map((s: any) => s.id));
    expect(apres.slice(0, 4).map((s: any) => s.jour)).toEqual(["2026-11-10", "2026-11-12", "2026-11-13", "2026-11-16"]);
    expect(sansDoublon(db)).toBe(true);
    expect(r.deplacees).toHaveLength(avant.length);
    expect(apres.at(-1).jour > avant.at(-1)!.jour).toBe(true);
    expect(db.tables.programmes[0].fin >= apres.at(-1).jour).toBe(true);
    expect(db.tables.programmes[0].fin >= finAvant).toBe(true);
  });

  it("vers un jour pris, « échanger » : les deux séances intervertissent leurs jours, rien d'autre ne bouge", async () => {
    const db = await programme();
    const [lundi, mardi, jeudi] = salle(db);
    const r = await deplacerSeance(db, USER, { seance_id: lundi.id, jour: "2026-11-10", si_occupe: "echanger" });
    expect(r.deplacees).toHaveLength(2);
    expect(le(db, "2026-11-10")[0].id).toBe(lundi.id);
    expect(le(db, "2026-11-09")[0].id).toBe(mardi.id);
    expect(le(db, "2026-11-12")[0].id).toBe(jeudi.id);
  });

  it("décaler s'arrête au premier créneau libre : reporter mardi à jeudi alors que vendredi est libre", async () => {
    const db = await programme();
    const [, mardi, jeudi, vendredi, lundiSuivant] = salle(db);
    // Vendredi libéré : sa séance part au samedi.
    await deplacerSeance(db, USER, { seance_id: vendredi.id, jour: "2026-11-14" });
    const r = await deplacerSeance(db, USER, { seance_id: mardi.id, jour: "2026-11-12" });
    expect(r.deplacees.map((d) => [d.id, d.vers])).toEqual([
      [mardi.id, "2026-11-12"],
      [jeudi.id, "2026-11-13"],
    ]);
    expect(le(db, "2026-11-16")[0].id).toBe(lundiSuivant.id);
    expect(sansDoublon(db)).toBe(true);
  });

  it("s'entraîner un jour sans séance : la prochaine séance vient à aujourd'hui et peut démarrer ; son jour devient repos", async () => {
    const db = await programme();
    vi.setSystemTime(new Date("2026-11-11T09:00:00Z"));
    const jeudi = le(db, "2026-11-12")[0];
    await deplacerSeance(db, USER, { seance_id: jeudi.id, jour: "2026-11-11" });
    expect(le(db, "2026-11-12")).toEqual([]);
    expect(peutDemarrer(le(db, "2026-11-11")[0])).toBe(true);
    await expect(demarrerSeance(db, USER, jeudi.id)).resolves.toMatchObject({ etat: "en_cours" });
  });

  it("un jour en plus, « avancer » : la file remonte d'un cran dans l'ordre (PPL + Upper / Lower sur mar. → sam., on s'entraîne lundi)", async () => {
    const db = base();
    await installer(db, "2026-11-10", { jours: { 2: "Push", 3: "Pull", 4: "Legs", 5: "Upper A", 6: "Lower B" }, boxe: null });
    const avant = salle(db).map((x: any) => ({ id: x.id, titre: x.titre, jour: x.jour }));
    expect(avant.slice(0, 5).map((x: any) => x.titre)).toEqual(["Push", "Pull", "Legs", "Upper A", "Lower B"]);
    expect(avant[0].jour).toBe("2026-11-10");
    // Lundi 9 : pas de séance prévue, mais on y va.
    const r = await executer("deplacer_seance", { seance_id: avant[0].id, jour: "2026-11-09", suite: "avancer" }, ctx(db));
    const apres = salle(db);
    expect(apres.map((x: any) => x.id)).toEqual(avant.map((x: any) => x.id));
    expect(apres.slice(0, 6).map((x: any) => [x.titre, x.jour])).toEqual([
      ["Push", "2026-11-09"],
      ["Pull", "2026-11-10"],
      ["Legs", "2026-11-11"],
      ["Upper A", "2026-11-12"],
      ["Lower B", "2026-11-13"],
      ["Push", "2026-11-14"],
    ]);
    expect(sansDoublon(db)).toBe(true);
    expect(r.deplacees).toHaveLength(avant.length);
  });

  it("séances manquées : la file reprend où elle en était, rien n'est perdu, le programme s'allonge d'autant", async () => {
    const db = await programme();
    const avant = salle(db).map((x: any) => ({ id: x.id, jour: x.jour }));
    expect(await recalerSeancesManquees(db, USER)).toMatchObject({ recalees: 0 });
    // Jeudi 12 : les séances de lundi et mardi n'ont pas été faites.
    vi.setSystemTime(new Date("2026-11-12T09:00:00Z"));
    const r = await executer("recaler_programme", {}, ctx(db));
    expect(r.recalees).toBe(2);
    const apres = salle(db);
    expect(apres.map((x: any) => x.id)).toEqual(avant.map((x: any) => x.id));
    // La séance de lundi est celle d'aujourd'hui, celle de mardi vendredi, puis la suite.
    expect(apres.slice(0, 4).map((x: any) => x.jour)).toEqual(["2026-11-12", "2026-11-13", "2026-11-16", "2026-11-17"]);
    expect(apres.every((x: any) => x.jour >= "2026-11-12")).toBe(true);
    expect(sansDoublon(db)).toBe(true);
    expect(db.tables.programmes[0].fin >= apres.at(-1).jour).toBe(true);
    expect((await recalerSeancesManquees(db, USER)).recalees).toBe(0);
  });

  it("une séance posée une seule fois et jamais commencée disparaît le lendemain, sans entrer dans la file", async () => {
    const db = base();
    await planifierModeleSeance(db, USER, { modele_id: await creerSeance(db, "Push"), date: "2026-11-09" });
    vi.setSystemTime(new Date("2026-11-10T09:00:00Z"));
    expect(await recalerSeancesManquees(db, USER)).toMatchObject({ recalees: 0 });
    expect(db.tables.seances).toHaveLength(0);
    expect(db.tables.exercices_seance).toHaveLength(0);
  });

  it("refus : séance déjà commencée, jour passé, même jour", async () => {
    const db = await programme();
    const [lundi, mardi] = salle(db);
    await expect(deplacerSeance(db, USER, { seance_id: mardi.id, jour: "2026-11-08" })).rejects.toThrow("passé");
    await expect(deplacerSeance(db, USER, { seance_id: mardi.id, jour: "2026-11-10" })).rejects.toThrow("déjà prévue");
    await demarrerSeance(db, USER, lundi.id);
    await expect(deplacerSeance(db, USER, { seance_id: lundi.id, jour: "2026-11-11" })).rejects.toThrow("pas encore commencée");
    await expect(deplacerSeance(db, USER, { seance_id: mardi.id, jour: "2026-11-09", si_occupe: "echanger" })).rejects.toThrow("déjà une séance");
  });
});

describe("garde-fous du programme (relecture ADR 0022)", () => {
  const programme = async () => {
    const db = base();
    await installer(db, "2026-11-09", { jours: { 1: "Push", 3: "Pull", 5: "Legs" }, boxe: null });
    return db;
  };

  it("renommer le programme ne touche à aucune séance : reports et identifiants conservés", async () => {
    const db = await programme();
    const mercredi = db.tables.seances.find((s: any) => s.jour === "2026-11-11");
    await deplacerSeance(db, USER, { seance_id: mercredi.id, jour: "2026-11-12" });
    const avant = db.tables.seances.map((s: any) => `${s.id}|${s.jour}`).sort();
    const r = await executer("modifier_programme", { nom: "PPL", semaines: 12, seances: (await parametresSport(db, USER)).seances_perso }, ctx(db));
    expect(r).toMatchObject({ nom: "PPL", nb_seances: 0, fin: "2027-01-31" });
    expect(db.tables.programmes[0].nom).toBe("PPL");
    expect(db.tables.seances.map((s: any) => `${s.id}|${s.jour}`).sort()).toEqual(avant);
  });

  it("la durée et la semaine type sont celles du programme, pas des réglages", async () => {
    const db = await programme();
    // Les réglages changent (profil repris, agent) : le programme ne doit pas raccourcir ni perdre sa semaine type.
    await executer("regler_sport", { semaines: 4, seances_perso: [] } as never, ctx(db));
    expect((await parametresSport(db, USER)).seances_perso).toHaveLength(3);
    db.tables.profils[0].reglages.sport.seances_perso = [];
    await planifierModeleSeance(db, USER, { modele_id: await creerSeance(db, "Upper A"), jour_semaine: 2 });
    expect(db.tables.programmes[0].fin).toBe("2027-01-31");
    expect(new Set(db.tables.seances.map((s: any) => jourSemaine(s.jour)))).toEqual(new Set([1, 2, 3, 5]));
    expect((await executer("programme_actif", {}, ctx(db))).programme).toMatchObject({ semaines: 12, manuel: true });
  });

  it("un jour sans séance du programme, une séance posée une fois reste libre : annulable, et purgée si elle n'est pas faite", async () => {
    const db = await programme();
    const upper = await creerSeance(db, "Upper A");
    const mardi = await planifierModeleSeance(db, USER, { modele_id: upper, date: "2026-11-10" });
    expect(db.tables.seances.find((s: any) => s.id === mardi.seance_id).programme_id).toBeNull();
    expect((await executer("annuler_seance", { seance_id: mardi.seance_id! }, ctx(db))).supprime).toBe(true);
    await planifierModeleSeance(db, USER, { modele_id: upper, date: "2026-11-10" });
    const finAvant = db.tables.programmes[0].fin;
    vi.setSystemTime(new Date("2026-11-11T09:00:00Z"));
    // Lundi (Push) est manquée et recalée ; la séance libre de mardi, elle, disparaît sans allonger le programme d'un créneau de plus.
    const r = await recalerSeancesManquees(db, USER);
    expect(r.recalees).toBe(1);
    expect(db.tables.seances.find((s: any) => s.titre === "Upper A")).toBeUndefined();
    expect(db.tables.programmes[0].fin >= finAvant).toBe(true);
    // À la place d'une séance du programme, elle en fait partie.
    const vendredi = await planifierModeleSeance(db, USER, { modele_id: upper, date: "2026-11-13" });
    expect(db.tables.seances.find((s: any) => s.id === vendredi.seance_id).programme_id).toBe(db.tables.programmes[0].id);
  });

  it("une séance de la semaine type ne passe pas de la salle à la boxe ; hors programme, si", async () => {
    const db = await programme();
    const [push] = Object.values(await chargerModeles(db, USER));
    await expect(modifierModeleSeance(db, USER, push.id, { nom: "Push", type: "boxe", exercices: [] })).rejects.toThrow(/semaine type/);
    const libre = await creerSeance(db, "Upper A");
    expect((await modifierModeleSeance(db, USER, libre, { nom: "Sac", type: "boxe", exercices: [] })).nom).toBe("Sac");
  });

  describe("programme généré par l'ancienne version (sans semaine type)", () => {
    // Un Upper / Lower généré lun. mar. jeu. ven. : séances sans modèle, ancien `rythme`, plus une séance perso posée le samedi.
    const herite = async () => {
      const db = base({ profils: [{ id: USER, reglages: { sport: { poids_kg: 80, jours_salle: [1, 2, 4, 5], rythme: { salle: 4, boxe: 0 } } } }] });
      const bras = await creerSeance(db, "Pull");
      db.tables.profils[0].reglages.sport.seances_perso = [{ jour: 6, modele_id: bras }];
      db.tables.programmes.push({
        id: "prog-herite",
        user_id: USER,
        nom: "Prise de muscle — 12 semaines",
        debut: "2026-11-09",
        fin: "2027-01-31",
        actif: true,
        genere_par: "kvalia-core",
        rythme: { salle: 4, boxe: 0, bloc_semaines: 4, objectif: "hypertrophie", methode: "double_progression" },
      });
      for (let s = 0; s < 12; s++)
        for (const [j, titre] of [
          [0, "Upper A"],
          [1, "Lower A"],
          [3, "Upper B"],
          [4, "Lower B"],
          [5, "Pull"],
        ] as const)
          db.tables.seances.push({
            id: `se-${s}-${j}`,
            user_id: USER,
            programme_id: "prog-herite",
            modele_id: j === 5 ? bras : null,
            jour: new Date(Date.UTC(2026, 10, 9 + s * 7 + j)).toISOString().slice(0, 10),
            type: "upper",
            titre,
            etat: "prevue",
            semaine: s + 1,
            bloc: Math.floor(s / 4) + 1,
            focus: "hypertrophie",
            created_at: "2026-11-08T10:00:00Z",
          });
      return { db, bras };
    };

    it("poser une séance « chaque semaine » est refusé, sans rien supprimer ; à une date, ça marche", async () => {
      const { db, bras } = await herite();
      await expect(planifierModeleSeance(db, USER, { modele_id: bras, jour_semaine: 3 })).rejects.toThrow(/ancienne version/);
      expect(db.tables.seances).toHaveLength(60);
      expect((await planifierModeleSeance(db, USER, { modele_id: bras, date: "2026-11-11" })).mode).toBe("une_fois");
      expect(db.tables.seances).toHaveLength(61);
      expect((await executer("programme_actif", {}, ctx(db))).programme).toMatchObject({ manuel: false, semaines: 12 });
    });

    it("le renommer ne touche à rien ; changer sa durée sans semaine type est refusé", async () => {
      const { db } = await herite();
      expect(await modifierProgramme(db, USER, { nom: "Mon ancien programme" })).toMatchObject({ nom: "Mon ancien programme", nb_seances: 0 });
      await expect(modifierProgramme(db, USER, { semaines: 6 })).rejects.toThrow(/ancienne version/);
      expect(db.tables.seances).toHaveLength(60);
      expect(db.tables.programmes[0].fin).toBe("2027-01-31");
    });

    it("supprimer la séance perso du samedi n'enlève que ses samedis : les séances générées restent, le programme continue", async () => {
      const { db, bras } = await herite();
      await supprimerModeleSeance(db, USER, bras);
      expect(db.tables.seances).toHaveLength(48);
      expect(db.tables.seances.every((s: any) => s.modele_id === null)).toBe(true);
      expect(db.tables.programmes[0].actif).toBe(true);
      const p = await parametresSport(db, USER);
      expect(p.seances_perso).toEqual([]);
      expect(p.jours_salle).toEqual([1, 2, 4, 5]);
    });

    it("lui donner une semaine type le reprend à la main : ses séances générées à venir sont remplacées", async () => {
      const { db, bras } = await herite();
      const r = await modifierProgramme(db, USER, { seances: [{ jour: 1, modele_id: bras }] });
      expect(r.nb_seances).toBe(12);
      expect(db.tables.seances.every((s: any) => s.modele_id === bras && jourSemaine(s.jour) === 1)).toBe(true);
      expect((await executer("programme_actif", {}, ctx(db))).programme).toMatchObject({ manuel: true, semaines: 12 });
    });
  });
});

describe("activité en plus du programme", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-05T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  const vide = () =>
    fausseDb({
      exercices_ref: [],
      programmes: [],
      seances: [],
      exercices_seance: [],
      modeles_seance: [],
      modeles_exercices: [],
      pesees: [],
      profils: [{ id: USER, reglages: { sport: { poids_kg: 80 } } }],
    });

  it("15 min de sac de frappe : une séance déjà faite, hors programme, avec ses calories (MET × poids × durée)", async () => {
    const db = vide();
    const r = await executer("ajouter_activite", { nom: "sac de frappe", duree_min: 15 }, { db, userId: USER });
    expect(r).toMatchObject({ jour: "2026-12-05", nom: "Sac de frappe", type: "boxe", duree_min: 15, kcal: kcalPour(5.8, 80, 15 * 60), modele_id: null });
    expect(db.tables.seances[0]).toMatchObject({ etat: "faite", programme_id: null, titre: "Sac de frappe", kcal: 116, jour: "2026-12-05" });
  });

  it("nom libre, enregistré dans Mes séances (réutilisé la fois suivante) ; les récentes ressortent ; elle se retire", async () => {
    const db = vide();
    const a = await ajouterActivite(db, USER, { nom: "Padel", duree_min: 60, type: "cardio", enregistrer: true });
    expect(a.kcal).toBe(kcalPour(7, 80, 3600));
    expect(db.tables.modeles_seance).toHaveLength(1);
    const b = await ajouterActivite(db, USER, { nom: "Padel", duree_min: 45, enregistrer: true, jour: "2026-12-04" });
    expect(db.tables.modeles_seance).toHaveLength(1);
    expect(b.modele_id).toBe(a.modele_id);
    await ajouterActivite(db, USER, { nom: "Shadow boxing", duree_min: 12 });
    expect((await activitesRecentes(db, USER)).map((x) => x.nom).sort()).toEqual(["Padel", "Shadow boxing"]);
    await expect(annulerSeanceLibre(db, USER, a.seance_id)).resolves.toMatchObject({ supprime: true });
    expect(db.tables.seances).toHaveLength(2);
  });

  it("pas à l'avance", async () => {
    await expect(ajouterActivite(vide(), USER, { nom: "Course à pied", duree_min: 30, jour: "2026-12-06" })).rejects.toThrow("pas à l'avance");
  });
});

describe("circuit : une séance au minuteur", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-10T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());
  // Corde à sauter 30 s puis 30 pompes, 2 tours, 15 s entre les étapes, 60 s entre les tours.
  const circuit = {
    etapes: [
      { nom: "Corde à sauter", mode: "duree" as const, valeur: 30 },
      { nom: "Pompes", mode: "reps" as const, valeur: 30 },
    ],
    tours: 2,
    repos_exercice_s: 15,
    repos_tour_s: 60,
    preparation_s: 10,
  };

  it("se déroule phase après phase : préparation, efforts, repos entre étapes, repos entre tours, rien après la dernière", () => {
    const phases = deroulerCircuit(circuit);
    expect(phases.map((p) => `${p.genre}:${p.nom}:${p.duree_s ?? `${p.reps} reps`}`)).toEqual([
      "preparation:Corde à sauter:10",
      "effort:Corde à sauter:30",
      "repos:Pompes:15",
      "effort:Pompes:30 reps",
      "repos_tour:Corde à sauter:60",
      "effort:Corde à sauter:30",
      "repos:Pompes:15",
      "effort:Pompes:30 reps",
    ]);
    expect(phases.filter((p) => p.genre === "effort").map((p) => p.tour)).toEqual([1, 1, 2, 2]);
    // 10 + 2 × (30 + 15 + 30 reps × 2,5 s) + 60
    expect(dureeCircuit(circuit)).toBe(310);
    expect(resumeCircuit(circuit)).toBe("2 tours · 2 exercices · ≈ 5 min");
  });

  it("repos réglé étape par étape : il remplace celui du circuit après cette étape seulement, 0 = on enchaîne", () => {
    const etapes = [
      { nom: "Corde à sauter", mode: "duree" as const, valeur: 30, repos_s: 0 },
      { nom: "Pompes", mode: "reps" as const, valeur: 30, repos_s: 45 },
      { nom: "Burpees", mode: "duree" as const, valeur: 20 },
      { nom: "Gainage", mode: "duree" as const, valeur: 40, repos_s: 90 },
    ];
    const phases = deroulerCircuit({ ...circuit, etapes, tours: 1, preparation_s: 0 });
    expect(phases.map((p) => `${p.genre}:${p.duree_s ?? `${p.reps} reps`}`)).toEqual([
      "effort:30",
      "effort:30 reps",
      "repos:45",
      "effort:20",
      "repos:15",
      "effort:40",
    ]);
  });

  it("Tabata : 8 tours de 20 s, 10 s de repos ; un repos de 0 s n'est pas une phase", () => {
    const t = deroulerCircuit(tabata(["Burpees"]));
    expect(t.filter((p) => p.genre === "effort")).toHaveLength(8);
    expect(t.filter((p) => p.genre === "repos_tour").every((p) => p.duree_s === 10)).toBe(true);
    expect(dureeCircuit(tabata())).toBe(10 + 8 * 20 + 7 * 10);
    expect(deroulerCircuit({ ...circuit, repos_exercice_s: 0, preparation_s: 0 }).map((p) => p.genre)).toEqual([
      "effort",
      "effort",
      "repos_tour",
      "effort",
      "effort",
    ]);
  });

  it("séance perso en circuit : sans exercices à cocher, posée avec son circuit et sa durée, gardée en favori", async () => {
    const db = fausseDb({
      exercices_ref: [],
      programmes: [],
      seances: [],
      exercices_seance: [],
      modeles_seance: [],
      modeles_seance_exercices: [],
      pesees: [],
      profils: [{ id: USER, reglages: {} }],
    });
    const m = await executer("creer_seance_perso", { nom: "Circuit A", type: "hiit", circuit }, { db, userId: USER });
    expect(m).toMatchObject({ nom: "Circuit A", nb_exercices: 2, duree_min: 5 });
    expect((await chargerModeles(db, USER, [m.id]))[m.id].circuit).toMatchObject({ tours: 2, repos_tour_s: 60 });
    const r = await planifierModeleSeance(db, USER, { modele_id: m.id, date: "2026-12-10" });
    const seance = db.tables.seances.find((x: any) => x.id === (r as any).seance_id);
    expect(seance).toMatchObject({ titre: "Circuit A", type: "hiit", duree_min: 5, etat: "prevue" });
    expect(seance.circuit.etapes.map((e: any) => e.nom)).toEqual(["Corde à sauter", "Pompes"]);
    expect(db.tables.exercices_seance).toHaveLength(0);
    // Une séance en circuit sans modèle se garde aussi dans Mes séances.
    seance.modele_id = null;
    const f = await enregistrerSeanceFavorite(db, USER, seance.id, "Circuit B");
    expect((await chargerModeles(db, USER, [f.modele_id]))[f.modele_id].circuit?.etapes).toHaveLength(2);
    // Une séance classique sans exercice reste refusée.
    await expect(executer("creer_seance_perso", { nom: "Vide", type: "push" }, { db, userId: USER })).rejects.toThrow("au moins un exercice");
  });
});
