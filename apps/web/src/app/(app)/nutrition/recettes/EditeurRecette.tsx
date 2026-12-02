"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { LIBELLES_REPAS, REPAS, type AlimentSortie, type RecetteSortie, type Repas } from "@kvalia/core";
import { BottomSheet } from "@/components/BottomSheet";
import { Icon } from "@/components/Icon";
import { Segments } from "@/components/Segments";
import { chercherAlimentAction, creerRecetteAction, modifierRecetteAction, supprimerRecetteAction } from "../actions";
import { CHAMP, CreerAliment } from "../CreerAliment";

/**
 * Création / modification d'une recette. Deux façons de donner ses valeurs : ses ingrédients (aliments de la base +
 * grammes pour toute la recette — le noyau calcule les macros par portion), ou les macros d'une portion à la main.
 * Règles : `creerRecette`, `modifierRecette`, `supprimerRecette` du noyau.
 */
type Ingredient = { aliment_id: string; nom: string; g: number };
type Mode = "ingredients" | "macros";
const MODES = [
  { cle: "ingredients", label: "Ingrédients" },
  { cle: "macros", label: "Macros à la main" },
] as const;
const nombre = (t: string) => Number(t.replace(",", "."));
const nf = (n: number) => n.toLocaleString("fr-FR");

export function EditeurRecette({ recette }: { recette?: RecetteSortie }) {
  const router = useRouter();
  const anciens = (recette?.ingredients ?? []).flatMap((i) => (i.aliment_id ? [{ aliment_id: i.aliment_id, nom: i.nom, g: i.g }] : []));
  const [nom, setNom] = useState(recette?.nom ?? "");
  const [repas, setRepas] = useState<Repas[]>((recette?.repas ?? []).filter((r): r is Repas => (REPAS as string[]).includes(r)));
  const [portions, setPortions] = useState(recette?.portions ?? 1);
  const [temps, setTemps] = useState(recette?.temps_min ? String(recette.temps_min) : "");
  const [mode, setMode] = useState<Mode>(recette && !anciens.length ? "macros" : "ingredients");
  const [ingredients, setIngredients] = useState<Ingredient[]>(anciens);
  const [macros, setMacros] = useState({
    kcal: recette && !anciens.length ? String(recette.kcal) : "",
    prot: recette && !anciens.length ? String(recette.prot) : "",
    gluc: recette && !anciens.length ? String(recette.gluc) : "",
    lip: recette && !anciens.length ? String(recette.lip) : "",
  });
  const [etapes, setEtapes] = useState((recette?.etapes ?? []).join("\n"));
  const [recherche, setRecherche] = useState(false);
  const [suppression, setSuppression] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, start] = useTransition();

  const valide = nom.trim().length > 0 && (mode === "ingredients" ? ingredients.length > 0 && ingredients.every((i) => i.g > 0) : macros.kcal !== "");
  const enregistrer = () =>
    start(async () => {
      setErreur(null);
      const commun = {
        nom: nom.trim(),
        repas,
        portions,
        temps_min: nombre(temps) > 0 ? Math.round(nombre(temps)) : null,
        etapes: etapes
          .split("\n")
          .map((e) => e.trim())
          .filter(Boolean),
      };
      const valeurs =
        mode === "ingredients"
          ? { ingredients: ingredients.map((i) => ({ aliment_id: i.aliment_id, quantite_g: i.g })) }
          : { ingredients: [], kcal: nombre(macros.kcal), prot: nombre(macros.prot) || 0, gluc: nombre(macros.gluc) || 0, lip: nombre(macros.lip) || 0 };
      const r = recette ? await modifierRecetteAction({ id: recette.id, ...commun, ...valeurs }) : await creerRecetteAction({ ...commun, ...valeurs });
      if (!r.ok) return setErreur("Enregistrement impossible : vérifie le nom, les quantités et les valeurs.");
      router.push(`/nutrition/recettes/${r.valeur.id}`);
      router.refresh();
    });
  const supprimer = () =>
    start(async () => {
      if (!recette) return;
      const r = await supprimerRecetteAction(recette.id);
      if (!r.ok) return setErreur(r.erreur);
      router.push("/nutrition/recettes");
      router.refresh();
    });

  return (
    <div className="flex flex-col gap-[var(--stack-lg)]">
      {erreur && <p className="rounded-[var(--radius-input)] bg-feedback-danger-subtle p-[var(--inset-sm)] type-body-sm text-feedback-danger-text">{erreur}</p>}
      <label className="flex flex-col gap-[var(--stack-xs)]">
        <span className="px-[var(--inline-xs)] type-title-sm">Nom</span>
        <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} placeholder="Ex. Poulet, riz, brocoli" className={CHAMP} />
      </label>

      <section className="flex flex-col gap-[var(--stack-xs)]">
        <span className="px-[var(--inline-xs)] type-title-sm">Pour quel repas ? (facultatif)</span>
        <div className="flex flex-wrap gap-[var(--inline-sm)]">
          {REPAS.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={repas.includes(r)}
              onClick={() => setRepas((x) => (x.includes(r) ? x.filter((y) => y !== r) : [...x, r]))}
              className={`kv-chip ${repas.includes(r) ? "is-on" : ""}`}
            >
              {LIBELLES_REPAS[r]}
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-[var(--inline-md)]">
        <div className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Portions</span>
          <div className="flex h-[var(--control-lg)] items-center justify-between rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-xs)]">
            <button type="button" onClick={() => setPortions(Math.max(1, portions - 1))} className="kv-iconbtn" aria-label="Une portion de moins">
              <Icon name="remove" size={20} />
            </button>
            <span className="type-title-md tabular-nums" aria-live="polite">
              {portions}
            </span>
            <button type="button" onClick={() => setPortions(Math.min(20, portions + 1))} className="kv-iconbtn" aria-label="Une portion de plus">
              <Icon name="add" size={20} />
            </button>
          </div>
        </div>
        <label className="flex flex-col gap-[var(--stack-xs)]">
          <span className="px-[var(--inline-xs)] type-title-sm">Temps (min)</span>
          <input value={temps} onChange={(e) => setTemps(e.target.value)} type="text" inputMode="numeric" placeholder="Facultatif" className={CHAMP} />
        </label>
      </div>

      <Segments items={MODES} actif={mode} label="Valeurs de la recette" onChoisir={setMode} />

      {mode === "ingredients" ? (
        <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Ingrédients">
          <p className="px-[var(--inline-xs)] type-body-sm text-fg-secondary">
            Quantités pour toute la recette ({portions} portion{portions > 1 ? "s" : ""}) : les calories et les macros par portion sont calculées.
          </p>
          {ingredients.length > 0 && (
            <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
              {ingredients.map((i, k) => (
                <li
                  key={i.aliment_id}
                  className="flex items-center gap-[var(--inline-md)] border-b border-line-subtle py-[var(--inset-xs)] pl-[var(--inset-md)] pr-[var(--inset-xs)] last:border-b-0"
                >
                  <span className="min-w-0 flex-1 truncate type-body-md">{i.nom}</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min={1}
                    max={5000}
                    value={i.g || ""}
                    onChange={(e) =>
                      setIngredients((x) => x.map((y, j) => (j === k ? { ...y, g: Math.max(0, Math.min(5000, Number(e.target.value) || 0)) } : y)))
                    }
                    onFocus={(e) => e.target.select()}
                    aria-label={`Grammes de ${i.nom}`}
                    className="h-[var(--control-md)] w-20 rounded-[var(--radius-input)] border border-line-default bg-surface-container-default px-[var(--inset-xs)] text-right type-body-md tabular-nums outline-none focus:border-focus-ring"
                  />
                  <span className="kv-mono">g</span>
                  <button
                    type="button"
                    onClick={() => setIngredients((x) => x.filter((_, j) => j !== k))}
                    aria-label={`Retirer ${i.nom}`}
                    className="kv-iconbtn shrink-0 text-icon-tertiary"
                  >
                    <Icon name="delete" size={20} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <button type="button" onClick={() => setRecherche(true)} className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
            <Icon name="add" size={20} />
            <span className="kv-btn-label">Ajouter un ingrédient</span>
          </button>
        </section>
      ) : (
        <section className="flex flex-col gap-[var(--stack-sm)]" aria-label="Macros par portion">
          <p className="px-[var(--inline-xs)] type-body-sm text-fg-secondary">Valeurs pour une portion.</p>
          <div className="grid grid-cols-2 gap-[var(--inline-md)]">
            {(
              [
                ["kcal", "Calories (kcal)"],
                ["prot", "Protéines (g)"],
                ["gluc", "Glucides (g)"],
                ["lip", "Lipides (g)"],
              ] as const
            ).map(([k, titre]) => (
              <label key={k} className="flex flex-col gap-[var(--stack-xs)]">
                <span className="px-[var(--inline-xs)] type-title-sm">{titre}</span>
                <input
                  value={macros[k]}
                  onChange={(e) => setMacros({ ...macros, [k]: e.target.value })}
                  type="text"
                  inputMode="decimal"
                  placeholder="0"
                  className={CHAMP}
                />
              </label>
            ))}
          </div>
        </section>
      )}

      <label className="flex flex-col gap-[var(--stack-xs)]">
        <span className="px-[var(--inline-xs)] type-title-sm">Préparation (une étape par ligne, facultatif)</span>
        <textarea
          value={etapes}
          onChange={(e) => setEtapes(e.target.value)}
          rows={4}
          className="w-full rounded-[var(--radius-input)] border border-line-default bg-surface-container-default p-[var(--inset-md)] type-body-md outline-none focus:border-focus-ring"
        />
      </label>

      <div className="flex flex-col gap-[var(--stack-sm)]">
        <button type="button" disabled={!valide || occupe} onClick={enregistrer} className="kv-btn kv-btn-primary kv-btn-xl kv-btn-block">
          <span className="kv-btn-label">{occupe ? "…" : recette ? "Enregistrer" : "Créer la recette"}</span>
        </button>
        {recette && (
          <button
            type="button"
            disabled={occupe}
            onClick={() => setSuppression(true)}
            className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block text-feedback-danger-text"
          >
            Supprimer la recette
          </button>
        )}
      </div>

      {recherche && (
        <ChoixIngredient
          dejaPris={ingredients.map((i) => i.aliment_id)}
          onFermer={() => setRecherche(false)}
          onChoisir={(a) => {
            setIngredients((x) => [...x, { aliment_id: a.id, nom: a.marque ? `${a.nom} · ${a.marque}` : a.nom, g: a.portion_g ?? 100 }]);
            setRecherche(false);
          }}
        />
      )}
      <BottomSheet
        ouvert={suppression}
        onFermer={() => setSuppression(false)}
        titre="Supprimer cette recette ?"
        module="nutrition"
        pied={
          <div className="flex gap-[var(--inline-md)]">
            <button type="button" onClick={() => setSuppression(false)} className="kv-btn kv-btn-tertiary kv-btn-lg flex-1">
              Annuler
            </button>
            <button type="button" disabled={occupe} onClick={supprimer} className="kv-btn kv-btn-primary kv-btn-lg flex-[1.6]">
              <span className="kv-btn-label">{occupe ? "…" : "Supprimer"}</span>
            </button>
          </div>
        }
      >
        <p className="pb-[var(--stack-sm)] type-body-md text-fg-secondary">
          Elle disparaît de tes recettes. Ce que tu as déjà noté au journal avec elle ne change pas.
        </p>
      </BottomSheet>
    </div>
  );
}

/** Feuille de recherche d'un ingrédient : la base d'aliments (puis les produits de marque), ou la création d'un aliment. */
function ChoixIngredient({ dejaPris, onFermer, onChoisir }: { dejaPris: string[]; onFermer: () => void; onChoisir: (a: AlimentSortie) => void }) {
  const [q, setQ] = useState("");
  const [resultats, setResultats] = useState<AlimentSortie[]>([]);
  const [cherche, setCherche] = useState(false);
  const [creation, setCreation] = useState(false);
  const dernier = useRef("");
  useEffect(() => {
    const requete = q.trim();
    dernier.current = requete;
    if (requete.length < 2) return;
    const t = setTimeout(async () => {
      setCherche(true);
      const base = await chercherAlimentAction(requete, false);
      if (dernier.current !== requete) return;
      if (base.ok) setResultats(base.valeur.aliments);
      const tout = await chercherAlimentAction(requete, true);
      if (dernier.current !== requete) return;
      if (tout.ok) setResultats(tout.valeur.aliments);
      setCherche(false);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const liste = q.trim().length >= 2 ? resultats.filter((a) => !dejaPris.includes(a.id)) : [];

  return (
    <BottomSheet ouvert onFermer={onFermer} titre="Ajouter un ingrédient" pleine module="nutrition">
      <div className="flex flex-col gap-[var(--stack-md)] pt-[var(--stack-xs)]">
        <label className="kv-field-box">
          <Icon name="search" size={20} className="text-icon-tertiary" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Riz basmati, blanc de poulet…"
            className="kv-field-input"
            autoFocus
            enterKeyHint="search"
            aria-label="Chercher un aliment"
          />
        </label>
        <span className="px-[var(--inline-xs)] kv-mono" aria-live="polite">
          {cherche ? "recherche…" : q.trim().length >= 2 ? `${liste.length} résultat${liste.length > 1 ? "s" : ""}` : "Tape le nom d’un aliment"}
        </span>
        {liste.length > 0 && (
          <ul className="overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
            {liste.map((a) => (
              <li key={a.id} className="border-b border-line-subtle last:border-b-0">
                <button
                  type="button"
                  onClick={() => onChoisir(a)}
                  className="tap flex w-full items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-xs)] text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate type-title-sm">{a.nom}</span>
                    <span className="block truncate kv-mono">
                      {[a.marque, `P ${nf(a.prot)} · G ${nf(a.gluc)} · L ${nf(a.lip)}`].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block type-label-lg tabular-nums">{nf(a.kcal)}</span>
                    <span className="block kv-mono">kcal / 100 g</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={() => setCreation(true)} className="kv-btn kv-btn-tertiary kv-btn-lg kv-btn-block">
          <Icon name="add" size={20} />
          <span className="kv-btn-label">Créer un aliment</span>
        </button>
      </div>
      {creation && <CreerAliment ouvert nomInitial={q.trim()} onFermer={() => setCreation(false)} onCree={onChoisir} />}
    </BottomSheet>
  );
}
