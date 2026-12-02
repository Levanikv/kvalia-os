"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CHOIX_MODE, CHOIX_MORPHO, LIBELLES, type ModeSport, type Morpho, type ParametresSport } from "@kvalia/core";
import { Icon } from "@/components/Icon";
import { enregistrerParametres } from "../../sport/actions";

type Props = {
  initial: ParametresSport;
  poids: { valeur: number; source: string };
  programme: { nom: string; debut: string; fin: string | null } | null;
  materiels: Array<[string, number]>;
};

const OBJECTIFS: ParametresSport["objectif"][] = ["hypertrophie", "force", "perte_de_gras", "endurance"];
const NIVEAUX: ParametresSport["niveau"][] = ["beginner", "intermediate", "advanced"];

export function FormulaireSport({ initial, poids, programme, materiels }: Props) {
  const router = useRouter();
  const [p, setP] = useState<ParametresSport>(initial);
  const [, start] = useTransition();
  const [etat, setEtat] = useState<"idle" | "sauvegarde" | "ok">("idle");
  const [message, setMessage] = useState<string | null>(null);

  function maj<K extends keyof ParametresSport>(k: K, v: ParametresSport[K]) {
    setP((x) => ({ ...x, [k]: v }));
    setEtat("idle");
  }

  function sauvegarder() {
    setEtat("sauvegarde");
    start(async () => {
      await enregistrerParametres(p);
      setEtat("ok");
      setMessage("Paramètres enregistrés.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5 pt-2">
      {programme && (
        <div className="rounded-lg bg-surface-brand-subtle px-4 py-3 text-sm">
          <p className="font-medium">Programme actif : {programme.nom}</p>
          <p className="text-fg-secondary">
            {new Date(programme.debut + "T12:00:00").toLocaleDateString("fr-FR")} →{" "}
            {programme.fin ? new Date(programme.fin + "T12:00:00").toLocaleDateString("fr-FR") : "…"}
          </p>
        </div>
      )}

      <Section titre="Façon de s’entraîner" note={CHOIX_MODE.find((m) => m.id === p.mode)?.aide}>
        <Choix
          label="L’app s’adapte : accueil et onglet Programme."
          options={CHOIX_MODE.map((m) => [m.id, m.titre])}
          valeur={p.mode}
          onChange={(v) => maj("mode", v as ModeSport)}
        />
      </Section>

      <Section titre="Séance" note="La durée sert aux séances sans exercices (boxe, cardio) ; objectif et niveau décrivent ton profil.">
        <Compteur label="Durée (min)" valeur={p.duree_min} min={20} max={150} pas={5} onChange={(v) => maj("duree_min", v)} />
        <Choix
          label="Objectif"
          options={OBJECTIFS.map((o) => [o, LIBELLES.objectif[o]])}
          valeur={p.objectif}
          onChange={(v) => maj("objectif", v as ParametresSport["objectif"])}
        />
        <Choix
          label="Niveau"
          options={NIVEAUX.map((n) => [n, LIBELLES.niveau[n]])}
          valeur={p.niveau}
          onChange={(v) => maj("niveau", v as ParametresSport["niveau"])}
        />
      </Section>

      <Section titre="Morphologie" note="Ajuste les cibles de calories et de protéines.">
        <Choix
          label="Morphologie"
          options={CHOIX_MORPHO.map((o) => [o.id, o.titre])}
          valeur={p.profil?.morpho ?? ""}
          onChange={(v) => maj("profil", { ...(p.profil ?? {}), morpho: v as Morpho })}
        />
      </Section>

      <Section titre="Matériel disponible" note="Les exercices proposés en remplacement se limitent à ce matériel.">
        <div className="flex flex-wrap gap-1.5">
          {materiels.map(([m, n]) => {
            const actif = p.materiel.includes(m);
            return (
              <button
                key={m}
                type="button"
                onClick={() => maj("materiel", actif ? p.materiel.filter((x) => x !== m) : [...p.materiel, m])}
                className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${actif ? "bg-action-primary text-fg-on-brand" : "bg-surface-sunken text-fg-secondary"}`}
              >
                {LIBELLES.materiel[m] ?? m} <span className={actif ? "text-fg-on-brand/70" : "text-fg-tertiary"}>{n}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section titre="Calories" note="kcal = MET de l’exercice × poids × durée. Le poids vient de ta dernière pesée, sinon de la valeur ci-dessous.">
        <div className="flex items-center justify-between">
          <span className="text-sm">Poids utilisé</span>
          <span className="text-sm text-fg-secondary">
            {poids.valeur} kg{" "}
            <span className="text-fg-tertiary">({poids.source === "pesee" ? "dernière pesée" : poids.source === "reglages" ? "réglage" : "défaut"})</span>
          </span>
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Poids de secours (kg)</span>
          <input
            type="number"
            inputMode="decimal"
            step="0.1"
            min={30}
            max={250}
            value={p.poids_kg ?? ""}
            placeholder="80"
            onChange={(e) => maj("poids_kg", e.target.value ? Number(e.target.value) : undefined)}
            className="w-24 rounded-md border border-line-default bg-surface-canvas px-3 py-2 text-right text-sm outline-none focus:border-action-primary"
          />
        </label>
      </Section>

      {message && (
        <p
          className={`rounded-md px-4 py-3 text-sm ${message.startsWith("Échec") ? "bg-feedback-danger/10 text-feedback-danger-text" : "bg-feedback-success/10 text-feedback-success-text"}`}
        >
          {message}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={sauvegarder}
          disabled={etat === "sauvegarde"}
          className="tap rounded-full bg-action-primary font-semibold text-fg-on-brand disabled:opacity-60"
        >
          {etat === "sauvegarde" ? "Enregistrement…" : "Enregistrer les paramètres"}
        </button>
      </div>
    </div>
  );
}

function Section({ titre, note, children }: { titre: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line-default bg-surface-default p-4">
      <h2 className="text-sm font-semibold">{titre}</h2>
      {note && <p className="mt-0.5 text-xs text-fg-tertiary">{note}</p>}
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </section>
  );
}

function Compteur({
  label,
  valeur,
  min,
  max,
  pas = 1,
  onChange,
}: {
  label: string;
  valeur: number;
  min: number;
  max: number;
  pas?: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm">{label}</span>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, valeur - pas))}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-sunken"
          aria-label="Moins"
        >
          <Icon name="remove" size={18} />
        </button>
        <span className="w-10 text-center text-base font-semibold tabular-nums">{valeur}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, valeur + pas))}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-sunken"
          aria-label="Plus"
        >
          <Icon name="add" size={18} />
        </button>
      </div>
    </div>
  );
}

function Choix({ label, options, valeur, onChange }: { label: string; options: Array<[string, string]>; valeur: string; onChange: (v: string) => void }) {
  return (
    <div>
      <p className="mb-1.5 text-xs text-fg-secondary">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([v, l]) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            aria-pressed={valeur === v}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${valeur === v ? "bg-action-primary text-fg-on-brand" : "bg-surface-sunken text-fg-secondary"}`}
          >
            {l}
          </button>
        ))}
      </div>
    </div>
  );
}
