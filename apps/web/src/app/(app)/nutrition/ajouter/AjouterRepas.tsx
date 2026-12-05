"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { AlimentSortie, RecetteSortie, Repas, RepasEnregistre, RepasPrecedent } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { ChampRecherche } from "@/components/ChampRecherche";
import { Icon } from "@/components/Icon";
import { Segments } from "@/components/Segments";
import { Toast } from "@/components/Toast";
import { useAjout } from "../Ajout";
import {
  ajouterAuJournalAction,
  chercherAlimentAction,
  enregistrerRepasAction,
  noterRepasAction,
  renommerRepasAction,
  repeterRepasAction,
  supprimerRepasAction,
} from "../actions";
import { CHAMP } from "../CreerAliment";
import { Etoile } from "../Etoile";
import { titreAliment } from "../Quantite";
import { CarteRecette } from "../recettes/CarteRecette";

/**
 * Corps de la page « Ajouter à un repas » : **une seule recherche, au-dessus des quatre onglets** (segmented
 * control) — elle filtre l'onglet affiché et suit quand on en change. Favoris → ses aliments, recettes et repas à
 * l'étoile ; Aliments → la base (aliments courants tout de suite, produits de marque juste après), et sans
 * recherche : scan, photo, saisie rapide, création, récents ; Recettes → les siennes ; Repas → ses repas enregistrés.
 *
 * **Ajout en série** : noter quelque chose ne quitte pas la page. Un message confirme, le total du repas se met à
 * jour, et on enchaîne sur l'aliment suivant ; « Terminé » (barre fixe) ou la croix ramènent au journal.
 */
type Source = "favoris" | "aliments" | "recettes" | "repas";
type Props = {
  jour: string;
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
const PLACEHOLDERS: Record<Source, string> = {
  favoris: "Chercher dans mes favoris",
  aliments: "Banane, skyr, pain de mie…",
  recettes: "Chercher une recette",
  repas: "Chercher un repas enregistré",
};
/** Au-dessus de la barre « Terminé » (pied de l'écran). */
const BAS_TOAST_PIED = "calc(var(--page-tabbar-offset) + var(--tabbar-h) + var(--control-xl) + var(--stack-lg))";
const nf = (n: number) => n.toLocaleString("fr-FR");

export function AjouterRepas({ jour, repas, libelle, dejaKcal, dejaLignes, recettes, mesRepas, alimentsFavoris, recents, precedent }: Props) {
  const router = useRouter();
  const { ouvrir } = useAjout();
  const aDesFavoris = alimentsFavoris.length > 0 || recettes.some((r) => r.favori) || mesRepas.some((r) => r.favori);
  const [source, setSource] = useState<Source>(aDesFavoris ? "favoris" : "aliments");
  const [q, setQ] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [gere, setGere] = useState<RepasEnregistre | null>(null);
  const [nom, setNom] = useState("");
  const [occupe, start] = useTransition();

  /** Note et reste sur la page : le message confirme, le total du repas se met à jour, on enchaîne. */
  const noter = (f: () => Promise<{ ok: boolean; erreur?: string }>, fait: string) =>
    start(async () => {
      const r = await f();
      setMessage(r.ok ? fait : (r.erreur ?? "Action impossible."));
      if (r.ok) router.refresh();
    });

  // Aliments : la base tout de suite, puis les produits de marque si la saisie n'a pas changé.
  const [trouves, setTrouves] = useState<AlimentSortie[] | null>(null);
  const [etat, setEtat] = useState<"repos" | "base" | "marques" | "hors_ligne">("repos");
  const derniere = useRef("");
  useEffect(() => {
    const requete = q.trim();
    derniere.current = requete;
    if (source !== "aliments" || requete.length < 2) return;
    const attente = setTimeout(async () => {
      setEtat("base");
      const base = await chercherAlimentAction(requete, false);
      if (derniere.current !== requete) return;
      if (base.ok) setTrouves(base.valeur.aliments);
      setEtat("marques");
      const tout = await chercherAlimentAction(requete, true);
      if (derniere.current !== requete) return;
      if (tout.ok) setTrouves(tout.valeur.aliments);
      setEtat(tout.ok && tout.valeur.open_food_facts === "indisponible" ? "hors_ligne" : "repos");
    }, 250);
    return () => clearTimeout(attente);
  }, [q, source]);
  const cherche = q.trim().length >= 2;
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
  const garde = (texte: string) => !t || texte.toLowerCase().includes(t);
  const repasVisibles = mesRepas.filter((r) => garde(r.nom) || r.elements.some((e) => garde(e.libelle)));
  const favorisVisibles = alimentsFavoris.filter((a) => garde(a.nom) || garde(a.marque ?? ""));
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
            onClick={() => noter(() => ajouterAuJournalAction({ jour, repas, recette_id: r.id, portions: 1 }), `${r.nom} ajouté à ${libelle.toLowerCase()}`)}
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
        onClick={() => noter(() => noterRepasAction(r.id, jour, repas), `${r.nom} noté à ${libelle.toLowerCase()}`)}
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
              <span className="block truncate type-title-sm">{titreAliment(a).titre}</span>
              <span className="block truncate type-body-sm text-fg-secondary">
                {[titreAliment(a).precision, `${nf(a.kcal)} kcal / 100 ${a.unite}`].filter(Boolean).join(" · ")}
              </span>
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
          onClick={() => noter(() => repeterRepasAction(jour, repas), `${libelle} refait comme la dernière fois`)}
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

      <div className="flex flex-col gap-[var(--stack-sm)]">
        <ChampRecherche
          valeur={q}
          onChange={setQ}
          placeholder={PLACEHOLDERS[source]}
          label="Chercher dans mes favoris, les aliments, mes recettes et mes repas"
          apres={
            <button
              type="button"
              onClick={() => ouvrir({ repas, jour, mode: "scan" })}
              aria-label="Scanner un code-barres"
              className="kv-iconbtn shrink-0 border border-line-default"
            >
              <Icon name="barcode_scanner" size={22} />
            </button>
          }
        />
        <Segments items={SOURCES} actif={source} label="D’où vient ce repas" onChoisir={setSource} />
      </div>

      {source === "favoris" && (
        <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Mes favoris">
          {!aDesFavoris && (
            <Vide>Aucun favori pour l’instant. Touche l’étoile d’un aliment, d’une recette ou d’un repas : il arrive ici, à un geste du journal.</Vide>
          )}
          {repasVisibles.some((r) => r.favori) && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Repas</h3>
              {repasVisibles.filter((r) => r.favori).map(carteRepas)}
            </div>
          )}
          {visibles.some((r) => r.favori) && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Recettes</h3>
              {visibles.filter((r) => r.favori).map(carteRecette)}
            </div>
          )}
          {favorisVisibles.length > 0 && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Aliments</h3>
              {listeAliments(favorisVisibles)}
            </div>
          )}
          {aDesFavoris && t && !favorisVisibles.length && !visibles.some((r) => r.favori) && !repasVisibles.some((r) => r.favori) && (
            <Vide>Aucun favori pour « {q.trim()} ». Regarde dans Aliments : la recherche te suit d’un onglet à l’autre.</Vide>
          )}
        </section>
      )}

      {source === "aliments" && (
        <section className="flex flex-col gap-[var(--stack-md)]" aria-label="Aliments">
          {cherche && (
            <>
              <p className="flex items-center justify-between px-[var(--inline-xs)] kv-mono" aria-live="polite">
                <span>{trouves ? `${trouves.length} résultat${trouves.length > 1 ? "s" : ""}` : "Recherche…"}</span>
                <span>{etat === "marques" ? "+ produits de marque…" : etat === "hors_ligne" ? "produits de marque indisponibles" : ""}</span>
              </p>
              {trouves && trouves.length > 0 && listeAliments(trouves)}
              {trouves && trouves.length === 0 && etat === "repos" && (
                <Vide>Rien trouvé pour « {q.trim()} ». Essaie un mot plus simple, scanne le produit ou crée l’aliment.</Vide>
              )}
            </>
          )}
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
          {!cherche && recents.length > 0 && (
            <div className="flex flex-col gap-[var(--stack-sm)]">
              <h3 className="px-[var(--inline-xs)] type-title-md">Récents</h3>
              {listeAliments(recents)}
            </div>
          )}
        </section>
      )}

      {source === "recettes" && (
        <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Mes recettes">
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
          {repasVisibles.map(carteRepas)}
          {mesRepas.length > 0 && repasVisibles.length === 0 && <Vide>Aucun repas enregistré pour cette recherche.</Vide>}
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
      <Toast message={message} onFermer={() => setMessage(null)} bas={BAS_TOAST_PIED} />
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
