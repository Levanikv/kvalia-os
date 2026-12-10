/**
 * Circuit (ADR 0026) : une séance qui se joue au minuteur — des étapes qu'on enchaîne, chacune au temps (« corde à
 * sauter, 30 s ») ou aux répétitions (« 30 pompes », on passe à la suivante quand c'est fait), répétées sur plusieurs
 * tours, avec un repos entre les étapes (le même partout, ou réglé étape par étape) et un repos entre les tours. Un Tabata est un circuit (8 × 20 s / 10 s).
 *
 * Tout est pur ici : `deroulerCircuit` met le circuit à plat, phase après phase ; l'écran n'a plus qu'à les suivre.
 */
import { z } from "zod";

export const EtapeCircuit = z.object({
  nom: z.string().trim().min(1).max(60).describe("Ce qu'on fait : « Corde à sauter », « Pompes », ou le nom d'un exercice de la bibliothèque"),
  exercice_id: z.string().min(1).nullable().optional().describe("Exercice de la bibliothèque, pour sa démonstration (facultatif : une étape peut être libre)"),
  mode: z
    .enum(["duree", "reps"])
    .describe("« duree » : l'étape se joue au compte à rebours ; « reps » : on passe à la suivante quand les répétitions sont faites"),
  valeur: z.number().int().min(1).max(3600).describe("Secondes si mode = duree, nombre de répétitions si mode = reps"),
  repos_s: z
    .number()
    .int()
    .min(0)
    .max(600)
    .nullable()
    .optional()
    .describe("Repos après cette étape, en secondes, s'il diffère du repos du circuit (repos_exercice_s) ; absent = celui du circuit"),
});
export type EtapeCircuit = z.infer<typeof EtapeCircuit>;

export const Circuit = z.object({
  etapes: z.array(EtapeCircuit).min(1).max(20),
  tours: z.number().int().min(1).max(50).default(3),
  repos_exercice_s: z.number().int().min(0).max(600).default(15).describe("Repos entre deux étapes d'un même tour, en secondes (0 = on enchaîne)"),
  repos_tour_s: z.number().int().min(0).max(900).default(60).describe("Repos entre deux tours, en secondes"),
  preparation_s: z.number().int().min(0).max(60).default(10).describe("Compte à rebours avant le premier effort"),
});
export type Circuit = z.infer<typeof Circuit>;
export type CircuitEntree = z.input<typeof Circuit>;

/** Temps compté pour une répétition quand on estime la durée d'une étape aux répétitions. */
export const SECONDES_PAR_REP = 2.5;

/** Tabata classique : 8 tours de 20 s d'effort et 10 s de repos, sur les étapes données (une seule par défaut). */
export function tabata(etapes: string[] = ["Effort"]): Circuit {
  return {
    etapes: etapes.map((nom) => ({ nom, mode: "duree" as const, valeur: 20 })),
    tours: 8,
    repos_exercice_s: 10,
    repos_tour_s: 10,
    preparation_s: 10,
  };
}

export type PhaseCircuit = {
  genre: "preparation" | "effort" | "repos" | "repos_tour";
  /** Tour en cours (1 = le premier) ; pendant un repos entre deux tours, celui qui vient de finir. */
  tour: number;
  /** Rang de l'étape dans le tour ; pendant une préparation ou un repos, celle qui arrive. */
  etape: number;
  /** Nom de l'étape : celle qu'on fait, ou pendant un repos celle qui arrive. */
  nom: string;
  exercice_id: string | null;
  /** Durée de la phase en secondes ; `null` pour une étape aux répétitions (on avance à la main). */
  duree_s: number | null;
  reps: number | null;
};

const cible = (e: EtapeCircuit) => (e.mode === "duree" ? `${e.valeur} s` : `${e.valeur} reps`);
/** « Pompes · 30 reps », « Corde à sauter · 30 s » : l'étape et sa cible, en une ligne. */
export const libelleEtape = (e: EtapeCircuit) => `${e.nom} · ${cible(e)}`;

/** Repos après l'étape `i` d'un tour : le sien s'il est réglé, sinon celui du circuit. */
export const reposApres = (c: Pick<Circuit, "etapes" | "repos_exercice_s">, i: number) => c.etapes[i]?.repos_s ?? c.repos_exercice_s;

/**
 * Le circuit mis à plat : préparation, puis pour chaque tour chaque étape, un repos entre deux étapes et un repos
 * plus long entre deux tours. Pas de repos après la toute dernière étape ; un repos de 0 s n'est pas une phase.
 */
export function deroulerCircuit(brut: CircuitEntree): PhaseCircuit[] {
  const c = Circuit.parse(brut);
  const phases: PhaseCircuit[] = [];
  const vers = (e: EtapeCircuit) => ({ nom: e.nom, exercice_id: e.exercice_id ?? null });
  if (c.preparation_s > 0) phases.push({ genre: "preparation", tour: 1, etape: 0, ...vers(c.etapes[0]), duree_s: c.preparation_s, reps: null });
  for (let tour = 1; tour <= c.tours; tour++) {
    c.etapes.forEach((e, i) => {
      phases.push({ genre: "effort", tour, etape: i, ...vers(e), duree_s: e.mode === "duree" ? e.valeur : null, reps: e.mode === "reps" ? e.valeur : null });
      const derniere = i === c.etapes.length - 1;
      const repos = reposApres(c, i);
      if (!derniere && repos > 0) phases.push({ genre: "repos", tour, etape: i + 1, ...vers(c.etapes[i + 1]), duree_s: repos, reps: null });
      if (derniere && tour < c.tours && c.repos_tour_s > 0)
        phases.push({ genre: "repos_tour", tour, etape: 0, ...vers(c.etapes[0]), duree_s: c.repos_tour_s, reps: null });
    });
  }
  return phases;
}

/** Durée totale du circuit en secondes ; une étape aux répétitions est estimée (2,5 s par répétition). */
export function dureeCircuit(brut: CircuitEntree): number {
  return Math.round(deroulerCircuit(brut).reduce((a, p) => a + (p.duree_s ?? (p.reps ?? 0) * SECONDES_PAR_REP), 0));
}

/** « 4 tours · 3 exercices · ≈ 12 min » : le circuit en une ligne. */
export function resumeCircuit(brut: CircuitEntree): string {
  const c = Circuit.parse(brut);
  const s = dureeCircuit(c);
  const duree = s < 90 ? `${s} s` : `≈ ${Math.round(s / 60)} min`;
  return `${c.tours} tour${c.tours > 1 ? "s" : ""} · ${c.etapes.length} exercice${c.etapes.length > 1 ? "s" : ""} · ${duree}`;
}
