"use client";
import { useState } from "react";
import type { AlimentSortie } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { Segments } from "@/components/Segments";

/**
 * Quantité d'un aliment, au choix : **par portion** (« 2 œufs », « 1 tranche », « 1 verre » — les portions viennent du
 * noyau, `portionsAliment`) ou **au poids** (grammes, ou millilitres pour un liquide, avec des raccourcis en cl).
 * Les deux vues règlent la même quantité : on passe de l'une à l'autre sans rien perdre. Calories et macros suivent.
 */
const nf = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
type Vue = "portion" | "poids";

/** « Banane, pulpe, crue » → titre « Banane », précision « pulpe, crue » : le nom d'usage d'abord. */
export function titreAliment(a: Pick<AlimentSortie, "nom" | "marque">): { titre: string; precision: string | null } {
  const i = a.nom.indexOf(",");
  const titre = (i > 0 ? a.nom.slice(0, i) : a.nom).replace(/^Oeuf/, "Œuf");
  const reste = i > 0 ? a.nom.slice(i + 1).trim() : null;
  return { titre, precision: [reste, a.marque].filter(Boolean).join(" · ") || null };
}

/** Quantité de départ : la première portion si l'aliment en a, sinon 100 g ou 200 ml. */
export const quantiteInitiale = (a: AlimentSortie) => a.portions[0]?.quantite ?? (a.unite === "ml" ? 200 : 100);

export function Quantite({ aliment: a, quantite, setQuantite }: { aliment: AlimentSortie; quantite: number; setQuantite: (q: number) => void }) {
  const [vue, setVue] = useState<Vue>(a.portions.length ? "portion" : "poids");
  const [portion, setPortion] = useState(a.portions[0] ?? null);
  const f = quantite / 100;
  const { titre, precision } = titreAliment(a);
  const nombre = portion ? quantite / portion.quantite : 0;
  const raccourcis = a.unite === "ml" ? [100, 200, 250, 330, 500] : [50, 100, 150, 200, 250];
  const pas = a.unite === "ml" ? 50 : 10;
  const borner = (q: number) => Math.max(0, Math.min(5000, Math.round(q * 10) / 10));

  return (
    <div className="flex flex-col gap-[var(--stack-lg)]">
      <div>
        <p className="type-title-lg">{titre}</p>
        <p className="type-body-sm text-fg-secondary">{[precision, `${nf(a.kcal)} kcal pour 100 ${a.unite}`].filter(Boolean).join(" · ")}</p>
      </div>

      {a.portions.length > 0 && (
        <Segments
          items={[
            { cle: "portion", label: "Par portion" },
            { cle: "poids", label: a.unite === "ml" ? "En millilitres" : "En grammes" },
          ]}
          actif={vue}
          label="Façon de donner la quantité"
          onChoisir={setVue}
        />
      )}

      <div className="flex items-center justify-between rounded-[var(--radius-input)] bg-surface-container-sunken p-[var(--inset-xs)]">
        <button
          type="button"
          onClick={() =>
            setQuantite(
              borner(vue === "portion" && portion ? Math.max(portion.quantite / 2, quantite - portion.quantite / 2) : Math.max(pas / 2, quantite - pas)),
            )
          }
          className="kv-iconbtn bg-surface-container-default"
          aria-label={vue === "portion" ? "Une demi-portion de moins" : `Moins ${pas} ${a.unite}`}
        >
          <Icon name="remove" size={20} />
        </button>
        {vue === "portion" && portion ? (
          <span className="flex flex-col items-center">
            <span className="type-display-md tabular-nums">{nf(nombre)}</span>
            <span className="type-body-sm text-fg-secondary">
              × {portion.nom.replace(/^1 /, "")} · {nf(quantite)} {a.unite}
            </span>
          </span>
        ) : (
          <span className="flex items-baseline gap-[var(--inline-xs)]">
            <input
              type="number"
              inputMode="decimal"
              min={1}
              value={quantite || ""}
              onChange={(e) => setQuantite(borner(Number(e.target.value) || 0))}
              onFocus={(e) => e.target.select()}
              style={{ width: `${Math.max(2, String(quantite).length) + 0.5}ch` }}
              className="bg-transparent text-right type-display-md tabular-nums outline-none"
              aria-label={a.unite === "ml" ? "Quantité en millilitres" : "Quantité en grammes"}
            />
            <span className="type-title-md text-fg-secondary">{a.unite}</span>
          </span>
        )}
        <button
          type="button"
          onClick={() => setQuantite(borner(vue === "portion" && portion ? quantite + portion.quantite / 2 : quantite + pas))}
          className="kv-iconbtn bg-surface-container-default"
          aria-label={vue === "portion" ? "Une demi-portion de plus" : `Plus ${pas} ${a.unite}`}
        >
          <Icon name="add" size={20} />
        </button>
      </div>

      <div className="flex flex-wrap gap-[var(--inline-sm)]" role="group" aria-label="Raccourcis">
        {vue === "portion"
          ? a.portions.flatMap((p) =>
              (p === portion ? [1, 2, 3] : [1]).map((n) => (
                <button
                  key={`${p.nom}-${n}`}
                  type="button"
                  aria-pressed={portion === p && Math.abs(quantite - p.quantite * n) < 0.01}
                  onClick={() => {
                    setPortion(p);
                    setQuantite(borner(p.quantite * n));
                  }}
                  className={`kv-chip tabular-nums ${portion === p && Math.abs(quantite - p.quantite * n) < 0.01 ? "is-on" : ""}`}
                >
                  {n === 1 ? p.nom : `${n} × ${p.nom.replace(/^1 /, "")}`}
                </button>
              )),
            )
          : raccourcis.map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={quantite === g}
                onClick={() => setQuantite(g)}
                className={`kv-chip tabular-nums ${quantite === g ? "is-on" : ""}`}
              >
                {a.unite === "ml" && g >= 250 ? `${nf(g / 10)} cl` : `${nf(g)} ${a.unite}`}
              </button>
            ))}
      </div>

      <dl className="grid grid-cols-4 gap-[var(--inline-sm)]">
        {[
          ["Calories", Math.round(a.kcal * f), "kcal"],
          ["Protéines", Math.round(a.prot * f * 10) / 10, "g"],
          ["Glucides", Math.round(a.gluc * f * 10) / 10, "g"],
          ["Lipides", Math.round(a.lip * f * 10) / 10, "g"],
        ].map(([k, v, u]) => (
          <div key={String(k)} className="kv-stat">
            <dt className="kv-overline">{k}</dt>
            <dd className="kv-stat-row">
              <span className="type-title-md tabular-nums">{nf(Number(v))}</span>
              <span className="kv-mono">{u}</span>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
