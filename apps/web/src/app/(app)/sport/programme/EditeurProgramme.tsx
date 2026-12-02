"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { ChoixDate } from "@/components/kv/ChoixDate";
import { EcranPlein } from "@/components/kv/EcranPlein";
import { arreterProgrammeAction, creerProgrammeAction, modifierProgrammeAction } from "../actions";

type Case = { jour: number; modele_id: string };
type Props = {
  /** Programme actif à modifier ; absent = on en crée un. */
  programme: { nom: string; debut: string } | null;
  /** Un programme est déjà en cours : en créer un le remplace. */
  remplace: boolean;
  /** Programme généré par l'ancienne version : lui donner une semaine type remplace ses séances générées à venir. */
  herite: boolean;
  initial: { nom: string; semaines: number; seances: Case[] };
  modeles: Array<{ id: string; nom: string; type: string; nb: number; duree: number }>;
  aujourdhui: string;
};

const JOURS = [
  { v: 1, l: "Lundi" },
  { v: 2, l: "Mardi" },
  { v: 3, l: "Mercredi" },
  { v: 4, l: "Jeudi" },
  { v: 5, l: "Vendredi" },
  { v: 6, l: "Samedi" },
  { v: 0, l: "Dimanche" },
];
const parJour = (seances: Case[]) =>
  Object.fromEntries(JOURS.map((j) => [j.v, seances.filter((x) => x.jour === j.v).map((x) => x.modele_id)])) as Record<number, string[]>;

/**
 * Mon programme : un nom, une semaine type (mes séances, jour par jour), un nombre de semaines. Rien n'est généré :
 * les séances posées sont celles que j'ai créées. Sert à créer un programme (creer_programme) et à modifier
 * le programme actif (modifier_programme).
 */
export function EditeurProgramme({ programme, remplace, herite, initial, modeles, aujourdhui }: Props) {
  const router = useRouter();
  const [, start] = useTransition();
  const [nom, setNom] = useState(initial.nom);
  const [jours, setJours] = useState<Record<number, string[]>>(() => parJour(initial.seances));
  const [semaines, setSemaines] = useState(initial.semaines);
  const [depuis, setDepuis] = useState(aujourdhui);
  const [ouvert, setOuvert] = useState<number | null>(null);
  const [confirmeArret, setConfirmeArret] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const modele = (id: string) => modeles.find((m) => m.id === id);
  const seances = JOURS.flatMap((j) => jours[j.v].map((modele_id) => ({ jour: j.v, modele_id })));
  const debut = programme?.debut ?? depuis;
  const fin = (() => {
    const d = new Date(debut + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() + semaines * 7 - 1);
    return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  })();
  const changements =
    !programme || nom.trim() !== initial.nom || semaines !== initial.semaines || JSON.stringify(jours) !== JSON.stringify(parJour(initial.seances));

  function basculer(jour: number, id: string) {
    setJours((x) => ({ ...x, [jour]: x[jour].includes(id) ? x[jour].filter((y) => y !== id) : [...x[jour], id] }));
  }

  function enregistrer() {
    setEnvoi(true);
    setErreur(null);
    start(async () => {
      const r = programme
        ? await modifierProgrammeAction({
            nom: nom.trim() || undefined,
            // On n'envoie que ce qui change : le noyau ne repose les séances que si la semaine type ou la durée bougent.
            semaines: semaines !== initial.semaines ? semaines : undefined,
            seances: JSON.stringify(jours) !== JSON.stringify(parJour(initial.seances)) ? seances : undefined,
            a_partir_de: depuis,
          })
        : await creerProgrammeAction({ nom: nom.trim() || undefined, semaines, seances, debut: depuis });
      if (!r.ok) {
        setEnvoi(false);
        setErreur(r.erreur);
        return;
      }
      router.push("/sport/programme");
      router.refresh();
    });
  }

  function arreter() {
    setEnvoi(true);
    start(async () => {
      const r = await arreterProgrammeAction();
      if (!r.ok) {
        setEnvoi(false);
        setErreur(r.erreur);
        return;
      }
      router.push("/sport/programme");
      router.refresh();
    });
  }

  return (
    <EcranPlein
      retour="/sport/programme"
      surTitre={programme ? "Modifier" : "Nouveau programme"}
      titre="Mon programme"
      sousTitre={
        programme
          ? "Change la semaine type ou la durée : les séances pas encore faites sont reposées, le reste ne bouge pas."
          : "Pose tes séances sur la semaine : elles reviennent chaque semaine, le temps du programme."
      }
      pied={
        <button
          type="button"
          onClick={enregistrer}
          disabled={!changements || envoi || (seances.length === 0 && !(herite && nom.trim() !== initial.nom))}
          className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block"
        >
          <span className="kv-btn-label">{envoi ? "Un instant…" : programme ? "Enregistrer les modifications" : "Créer mon programme"}</span>
        </button>
      }
    >
      {erreur && (
        <p role="alert" className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">
          {erreur}
        </p>
      )}
      {herite && (
        <p className="rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-sm)] type-body-sm text-fg-secondary">
          Ce programme a été généré par l’ancienne version. Si tu poses tes séances sur la semaine, ses séances générées à venir sont remplacées par les
          tiennes. Changer seulement le nom ne touche à rien.
        </p>
      )}
      {!programme && remplace && (
        <p className="rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-sm)] type-body-sm text-fg-secondary">
          Il remplace ton programme en cours à partir de son premier jour. Les séances déjà faites restent dans l’historique.
        </p>
      )}

      {modeles.length === 0 ? (
        <section className="flex flex-col gap-[var(--stack-md)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default p-[var(--inset-md)]">
          <p className="type-body-md text-fg-secondary">Un programme est fait de tes séances. Crée d’abord une séance, puis reviens la poser sur la semaine.</p>
          <Link href="/sport/ma-seance/nouvelle" className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
            <Icon name="add" size={20} />
            <span className="kv-btn-label">Créer une séance</span>
          </Link>
        </section>
      ) : (
        <>
          <label className="flex flex-col gap-[var(--stack-xs)]">
            <span className="px-[var(--inline-xs)] type-title-sm">Nom</span>
            <input
              value={nom}
              onChange={(e) => setNom(e.target.value)}
              maxLength={60}
              placeholder="Ex. Upper / Lower"
              className="h-[var(--control-lg)] w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring"
            />
          </label>

          {/* Semaine type */}
          <section className="flex flex-col gap-[var(--stack-sm)]">
            <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
              <h2 className="type-title-lg">Semaine type</h2>
              <span className="kv-mono">
                {seances.length} séance{seances.length > 1 ? "s" : ""} / sem.
              </span>
            </div>
            <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
              {JOURS.map((j) => {
                const ids = jours[j.v];
                return (
                  <li key={j.v} className="border-b border-line-subtle last:border-b-0">
                    <button
                      type="button"
                      onClick={() => setOuvert(j.v)}
                      className="tap flex w-full items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)] text-left"
                    >
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full type-label-lg ${
                          ids.length ? "bg-action-primary text-fg-on-brand" : "bg-action-tertiary text-fg-secondary"
                        }`}
                      >
                        {j.l[0]}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block type-title-sm">{j.l}</span>
                        <span className="block truncate kv-mono">{ids.length ? ids.map((id) => modele(id)?.nom ?? "Ma séance").join(" + ") : "Repos"}</span>
                      </span>
                      <Icon name="expand_more" size={20} className="text-icon-tertiary" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Semaines */}
          <section className="flex items-center justify-between gap-[var(--inline-md)] rounded-[var(--radius-tile)] border border-line-subtle bg-surface-container-default p-[var(--inset-md)]">
            <div>
              <p className="kv-overline">Durée du programme</p>
              <p className="type-display-md">
                {semaines} <span className="kv-mono">semaine{semaines > 1 ? "s" : ""}</span>
              </p>
              <p className="kv-mono">fin {fin}</p>
            </div>
            <div className="flex gap-[var(--inline-md)]">
              <button
                type="button"
                onClick={() => setSemaines((s) => Math.max(1, s - 1))}
                className="kv-iconbtn kv-iconbtn-lg border border-line-default bg-surface-container-default"
                aria-label="Une semaine de moins"
              >
                <Icon name="remove" size={24} />
              </button>
              <button
                type="button"
                onClick={() => setSemaines((s) => Math.min(52, s + 1))}
                className="kv-iconbtn kv-iconbtn-lg kv-iconbtn-primary"
                aria-label="Une semaine de plus"
              >
                <Icon name="add" size={24} />
              </button>
            </div>
          </section>

          {/* Début / à partir de */}
          <section className="flex flex-col gap-[var(--stack-sm)]">
            <h2 className="px-[var(--inline-xs)] type-title-sm">{programme ? "À partir de" : "Début"}</h2>
            <ChoixDate valeur={depuis} onChange={setDepuis} aujourdhui={aujourdhui} titre={programme ? "Appliquer à partir du" : "Commencer le"} />
            <p className="px-[var(--inline-xs)] type-body-sm text-fg-secondary">
              {programme
                ? "Les séances faites ou en cours ne bougent pas."
                : "Le programme commence à la première séance de la semaine type à partir de ce jour."}
            </p>
          </section>

          <Link href="/sport/ma-seance/nouvelle" className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
            <Icon name="add" size={20} />
            <span className="kv-btn-label">Créer une séance</span>
          </Link>
          {programme && (
            <button type="button" onClick={() => setConfirmeArret(true)} className="kv-btn kv-btn-ghost kv-btn-lg kv-btn-block text-feedback-danger-text">
              <span className="kv-btn-label">Arrêter ce programme</span>
            </button>
          )}
        </>
      )}

      {/* Séances d'un jour */}
      <BottomSheet ouvert={ouvert !== null} onFermer={() => setOuvert(null)} titre={JOURS.find((j) => j.v === ouvert)?.l} module="sport">
        {ouvert !== null && (
          <div className="flex flex-col gap-[var(--stack-sm)]">
            <p className="type-body-sm text-fg-secondary">Une séance de salle par jour, plus la boxe si tu veux. Rien de coché : repos.</p>
            {modeles.map((m) => {
              const on = jours[ouvert].includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => basculer(ouvert, m.id)}
                  className={`flex w-full items-center gap-[var(--inline-lg)] rounded-[var(--radius-tile)] border p-[var(--inset-sm)] text-left ${on ? "border-line-brand-solid bg-surface-container-brand-subtle" : "border-line-default bg-surface-container-default"}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-title-sm">{m.nom}</span>
                    <span className="block type-body-sm text-fg-secondary">
                      {m.nb ? `${m.nb} exercice${m.nb > 1 ? "s" : ""} · ≈ ${m.duree} min` : "Au chrono"}
                    </span>
                  </span>
                  {on && <Icon name="check" size={20} className="text-icon-brand" />}
                </button>
              );
            })}
            <button type="button" onClick={() => setOuvert(null)} className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
              <span className="kv-btn-label">OK</span>
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Arrêt du programme */}
      <BottomSheet ouvert={confirmeArret} onFermer={() => setConfirmeArret(false)} titre="Arrêter ce programme ?" module="sport">
        <div className="flex flex-col gap-[var(--stack-md)]">
          <p className="type-body-md text-fg-secondary">
            Ses séances à venir disparaissent. Les séances faites restent dans l’historique, et tes séances ne sont pas touchées.
          </p>
          <button type="button" onClick={arreter} disabled={envoi} className="kv-btn kv-btn-primary kv-btn-lg kv-btn-block">
            <span className="kv-btn-label">{envoi ? "Un instant…" : "Arrêter le programme"}</span>
          </button>
          <button type="button" onClick={() => setConfirmeArret(false)} className="kv-btn kv-btn-ghost kv-btn-lg kv-btn-block">
            <span className="kv-btn-label">Annuler</span>
          </button>
        </div>
      </BottomSheet>
    </EcranPlein>
  );
}
