import Link from "next/link";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@kvalia/core";
import { chargerModeles, listerDefis, mesureModele, parametresSport, type ModeleSeance } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { ModuleFrame } from "@/components/ModuleFrame";
import { RealtimeRefresh } from "@/components/RealtimeRefresh";
import { Segments } from "@/components/Segments";
import { aujourdhui, session } from "@/lib/session";
import { DefisProgramme } from "../Defis";
import { libelleType, positionProgramme, trierParJour } from "../lib";
import { ORDRE_SEMAINE, SemaineType, type JourType } from "./SemaineType";

type Db = SupabaseClient<Database>;

type Vue = "semaine" | "plan" | "seances";
type Props = { searchParams: Promise<{ vue?: string }> };

const VUES = [
  { cle: "semaine", label: "Semaine", href: "/sport/programme" },
  { cle: "plan", label: "Plan", href: "/sport/programme?vue=plan" },
  { cle: "seances", label: "Mes séances", href: "/sport/programme?vue=seances" },
] as const;

/**
 * Onglet Programme : tout ce qui se planifie, en trois vues (`?vue=`), une seule à l'écran.
 * - **Semaine** (défaut) : la carte du programme (nom, rythme, semaine n / N), la semaine jour par jour, les défis.
 * - **Plan** : les chiffres du programme, toutes les semaines, l'historique, « Nouveau programme ».
 * - **Mes séances** : mes séances (créer, mettre au programme) — « Créer une séance » en barre d'action.
 * « Modifier le programme » est le bouton de l'en-tête. Sans programme : « Crée ton programme » et Mes séances.
 * Rien n'est généré : le programme est une semaine type faite de mes séances (ADR 0022).
 */
export default async function Page({ searchParams }: Props) {
  const sp = await searchParams;
  const vue: Vue = sp.vue === "plan" || sp.vue === "seances" ? sp.vue : "semaine";
  const { supabase, user } = await session();
  const auj = aujourdhui();
  const { data: prog } = await supabase.from("programmes").select("*").eq("actif", true).maybeSingle();

  if (!prog) return sansProgramme(supabase, user.id, sp.vue);

  const [{ data: brutes }, modeles, reglages, defis] = await Promise.all([
    supabase
      .from("seances")
      .select("id, jour, type, titre, etat, semaine, duree_min, kcal, created_at, exercices_seance(id)")
      .eq("programme_id", prog.id)
      .order("jour"),
    chargerModeles(supabase, user.id),
    parametresSport(supabase, user.id),
    listerDefis(supabase, user.id, auj),
  ]);
  const seances = trierParJour(brutes ?? []);
  const pos = positionProgramme(prog, auj);
  const nbSemaines = pos?.total ?? Math.max(1, ...seances.map((s) => s.semaine ?? 1));
  const semaineCourante = pos?.avant ? 1 : pos?.apres ? nbSemaines : (pos?.semaine ?? 1);

  // Semaine type = la semaine en cours, jour par jour.
  const cetteSemaine = seances.filter((s) => s.semaine === semaineCourante);
  const jours: JourType[] = ORDRE_SEMAINE.map((j) => {
    const ss = cetteSemaine.filter((s) => new Date(s.jour + "T12:00:00Z").getUTCDay() === j);
    if (!ss.length) return { jour: j, titre: null, detail: "" };
    const nbExos = ss.reduce((a, s) => a + (s.exercices_seance?.length ?? 0), 0);
    return {
      jour: j,
      titre: ss.map((s) => s.titre ?? libelleType(s.type)).join(" + "),
      detail: [nbExos ? `${nbExos} exercices` : libelleType(ss[0].type), `${ss[0].duree_min ?? "—"} min`].join(" · "),
      href: `/sport/seance/${ss[0].id}`,
    };
  });

  const faites = seances.filter((s) => s.etat === "faite");
  const passees = seances.filter((s) => s.jour < auj);
  const regularite = passees.length ? Math.round((passees.filter((s) => s.etat === "faite").length / passees.length) * 100) : null;
  const kcal = faites.reduce((a, s) => a + Number(s.kcal ?? 0), 0);
  const parSemaine = new Map<number, typeof seances>();
  for (const s of seances) parSemaine.set(s.semaine ?? 0, [...(parSemaine.get(s.semaine ?? 0) ?? []), s]);
  const finTexte = prog.fin ? new Date(prog.fin + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : null;
  const etat = pos?.avant ? "À venir" : pos?.apres ? "Terminé" : "Actif";
  const nbParSemaine = reglages.seances_perso.length || jours.filter((j) => j.titre).length;

  return (
    <ModuleFrame
      module="sport"
      surTitre={`${prog.nom} · semaine ${semaineCourante} / ${nbSemaines}`}
      titre="Programme"
      action={
        <Link
          href="/sport/programme/modifier"
          aria-label="Modifier le programme"
          className="kv-iconbtn border border-line-default bg-surface-container-default text-fg-primary"
        >
          <Icon name="tune" size={22} />
        </Link>
      }
      pied={vue === "seances" ? <BoutonCreerSeance /> : undefined}
    >
      <RealtimeRefresh tables={["seances", "programmes", "defis", "defis_suivi"]} />
      <div className="flex flex-col gap-[var(--stack-lg)]">
        <Segments items={VUES} actif={vue} label="Vue du programme" />

        {vue === "semaine" && (
          <div className="cascade flex flex-col gap-[var(--stack-lg)]">
            {/* Programme en cours */}
            <section
              data-module="sport"
              data-theme="dark"
              className="kv-ground overflow-hidden rounded-[var(--radius-card-hero)] bg-surface-page text-fg-primary border border-line-subtle"
            >
              <div className="kv-ground-content flex flex-col gap-[var(--stack-md)] p-[var(--inset-lg)]">
                <div className="flex items-center justify-between gap-[var(--inline-md)]">
                  <span className={`kv-tag ${etat === "Actif" ? "kv-tag-success" : "kv-tag-neutral"}`}>
                    {etat === "Actif" && <Icon name="check" size={14} />} {etat}
                  </span>
                  <span className="kv-mono">{nbSemaines} semaines</span>
                </div>
                <div>
                  <h2 className="type-display-lg">{prog.nom}</h2>
                  <p className="mt-[var(--stack-xs)] type-body-md text-fg-secondary">
                    {nbParSemaine} séance{nbParSemaine > 1 ? "s" : ""} par semaine
                  </p>
                </div>
                <div className="flex flex-col gap-[var(--stack-xs)]">
                  <div className="flex items-baseline justify-between">
                    <span className="type-label-lg">
                      Semaine {semaineCourante}
                      <span className="text-fg-tertiary"> / {nbSemaines}</span>
                    </span>
                    {finTexte && <span className="kv-mono">fin {finTexte}</span>}
                  </div>
                  <div className="kv-progress-track" aria-hidden>
                    <div
                      className="kv-progress-fill pousse-x bg-action-primary"
                      style={{ width: `${(Math.min(semaineCourante, nbSemaines) / nbSemaines) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </section>

            <SemaineType jours={jours} note="touche une séance" />

            <DefisProgramme defis={defis} finProgramme={prog.fin} />
          </div>
        )}

        {vue === "plan" && (
          <div className="cascade flex flex-col gap-[var(--stack-lg)]">
            {/* Infos secondaires */}
            <section className="grid grid-cols-3 gap-[var(--inline-md)]">
              <div className="kv-stat">
                <span className="kv-overline">Séances</span>
                <span className="kv-stat-row">
                  <span className="kv-stat-value">{faites.length}</span>
                  <span className="kv-mono">/ {seances.length}</span>
                </span>
              </div>
              <div className="kv-stat">
                <span className="kv-overline">Brûlées</span>
                <span className="kv-stat-row">
                  <span className="kv-stat-value">{kcal >= 10000 ? `${Math.round(kcal / 1000)}k` : kcal.toLocaleString("fr-FR")}</span>
                  <span className="kv-mono">kcal</span>
                </span>
              </div>
              <div className="kv-stat">
                <span className="kv-overline">Régularité</span>
                <span className="kv-stat-row">
                  <span className="kv-stat-value">{regularite ?? "—"}</span>
                  {regularite !== null && <span className="kv-mono">%</span>}
                </span>
              </div>
            </section>

            <section className="flex flex-col gap-[var(--stack-sm)]">
              <h2 className="px-[var(--inline-xs)] type-title-lg">Toutes les semaines</h2>
              <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
                {[...parSemaine.keys()]
                  .sort((a, b) => a - b)
                  .map((n) => {
                    const ss = parSemaine.get(n) ?? [];
                    const ok = ss.filter((s) => s.etat === "faite").length;
                    const courante = n === semaineCourante;
                    return (
                      <li key={n} className="border-b border-line-subtle last:border-b-0">
                        <details open={courante} className="group">
                          <summary className="tap flex cursor-pointer list-none items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)]">
                            <span
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full type-label-md ${
                                courante
                                  ? "bg-action-primary text-fg-on-brand"
                                  : ok === ss.length
                                    ? "bg-feedback-success-subtle text-feedback-success-text"
                                    : "bg-action-tertiary text-fg-secondary"
                              }`}
                            >
                              {ok === ss.length && !courante ? <Icon name="check" size={16} /> : n}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block type-title-sm">Semaine {n}</span>
                              <span className="block kv-mono">
                                à partir du {new Date(ss[0].jour + "T12:00:00").toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}
                              </span>
                            </span>
                            <span className="kv-mono">
                              {ok}/{ss.length}
                            </span>
                            <Icon name="expand_more" size={20} className="text-icon-tertiary transition-transform group-open:rotate-180" />
                          </summary>
                          <ul className="pb-[var(--inset-xs)]">
                            {ss.map((s) => (
                              <li key={s.id}>
                                <Link href={`/sport/seance/${s.id}`} className="tap flex items-center gap-[var(--inline-lg)] px-[var(--inset-md)]">
                                  <Icon
                                    name={s.etat === "faite" ? "check_circle" : s.type === "boxe" ? "sports_mma" : "fitness_center"}
                                    size={20}
                                    filled={s.etat === "faite"}
                                    className={s.etat === "faite" ? "text-feedback-success-text" : s.jour === auj ? "text-fg-brand" : "text-icon-tertiary"}
                                  />
                                  <span className="min-w-0 flex-1">
                                    <span className={`block truncate type-body-md ${s.jour === auj ? "font-semibold" : ""}`}>
                                      {s.titre ?? libelleType(s.type)}
                                    </span>
                                    <span className="block kv-mono">
                                      {new Date(s.jour + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long", day: "numeric" })} · {s.duree_min} min
                                      {s.etat === "faite" ? ` · ${Number(s.kcal ?? 0)} kcal` : ""}
                                    </span>
                                  </span>
                                  <Icon name="chevron_right" size={18} className="text-icon-tertiary" />
                                </Link>
                              </li>
                            ))}
                          </ul>
                        </details>
                      </li>
                    );
                  })}
              </ul>
            </section>

            <Link
              href="/sport/historique"
              className="tap flex items-center gap-[var(--inline-lg)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-md)] py-[var(--inset-sm)]"
            >
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
                <Icon name="history" size={20} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block kv-overline">Historique</span>
                <span className="block truncate type-title-sm">
                  {faites.length} séance{faites.length > 1 ? "s" : ""} terminée{faites.length > 1 ? "s" : ""}
                </span>
              </span>
              <Icon name="chevron_right" size={20} className="text-icon-tertiary" />
            </Link>

            <Link href="/sport/programme/nouveau" className="kv-btn kv-btn-secondary kv-btn-lg kv-btn-block">
              <Icon name="add" size={20} />
              <span className="kv-btn-label">Nouveau programme</span>
            </Link>
          </div>
        )}

        {vue === "seances" && <MesSeances modeles={Object.values(modeles)} perso={reglages.seances_perso} />}
      </div>
    </ModuleFrame>
  );
}

/** Onglet Programme sans programme actif : créer le sien à partir de ses séances, ou gérer ses séances. */
async function sansProgramme(supabase: Db, userId: string, vueDemandee: string | undefined) {
  const [params, modeles] = await Promise.all([parametresSport(supabase, userId), chargerModeles(supabase, userId)]);
  const liste = Object.values(modeles);
  // Sans programme à suivre (mode « mes séances »), ou sans aucune séance à poser, l'onglet s'ouvre sur ses séances.
  const suitProgramme = params.mode === "programme" && liste.length > 0;
  const mesSeances = vueDemandee === "seances" || (!suitProgramme && vueDemandee !== "programme");
  const vueProgramme = { cle: "programme", label: "Programme", href: "/sport/programme?vue=programme" } as const;
  const vueSeances = { cle: "seances", label: "Mes séances", href: "/sport/programme?vue=seances" } as const;
  const vues = suitProgramme ? [vueProgramme, vueSeances] : [vueSeances, vueProgramme];
  return (
    <ModuleFrame
      module="sport"
      surTitre={mesSeances ? "Mes séances" : "Aucun programme actif"}
      titre={mesSeances ? "Séances" : "Programme"}
      pied={
        mesSeances ? (
          <BoutonCreerSeance />
        ) : (
          <Link href="/sport/programme/nouveau" className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block kv-btn-has-end">
            <span className="kv-btn-label">Créer mon programme</span>
            <span className="kv-btn-end">
              <Icon name="arrow_forward" size={22} />
            </span>
          </Link>
        )
      }
    >
      <div className="flex flex-col gap-[var(--stack-lg)]">
        <Segments items={vues} actif={mesSeances ? "seances" : "programme"} label="Vue du programme" />
        {mesSeances ? (
          <MesSeances modeles={liste} perso={params.seances_perso} />
        ) : (
          <div className="flex flex-col gap-[var(--stack-lg)]">
            <Link
              href="/sport/programme/nouveau"
              data-module="sport"
              data-theme="dark"
              className="kv-ground block overflow-hidden rounded-[var(--radius-card-hero)] bg-surface-page text-fg-primary border border-line-subtle active:opacity-95"
            >
              <div className="kv-ground-content flex flex-col gap-[var(--stack-lg)] p-[var(--inset-lg)]">
                <span className="kv-tag kv-tag-neutral self-start">Aucun programme</span>
                <div>
                  <h2 className="type-display-lg">Crée ton programme.</h2>
                  <p className="mt-[var(--stack-xs)] type-body-md text-fg-secondary">
                    Pose tes séances sur la semaine, choisis le nombre de semaines : elles arrivent dans Sport, jour par jour.
                  </p>
                </div>
              </div>
            </Link>

            <section className="flex flex-col gap-[var(--stack-sm)]">
              <h2 className="px-[var(--inline-xs)] type-title-lg">Comment ça marche</h2>
              <ol className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
                {[
                  ["Mes séances", `Tes exercices, tes séries, ton ordre${liste.length ? ` — tu en as ${liste.length}.` : " — crée la première."}`],
                  ["Semaine type", "Tu poses chaque séance sur son jour ; les autres jours, repos."],
                  ["C’est parti", "La semaine se répète le temps du programme. Tu la modifies quand tu veux."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-[var(--inline-lg)] border-b border-line-subtle px-[var(--inset-md)] py-[var(--inset-sm)] last:border-b-0">
                    <span className="kv-mono pt-0.5 !text-fg-brand">{String(i + 1).padStart(2, "0")}</span>
                    <span>
                      <span className="block type-title-sm">{t}</span>
                      <span className="block type-body-sm text-fg-secondary">{d}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}
      </div>
    </ModuleFrame>
  );
}

/** « Créer une séance » : l'action de la vue Mes séances, en barre fixe. */
function BoutonCreerSeance() {
  return (
    <Link href="/sport/ma-seance/nouvelle" className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block">
      <Icon name="add" size={22} />
      <span className="kv-btn-label">Créer une séance</span>
    </Link>
  );
}

const NOMS_JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** « Mes séances » : séances perso enregistrées (et où elles sont au programme), créer une séance. */
function MesSeances({ modeles, perso }: { modeles: ModeleSeance[]; perso: Array<{ jour: number; modele_id: string }> }) {
  return (
    <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Mes séances">
      <p className="px-[var(--inline-xs)] type-body-sm text-fg-secondary">
        Tes séances à toi : enregistre-les une fois, mets-les au programme un jour fixe ou ponctuellement.
      </p>
      {modeles.length === 0 ? (
        <Link
          href="/sport/ma-seance/nouvelle"
          className="flex items-center gap-[var(--inline-lg)] rounded-[var(--radius-card)] border border-dashed border-line-strong p-[var(--inset-md)]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
            <Icon name="add" size={22} />
          </span>
          <span>
            <span className="block type-title-sm">Crée ta propre séance</span>
            <span className="block type-body-sm text-fg-secondary">Tes exercices, tes séries, ton ordre.</span>
          </span>
        </Link>
      ) : (
        <ul className="cascade overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
          {modeles.map((m) => {
            const jours = perso.filter((x) => x.modele_id === m.id).map((x) => NOMS_JOURS[x.jour]);
            return (
              <li key={m.id} className="border-b border-line-subtle last:border-b-0">
                <Link href={`/sport/ma-seance/${m.id}`} className="tap flex items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-action-primary text-fg-on-brand">
                    <Icon name="fitness_center" size={20} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-title-sm">{m.nom}</span>
                    <span className="block kv-mono">
                      {m.circuit
                        ? `Circuit · ${mesureModele(m).nb} étapes · ≈ ${mesureModele(m).duree} min`
                        : m.exercices.length
                          ? `${m.exercices.length} exercices · ≈ ${mesureModele(m).duree} min`
                          : "Au chrono"}
                      {jours.length ? ` · chaque ${jours.join(", ")}` : ""}
                    </span>
                  </span>
                  <Icon name="chevron_right" size={20} className="text-icon-tertiary" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
