"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { deroulerCircuit, libelleEtape, reposApres, resumeCircuit, type Circuit, type PhaseCircuit } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { chrono, demarrer, terminer } from "../../actions";
import { formatChrono } from "../../lib";

/**
 * Circuit au minuteur (ADR 0026), plein écran. Avant : le circuit en une liste et « Démarrer ». Pendant : une seule
 * chose à l'écran — l'étape et son compte à rebours (ou ses répétitions, avec « Fait » pour passer à la suivante) —,
 * la suite annoncée dessous, le tour et le chrono de la séance en haut. Le fond change entre effort et repos, trois
 * bips annoncent chaque changement, l'écran reste allumé. Après : la durée réelle, puis la fin de séance habituelle.
 *
 * Le temps est compté sur l'horloge (pas sur des intervalles) : si le téléphone se met en veille, on retombe au bon
 * endroit au réveil. Le déroulé vient du noyau (`deroulerCircuit`) ; le chrono de la séance est celui du serveur
 * (`demarrer_seance`, `chrono_seance`, `terminer_seance`), donc les calories suivent la durée réelle.
 */
export type SeanceCircuit = {
  id: string;
  titre: string;
  etat: string;
  jour: string;
  estAujourdhui: boolean;
  duree_min: number | null;
  kcal: number;
  notes: string | null;
};

/** Le repos entre les étapes en un mot : sa durée s'il est le même partout, « variable » sinon. */
function reposEtapes(c: Circuit): string {
  const repos = new Set(c.etapes.slice(0, -1).map((_, i) => reposApres(c, i)));
  if (repos.size > 1) return "Variable";
  const [r = 0] = [...repos];
  return r ? formatChrono(r) : "—";
}
const LIBELLES: Record<PhaseCircuit["genre"], string> = { preparation: "Prépare-toi", effort: "Effort", repos: "Repos", repos_tour: "Repos entre les tours" };

/** Bips : un contexte audio ouvert au premier geste (obligatoire sur iPhone), réutilisé ensuite. */
function useBips() {
  const ctx = useRef<AudioContext | null>(null);
  const ouvrir = useCallback(() => {
    const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!ctx.current && Audio) ctx.current = new Audio();
    ctx.current?.resume().catch(() => {});
  }, []);
  const bip = useCallback((frequence: number, duree = 0.12) => {
    const c = ctx.current;
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.value = frequence;
    g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.35, c.currentTime + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + duree);
    o.connect(g).connect(c.destination);
    o.start();
    o.stop(c.currentTime + duree + 0.02);
  }, []);
  useEffect(() => () => void ctx.current?.close().catch(() => {}), []);
  return { ouvrir, bip };
}

/** Garde l'écran allumé tant que `actif` (repris au retour sur l'app). Sans effet si le navigateur ne sait pas. */
function useEcranAllume(actif: boolean) {
  useEffect(() => {
    if (!actif || !("wakeLock" in navigator)) return;
    let verrou: WakeLockSentinel | null = null;
    const prendre = () =>
      navigator.wakeLock
        .request("screen")
        .then((v) => {
          verrou = v;
        })
        .catch(() => {});
    const auRetour = () => document.visibilityState === "visible" && prendre();
    prendre();
    document.addEventListener("visibilitychange", auRetour);
    return () => {
      document.removeEventListener("visibilitychange", auRetour);
      verrou?.release().catch(() => {});
    };
  }, [actif]);
}

type Jeu = {
  /** Rang de la phase en cours. */
  i: number;
  /** Début de la phase (horloge, ms), décalé des pauses. */
  debutPhase: number;
  debutTour: number;
  debutSeance: number;
  /** Instant de la mise en pause, ou `null` si ça tourne. */
  pause: number | null;
};

export function CircuitLive({ seance, circuit }: { seance: SeanceCircuit; circuit: Circuit }) {
  const router = useRouter();
  const phases = useMemo(() => deroulerCircuit(circuit), [circuit]);
  const [jeu, setJeu] = useState<Jeu | null>(null);
  const [fini, setFini] = useState<number | null>(null);
  const [maintenant, setMaintenant] = useState(0);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, start] = useTransition();
  const { ouvrir, bip } = useBips();
  const dernierBip = useRef("");
  useEcranAllume(!!jeu && fini === null);

  const phase = jeu ? phases[jeu.i] : null;
  const enPause = !!jeu && jeu.pause !== null;
  const horloge = jeu?.pause ?? maintenant;
  const ecoule = jeu ? Math.max(0, (horloge - jeu.debutPhase) / 1000) : 0;
  const reste = phase?.duree_s != null ? Math.max(0, phase.duree_s - ecoule) : null;

  /** Depuis l'état `j`, passe à la phase `i` (ou termine) à l'instant `t`. */
  const aller = useCallback(
    (j: Jeu, i: number, t: number) => {
      if (i >= phases.length) return setFini(Math.round((t - j.debutSeance) / 1000));
      const rang = Math.max(0, i);
      const cible = phases[rang];
      const nouveauTour = rang === 0 || (cible.genre === "effort" && cible.etape === 0 && cible.tour !== phases[j.i].tour);
      setJeu({ ...j, i: rang, debutPhase: t, debutTour: nouveauTour ? t : j.debutTour, pause: j.pause === null ? null : t });
    },
    [phases],
  );

  // L'horloge : dix fois par seconde tant que ça tourne. Une phase au temps écoulée fait avancer, même après une veille.
  useEffect(() => {
    if (!jeu || fini !== null || jeu.pause !== null) return;
    const battre = () => {
      const t = Date.now();
      setMaintenant(t);
      const p = phases[jeu.i];
      if (p.duree_s === null) return;
      const r = p.duree_s - (t - jeu.debutPhase) / 1000;
      // 3, 2, 1 avant chaque changement, puis un bip long : plus aigu pour un effort, plus grave pour un repos.
      const seconde = Math.ceil(r);
      if (seconde >= 1 && seconde <= 3 && dernierBip.current !== `${jeu.i}-${seconde}`) {
        dernierBip.current = `${jeu.i}-${seconde}`;
        bip(660);
      }
      if (r <= 0) {
        const suivante = phases[jeu.i + 1];
        bip(suivante?.genre === "effort" ? 990 : 440, 0.45);
        navigator.vibrate?.(suivante ? 180 : [180, 90, 180]);
        aller(jeu, jeu.i + 1, jeu.debutPhase + p.duree_s * 1000);
      }
    };
    battre();
    const minuterie = setInterval(battre, 100);
    return () => clearInterval(minuterie);
  }, [jeu, fini, phases, aller, bip]);

  const lancer = () => {
    ouvrir();
    setErreur(null);
    const t = Date.now();
    setMaintenant(t);
    setFini(null);
    setJeu({ i: 0, debutPhase: t, debutTour: t, debutSeance: t, pause: null });
    // Le chrono de la séance tourne côté serveur : c'est lui qui donne la durée réelle et les calories.
    if (seance.etat === "prevue") demarrer(seance.id).catch((e) => setErreur(e instanceof Error ? e.message : "La séance n’a pas pu démarrer."));
  };
  const basculerPause = () => {
    if (!jeu) return;
    const t = Date.now();
    if (jeu.pause === null) {
      setJeu({ ...jeu, pause: t });
      chrono(seance.id, "pause").catch(() => {});
    } else {
      const d = t - jeu.pause;
      setMaintenant(t);
      setJeu({ ...jeu, debutPhase: jeu.debutPhase + d, debutTour: jeu.debutTour + d, debutSeance: jeu.debutSeance + d, pause: null });
      chrono(seance.id, "reprendre").catch(() => {});
    }
  };
  const passer = (d: 1 | -1) => {
    if (!jeu) return;
    ouvrir();
    aller(jeu, jeu.i + d, jeu.pause ?? Date.now());
  };
  const cloturer = () =>
    start(async () => {
      setErreur(null);
      try {
        await terminer(seance.id);
        router.push(`/sport/seance/${seance.id}/fin`);
      } catch (e) {
        setErreur(e instanceof Error ? e.message : "La séance n’a pas pu être terminée.");
      }
    });

  // ---------- Avant de démarrer (ou séance d'un autre jour, ou déjà faite) : le circuit en clair ----------
  if (!jeu) {
    const faite = seance.etat === "faite";
    return (
      <div data-module="sport" className="kv-ground min-h-dvh bg-surface-page text-fg-primary">
        <header className="mx-auto flex max-w-lg items-center gap-[var(--inline-md)] px-[var(--page-gutter)] pt-safe">
          <Link href="/sport" className="kv-iconbtn kv-iconbtn-glass mt-[var(--stack-sm)]" aria-label="Retour">
            <Icon name="chevron_left" size={24} />
          </Link>
        </header>
        <main className="kv-ground-content mx-auto flex max-w-lg flex-col gap-[var(--stack-lg)] px-[var(--page-gutter)] pb-[calc(var(--control-xl)+var(--stack-xl)*2+env(safe-area-inset-bottom))] pt-[var(--stack-md)]">
          <div>
            <p className="kv-overline text-fg-brand">Circuit · minuteur</p>
            <h1 className="type-display-md">{seance.titre}</h1>
            <p className="mt-[var(--stack-2xs)] type-body-sm text-fg-secondary">
              {faite ? `Fait · ${seance.duree_min ?? "—"} min · ${seance.kcal.toLocaleString("fr-FR")} kcal` : resumeCircuit(circuit)}
            </p>
          </div>
          {erreur && (
            <p className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">{erreur}</p>
          )}
          {seance.notes && <p className="type-body-md text-fg-secondary">{seance.notes}</p>}

          <ol className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
            {circuit.etapes.map((e, i) => (
              <li
                key={i}
                className="flex items-center gap-[var(--inline-md)] border-b border-line-subtle px-[var(--inset-md)] py-[var(--inset-sm)] last:border-b-0"
              >
                <span className="kv-mono w-6 shrink-0">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 flex-1 truncate type-title-sm">{e.nom}</span>
                <span className="shrink-0 type-label-lg tabular-nums">{e.mode === "duree" ? formatChrono(e.valeur) : `${e.valeur} reps`}</span>
              </li>
            ))}
          </ol>
          <dl className="grid grid-cols-3 gap-[var(--inline-sm)]">
            {[
              ["Tours", String(circuit.tours)],
              ["Repos étape", reposEtapes(circuit)],
              ["Repos tour", circuit.repos_tour_s ? formatChrono(circuit.repos_tour_s) : "—"],
            ].map(([k, v]) => (
              <div key={k} className="kv-stat">
                <dt className="kv-overline">{k}</dt>
                <dd className="type-title-md tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {!faite && !seance.estAujourdhui && (
            <p className="type-body-sm text-fg-secondary">
              Cette séance est prévue un autre jour : elle se lance le jour même, ou se reporte depuis l’accueil Sport.
            </p>
          )}
        </main>
        {!faite && seance.estAujourdhui && (
          <div className="fixed inset-x-0 bottom-0 z-20 bg-surface-page/85 px-[var(--page-gutter)] pb-[calc(var(--stack-lg)+env(safe-area-inset-bottom))] pt-[var(--stack-sm)] backdrop-blur-md">
            <button type="button" onClick={lancer} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block mx-auto max-w-lg">
              <Icon name="play_arrow" size={24} />
              <span className="kv-btn-label">{seance.etat === "en_cours" ? "Reprendre le circuit du début" : "Démarrer le circuit"}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---------- Terminé ----------
  if (fini !== null) {
    return (
      <div data-module="sport" data-theme="dark" className="kv-ground fixed inset-0 z-50 flex flex-col bg-surface-page text-fg-primary">
        <div className="kv-ground-content mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-[var(--stack-md)] px-[var(--page-gutter)] text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-action-primary text-icon-on-brand">
            <Icon name="check" size={36} />
          </span>
          <p className="kv-overline">Circuit terminé</p>
          <p className="font-black tabular-nums leading-none tracking-tight" style={{ fontSize: "clamp(4rem, 22vw, 7rem)" }}>
            {formatChrono(fini)}
          </p>
          <p className="type-body-md text-fg-secondary">
            {seance.titre} · {circuit.tours} tour{circuit.tours > 1 ? "s" : ""}
          </p>
          {erreur && (
            <p className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">{erreur}</p>
          )}
        </div>
        <div className="mx-auto flex w-full max-w-lg flex-col gap-[var(--stack-sm)] px-[var(--page-gutter)] pb-[calc(var(--stack-lg)+env(safe-area-inset-bottom))]">
          <button type="button" disabled={occupe} onClick={cloturer} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block">
            <span className="kv-btn-label">{occupe ? "…" : "Terminer la séance"}</span>
          </button>
          <button type="button" disabled={occupe} onClick={lancer} className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
            <span className="kv-btn-label">Refaire le circuit</span>
          </button>
        </div>
      </div>
    );
  }

  // ---------- En cours ----------
  const p = phase as PhaseCircuit;
  const effort = p.genre === "effort";
  const suivante = phases.slice(jeu.i + 1).find((x) => x.genre === "effort");
  const etapeSuivante = suivante ? circuit.etapes[suivante.etape] : null;
  const part = p.duree_s ? Math.min(1, ecoule / p.duree_s) : 0;
  const tourEcoule = Math.max(0, (horloge - jeu.debutTour) / 1000);
  const seanceEcoulee = Math.max(0, (horloge - jeu.debutSeance) / 1000);
  // Effort : fond de la couleur d'action, tout le reste : fond sombre. On sait où on en est sans lire.
  const peau = effort ? "bg-action-primary text-fg-on-brand" : "bg-surface-page text-fg-primary";
  const discret = effort ? "opacity-80" : "text-fg-secondary";
  const bouton = effort ? "bg-action-glass text-fg-on-brand" : "bg-surface-container-default text-fg-primary border border-line-default";

  return (
    <div data-module="sport" data-theme="dark" className={`fixed inset-0 z-50 flex flex-col transition-colors duration-300 ${peau}`}>
      <header className="mx-auto flex w-full max-w-lg items-center justify-between gap-[var(--inline-md)] px-[var(--page-gutter)] pt-safe">
        <button
          type="button"
          onClick={() => {
            if (jeu.pause === null) basculerPause();
            setJeu(null);
          }}
          className={`mt-[var(--stack-sm)] flex h-11 w-11 items-center justify-center rounded-full ${bouton}`}
          aria-label="Quitter le minuteur (la séance reste en cours)"
        >
          <Icon name="close" size={24} />
        </button>
        <div className="mt-[var(--stack-sm)] text-center">
          <p className="type-title-sm tabular-nums">
            Tour {p.tour}/{circuit.tours}
          </p>
          <p className={`kv-mono tabular-nums ${discret}`}>{formatChrono(tourEcoule)}</p>
        </div>
        <div className="mt-[var(--stack-sm)] w-11 text-right">
          <p className="type-title-sm tabular-nums" aria-label="Durée de la séance">
            {formatChrono(seanceEcoulee)}
          </p>
        </div>
      </header>

      {/* Étapes du tour : une pastille par étape, celle en cours pleine. */}
      <div className="mx-auto mt-[var(--stack-md)] flex w-full max-w-lg gap-[var(--inline-xs)] px-[var(--page-gutter)]" aria-hidden>
        {circuit.etapes.map((_, i) => {
          // Pendant un repos entre deux tours, tout le tour est fait ; pendant la préparation, rien encore.
          const faite = p.genre === "repos_tour" || (p.genre !== "preparation" && i < p.etape);
          const courante = i === p.etape && effort;
          return (
            <span key={i} className={`h-1.5 flex-1 overflow-hidden rounded-full ${effort ? "bg-action-glass" : "bg-data-track"}`}>
              <span
                className={`block h-full rounded-full ${effort ? "bg-surface-container-inverse" : "bg-action-primary"}`}
                style={{ width: faite ? "100%" : courante ? `${p.duree_s ? part * 100 : 50}%` : "0%" }}
              />
            </span>
          );
        })}
      </div>

      <main
        className="mx-auto flex w-full max-w-lg flex-1 flex-col items-center justify-center gap-[var(--stack-sm)] px-[var(--page-gutter)] text-center"
        aria-live="polite"
      >
        <p className={`kv-overline ${discret}`}>{enPause ? "En pause" : LIBELLES[p.genre]}</p>
        <h1 className="type-display-md text-balance">{effort ? p.nom : `Ensuite : ${libelleEtape(circuit.etapes[p.etape])}`}</h1>
        <p className="font-black tabular-nums leading-none tracking-tight" style={{ fontSize: "clamp(6rem, 38vw, 12rem)" }}>
          {reste !== null ? (reste >= 60 ? formatChrono(Math.ceil(reste)) : Math.ceil(reste)) : p.reps}
        </p>
        <p className={`type-title-md ${discret}`}>
          {reste === null ? "répétitions" : p.genre === "preparation" ? "avant le départ" : effort ? "secondes" : "de repos"}
        </p>
      </main>

      <footer className="mx-auto flex w-full max-w-lg flex-col gap-[var(--stack-md)] px-[var(--page-gutter)] pb-[calc(var(--stack-lg)+env(safe-area-inset-bottom))]">
        {/* Pendant l'effort, la suite est annoncée ; pendant un repos, elle est déjà le titre. */}
        {effort && <p className={`text-center type-body-md ${discret}`}>{etapeSuivante ? `Ensuite · ${libelleEtape(etapeSuivante)}` : "Dernière étape"}</p>}
        {effort && reste === null && (
          <button
            type="button"
            onClick={() => passer(1)}
            className="flex h-[var(--control-xl)] w-full items-center justify-center gap-[var(--inline-sm)] rounded-full bg-surface-container-inverse type-title-md text-fg-inverse"
          >
            <Icon name="check" size={24} /> Fait
          </button>
        )}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => passer(-1)}
            disabled={jeu.i === 0}
            className={`flex h-14 w-14 items-center justify-center rounded-full disabled:opacity-40 ${bouton}`}
            aria-label="Étape précédente"
          >
            <Icon name="skip_previous" size={28} />
          </button>
          <button
            type="button"
            onClick={basculerPause}
            className={`flex h-20 w-20 items-center justify-center rounded-full ${effort ? "bg-surface-container-inverse text-fg-inverse" : "bg-action-primary text-icon-on-brand"}`}
            aria-label={enPause ? "Reprendre" : "Mettre en pause"}
          >
            <Icon name={enPause ? "play_arrow" : "pause"} size={40} />
          </button>
          <button
            type="button"
            onClick={() => passer(1)}
            className={`flex h-14 w-14 items-center justify-center rounded-full ${bouton}`}
            aria-label="Étape suivante"
          >
            <Icon name="skip_next" size={28} />
          </button>
        </div>
      </footer>
    </div>
  );
}
