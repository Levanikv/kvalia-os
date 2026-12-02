"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { AlimentSortie, RecetteSortie, Repas, RepasEnregistre, RepasPrecedent } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { ChampRecherche } from "@/components/ChampRecherche";
import { Icon } from "@/components/Icon";
import { Segments } from "@/components/Segments";
import { Toast } from "@/components/Toast";
import { useAjout } from "../Ajout";
import { ajouterAuJournalAction, enregistrerRepasAction, noterRepasAction, renommerRepasAction, repeterRepasAction, supprimerRepasAction } from "../actions";
import { CHAMP } from "../CreerAliment";
import { Etoile } from "../Etoile";
import { CarteRecette } from "../recettes/CarteRecette";

/**
 * Corps de la page « Ajouter à un repas » : quatre sources, une seule à l'écran (segmented control).
 * Favoris → ses aliments, recettes et repas à l'étoile ; Aliments → la feuille d'ajout (`useAjout`) ;
 * Recettes → ses recettes (ajout d'une portion d'un geste, ou la fiche pour choisir) ; Repas → ses repas
 * enregistrés, notés d'un geste. Tout vient de sa base : l'app ne propose rien.
 */
type Source = "favoris" | "aliments" | "recettes" | "repas";
type Props = {
  jour: string;
  /** Où revenir une fois le repas noté. */
  retour: string;
  repas: Repas;
  libelle: string;
  /** Ce qui est déjà noté pour ce repas. */
  dejaKcal: number;
  dejaLignes: number;
  recettes: RecetteSortie[];
  mesRepas: RepasEnregistre[];
  alimentsFavoris: AlimentSortie[];
  recents: AlimentSortie[];
  precedent?: RepasPrecedent;
};

const SOURCES = [
  { cle: "favoris", label: "Favoris" },
  { cle: "aliments", label: "Aliments" },
  { cle: "recettes", label: "Recettes" },
  { cle: "repas", label: "Repas" },
] as const;
const nf = (n: number) => n.toLocaleString("fr-FR");

export function AjouterRepas({ jour, retour, repas, libelle, dejaKcal, dejaLignes, recettes, mesRepas, alimentsFavoris, recents, precedent }: Props) {
  const router = useRouter();
  const { ouvrir } = useAjout();
  const aDesFavoris = alimentsFavoris.length > 0 || recettes.some((r) => r.favori) || mesRepas.some((r) => r.favori);
  const [source, setSource] = useState<Source>(aDesFavoris ? "favoris" : "aliments");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [gere, setGere] = useState<RepasEnregistre | null>(null);
  const [nom, setNom] = useState("");
  const [occupe, start] = useTransition();

  /** Note puis revient au journal du jour, où la ligne vient d'apparaître. */
  const noter = (f: () => Promise<{ ok: boolean; erreur?: string }>) =>
    start(async () => {
      const r = await f();
      if (!r.ok) return setMessage(r.erreur ?? "Action impossible.");
      router.push(retour);
      router.refresh();
    });
  /** Change sa base (renommer, supprimer, enregistrer) et reste sur la page. */
  const gerer = (f: () => Promise<{ ok: boolean; erreur?: string }>, fait: string) =>
    start(async () => {
      const r = await f();
      setMessage(r.ok ? fait : (r.erreur ?? "Action impossible."));
      if (!r.ok) return;
      setGere(null);
      router.refresh();
    });
  const t = q.trim().toLowerCase();
  const pourCeRepas = (r: RecetteSortie) => !r.repas.length || r.repas.includes(repas);
  const visibles = recettes
    .filter((r) => !t || r.nom.toLowerCase().includes(t))
    .sort((a, b) => Number(b.favori) - Number(a.favori) || Number(pourCeRepas(b)) - Number(pourCeRepas(a)) || a.nom.localeCompare(b.nom, "fr"));
  const lienRecette = (id: string) => `/nutrition/recettes/${id}?repas=${repas}&jour=${jour}`;

  const carteRecette = (r: RecetteSortie) => (
    <CarteRecette
      key={r.id}
      recette={r}
      href={lienRecette(r.id)}
      action={
        <>
          <Etoile key={`${r.id}-${r.favori}`} genre="recette" id={r.id} favori={r.favori} nom={r.nom} />
          <button
            type="button"
            disabled={occupe}
            onClick={() => noter(() => ajouterAuJournalAction({ jour, repas, recette_id: r.id, portions: 1 }))}
            aria-label={`Ajouter une portion de ${r.nom} à ${libelle.toLowerCase()}`}
            className="kv-iconbtn kv-iconbtn-primary shrink-0"
          >
            <Icon name="add" size={22} />
          </button>
        </>
      }
    />
  );
  const carteRepas = (r: RepasEnregistre) => (
    <div
      key={r.id}
      className="flex items-center gap-[var(--inline-xs)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default p-[var(--inset-sm)]"
    >
      <button
        type="button"
        onClick={() => {
          setGere(r);
          setNom(r.nom);
        }}
        className="min-w-0 flex-1 text-left"
        aria-label={`${r.nom} : voir, renommer ou supprimer`}
      >
        <span className="block truncate type-title-sm">{r.nom}</span>
        <span className="block truncate type-body-sm text-fg-secondary">{r.elements.map((e) => e.libelle.split(" · ")[0]).join(", ")}</span>
        <span className="block kv-mono">
          {nf(r.kcal)} kcal · P {nf(r.prot)} · G {nf(r.gluc)} · L {nf(r.lip)}
        </span>
      </button>
      <Etoile key={`${r.id}-${r.favori}`} genre="repas" id={r.id} favori={r.favori} nom={r.nom} />
      <button
        type="button"
        disabled={occupe}
        onClick={() => noter(() => noterRepasAction(r.id, jour, repas))}
        aria-label={`Noter ${r.nom} à ${libelle.toLowerCase()}`}
        className="kv-iconbtn kv-iconbtn-primary shrink-0"
      >
        <Icon name="add" size={22} />
      </button>
    </div>
  );
  const listeAliments = (aliments: AlimentSortie[]) => (
    <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
      {aliments.map((a) => (
        <li key={a.id} className="flex items-center border-b border-line-subtle pr-[var(--inset-xs)] last:border-b-0">
          <button
            type="button"
            onClick={() => ouvrir({ repas, jour, aliment: a })}
            className="tap flex min-w-0 flex-1 items-center gap-[var(--inline-lg)] py-[var(--inset-sm)] pl-[var(--inset-md)] pr-[var(--inset-xs)] text-left"
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate type-title-sm">{a.nom}</span>
              <span className="block truncate type-body-sm text-fg-secondary">{[a.marque, `${nf(a.kcal)} kcal / 100 g`].filter(Boolean).join(" · ")}</span>
            </span>
            <Icon name="add_circle" size={24} className="shrink-0 text-fg-brand" />
          </button>
          <Etoile key={`${a.id}-${a.favori}`} genre="aliment" id={a.id} favori={a.favori} nom={a.nom} />
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-[var(--stack-lg)]">
      <header className="flex flex-col gap-[var(--stack-xs)] px-[var(--inline-xs)]">
        <h2 className="type-display-md">{libelle}</h2>
        <p className="type-body-md text-fg-secondary">{dejaKcal > 0 ? `${nf(dejaKcal)} kcal déjà notées` : "Rien de noté pour l’instant"}</p>
      </header>

      {precedent && (
        <button
          type="button"
          disabled={occupe}
          onClick={() => noter(() => repeterRepasAction(jour, repas))}
          className="tap flex items-center gap-[var(--inline-md)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-md)] py-[var(--inset-sm)] text-left"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-container-sunken text-fg-secondary">
            <Icon name="replay" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block type-title-sm">Comme la dernière fois</span>
            <span className="block truncate type-body-sm text-fg-secondary">{precedent.libelles.map((l) => l.split(" · ")[0]).join(", ")}</span>
          </span>
          <span className="shrink-0 type-label-lg tabular-nums">{nf(precedent.kcal)} kcal</span>
        </button>
      )}

      <Segments items={SOURCES} actif={source} label="D’où vient ce repas" onChoisir={setSource} />

      {source === "favoris" && (
        <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Mes favoris">
          {!aDesFavoris && (
            <Vide>Aucun favori pour l’instant. Touche l’étoile d’un aliment, d’une recette ou d’un repas : il arrive ici, à un geste du journal.</Vide>
          )}
          {mesRepas.some((r) => r.favori) && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Repas</h3>
              {mesRepas.filter((r) => r.favori).map(carteRepas)}
            </div>
          )}
          {recettes.some((r) => r.favori) && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Recettes</h3>
              {recettes.filter((r) => r.favori).map(carteRecette)}
            </div>
          )}
          {alimentsFavoris.length > 0 && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Aliments</h3>
              {listeAliments(alimentsFavoris)}
            </div>
          )}
        </section>
      )}

      {source === "aliments" && (
        <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Aliments">
          <button type="button" onClick={() => ouvrir({ repas, jour })} className="kv-field-box w-full !rounded-[var(--radius-control)] text-left">
            <Icon name="search" size={22} className="shrink-0 text-icon-tertiary" />
            <span className="type-body-md text-fg-tertiary">Skyr, riz basmati, un produit de marque…</span>
          </button>
          <div className="grid grid-cols-4 gap-[var(--inline-sm)]">
            {(
              [
                ["scan", "barcode_scanner", "Scanner"],
                ["photo", "photo_camera", "Photo"],
                ["libre", "bolt", "Saisie rapide"],
                ["creer", "add", "Créer"],
              ] as const
            ).map(([mode, icone, titre]) => (
              <button
                key={mode}
                type="button"
                onClick={() => ouvrir(mode === "creer" ? { repas, jour, creer: true } : { repas, jour, mode })}
                className="tap flex flex-col items-center gap-[var(--stack-sm)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-xs)] py-[var(--inset-md)]"
              >
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
                  <Icon name={icone} size={24} />
                </span>
                <span className="text-center type-label-md">{titre}</span>
              </button>
            ))}
          </div>
          {recents.length > 0 && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Récents</h3>
              {listeAliments(recents)}
            </div>
          )}
        </section>
      )}

      {source === "recettes" && (
        <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Mes recettes">
          {recettes.length > 0 && <ChampRecherche valeur={q} onChange={setQ} placeholder="Chercher une recette" label="Chercher une recette" />}
          {visibles.map(carteRecette)}
          {visibles.length === 0 && <Vide>{recettes.length ? "Aucune recette pour cette recherche." : "Aucune recette : crée la première."}</Vide>}
          <Link href="/nutrition/recettes/nouvelle" className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
            <Icon name="add" size={20} />
            <span className="kv-btn-label">Nouvelle recette</span>
          </Link>
        </section>
      )}

      {source === "repas" && (
        <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Mes repas enregistrés">
          {mesRepas.map(carteRepas)}
          {mesRepas.length === 0 && (
            <Vide>Aucun repas enregistré. Note un repas au journal, puis enregistre-le : tu le renoteras d’un geste, avec tous ses aliments.</Vide>
          )}
          {dejaLignes > 0 && (
            <button
              type="button"
              disabled={occupe}
              onClick={() => gerer(() => enregistrerRepasAction(libelle, jour, repas), `« ${libelle} » enregistré : renomme-le si tu veux`)}
              className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block"
            >
              <Icon name="bookmark_add" size={20} />
              <span className="kv-btn-label">Enregistrer ce qui est noté ({nf(dejaKcal)} kcal)</span>
            </button>
          )}
        </section>
      )}

      <BottomSheet
        ouvert={!!gere}
        onFermer={() => setGere(null)}
        titre={gere?.nom}
        module="nutrition"
        pied={
          gere ? (
            <div className="flex gap-[var(--inline-md)]">
              <button
                type="button"
                disabled={occupe}
                onClick={() => gerer(() => supprimerRepasAction(gere.id), `« ${gere.nom} » supprimé`)}
                className="kv-btn kv-btn-tertiary kv-btn-lg flex-1 text-feedback-danger-text"
              >
                Supprimer
              </button>
              <button
                type="button"
                disabled={occupe || !nom.trim() || nom.trim() === gere.nom}
                onClick={() => gerer(() => renommerRepasAction(gere.id, nom.trim()), "Repas renommé")}
                className="kv-btn kv-btn-primary kv-btn-lg flex-[1.6]"
              >
                <span className="kv-btn-label">Renommer</span>
              </button>
            </div>
          ) : undefined
        }
      >
        {gere && (
          <div className="flex flex-col gap-[var(--stack-md)] pt-[var(--stack-xs)]">
            <label className="flex flex-col gap-[var(--stack-xs)]">
              <span className="px-[var(--inline-xs)] type-title-sm">Nom</span>
              <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} className={CHAMP} />
            </label>
            <ul>
              {gere.elements.map((e, i) => (
                <li
                  key={`${e.libelle}-${i}`}
                  className="flex items-baseline justify-between gap-[var(--inline-lg)] border-b border-line-subtle py-[var(--inset-xs)] last:border-b-0"
                >
                  <span className="min-w-0 truncate type-body-md">{e.libelle}</span>
                  <span className="shrink-0 kv-mono">
                    {e.quantite_g ? `${nf(e.quantite_g)} g · ` : ""}
                    {nf(e.kcal)} kcal
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </BottomSheet>
      <Toast message={message} onFermer={() => setMessage(null)} bas="var(--stack-lg)" />
    </div>
  );
}

function Vide({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-[var(--radius-card)] border border-dashed border-line-strong p-[var(--inset-lg)] text-center type-body-sm text-fg-secondary">
      {children}
    </p>
  );
}
