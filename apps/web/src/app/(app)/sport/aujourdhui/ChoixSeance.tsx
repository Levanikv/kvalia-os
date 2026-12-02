"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { EcranPlein } from "@/components/kv/EcranPlein";
import { lancerMaSeanceAction } from "../actions";

type Props = {
  aujourdhui: string;
  modeles: Array<{ id: string; nom: string; nb: number; duree: number }>;
  /** Séance du programme déjà prévue aujourd'hui : on la rappelle, on n'en pose pas une autre par-dessus. */
  auProgramme: { id: string; titre: string } | null;
  /** Séance déjà posée aujourd'hui (hors programme), pas encore commencée. */
  proposition: { id: string; titre: string } | null;
};

/** Le choix du jour : une de mes séances, lancée d'un geste. */
export function ChoixSeance({ aujourdhui, modeles, auProgramme, proposition }: Props) {
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, start] = useTransition();

  function lancer(modeleId: string) {
    setErreur(null);
    start(async () => {
      const r = await lancerMaSeanceAction(modeleId, aujourdhui);
      if (!r.ok) return setErreur(r.erreur);
      if (r.valeur.seance_id) router.push(`/sport/seance/${r.valeur.seance_id}`);
    });
  }

  if (auProgramme)
    return (
      <EcranPlein
        retour="/sport"
        ferme
        surTitre="Aujourd’hui"
        titre={auProgramme.titre}
        sousTitre="Elle est déjà au programme aujourd’hui."
        pied={
          <Link href={`/sport/seance/${auProgramme.id}`} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block kv-btn-has-end">
            <span className="kv-btn-label">Voir ma séance</span>
            <span className="kv-btn-end">
              <Icon name="arrow_forward" size={22} />
            </span>
          </Link>
        }
      >
        <p className="type-body-md text-fg-secondary">
          Envie d’autre chose ? Reporte-la depuis l’accueil Sport : le programme suit, et tu pourras lancer la séance que tu veux.
        </p>
      </EcranPlein>
    );

  return (
    <EcranPlein
      retour="/sport"
      ferme
      surTitre="Aujourd’hui"
      titre="On fait quoi ?"
      sousTitre={modeles.length ? "Lance une de tes séances." : "Tu n’as pas encore de séance."}
    >
      {erreur && (
        <p role="alert" className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">
          {erreur}
        </p>
      )}

      {proposition && (
        <Link
          href={`/sport/seance/${proposition.id}`}
          className="tap flex items-center gap-[var(--inline-md)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-md)] py-[var(--inset-sm)]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-sunken text-fg-brand">
            <Icon name="fitness_center" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block type-title-sm">{proposition.titre} t’attend</span>
            <span className="block type-body-sm text-fg-secondary">Reprendre la séance déjà posée aujourd’hui</span>
          </span>
          <Icon name="chevron_right" size={20} className="text-icon-tertiary" />
        </Link>
      )}

      {modeles.length === 0 && (
        <p className="type-body-md text-fg-secondary">
          Crée ta première séance : choisis tes exercices dans la bibliothèque, règle séries, reps et repos. Tu la retrouveras ici, prête à lancer.
        </p>
      )}
      <ul className="flex flex-col gap-[var(--stack-sm)]">
        {modeles.map((m) => (
          <li key={m.id}>
            <button
              type="button"
              disabled={occupe}
              onClick={() => lancer(m.id)}
              className="tap flex w-full items-center gap-[var(--inline-md)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-md)] py-[var(--inset-md)] text-left"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate type-title-md">{m.nom}</span>
                <span className="block type-body-sm text-fg-secondary">
                  {m.nb} exercice{m.nb > 1 ? "s" : ""} · ≈ {m.duree} min
                </span>
              </span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-action-primary text-fg-on-brand">
                <Icon name="play_arrow" size={22} filled />
              </span>
            </button>
          </li>
        ))}
        <li>
          <Link href="/sport/ma-seance/nouvelle" className={`kv-btn ${modeles.length ? "kv-btn-tertiary" : "kv-btn-primary"} kv-btn-lg kv-btn-block`}>
            <Icon name="add" size={20} />
            <span className="kv-btn-label">Créer une séance</span>
          </Link>
        </li>
      </ul>
    </EcranPlein>
  );
}
