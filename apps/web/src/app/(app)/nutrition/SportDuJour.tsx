import Link from "next/link";
import { Icon } from "@/components/Icon";

/**
 * Ce que le sport a brûlé aujourd'hui, vu depuis Nutrition : une ligne par séance ou activité faite (nom, calories),
 * et le total qui s'ajoute à la cible du jour. Rien à afficher tant qu'aucune séance n'est faite. Touche la ligne
 * pour retrouver la journée côté Sport.
 */
type Seance = { id: string; titre: string | null; type: string; etat: string; kcal: number };
const nf = (n: number) => n.toLocaleString("fr-FR");

export function SportDuJour({ seances, jour, aujourdhui }: { seances: Seance[]; jour: string; aujourdhui: string }) {
  const faites = seances.filter((s) => s.etat === "faite" && s.kcal > 0);
  if (!faites.length) return null;
  const total = faites.reduce((a, s) => a + s.kcal, 0);
  return (
    <Link
      href={jour === aujourdhui ? "/sport" : `/sport?jour=${jour}`}
      data-module="sport"
      className="tap flex items-center gap-[var(--inline-md)] rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default px-[var(--inset-md)] py-[var(--inset-sm)]"
      aria-label={`Sport : ${nf(total)} kcal brûlées, ${faites.length} séance${faites.length > 1 ? "s" : ""}`}
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-container-brand-subtle text-fg-brand">
        <Icon name="local_fire_department" size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block type-title-sm">Sport du jour</span>
        <span className="block truncate type-body-sm text-fg-secondary">{faites.map((s) => `${s.titre ?? "Séance"} ${nf(s.kcal)}`).join(" · ")}</span>
      </span>
      <span className="shrink-0 text-right">
        <span className="type-label-lg tabular-nums">+ {nf(total)}</span> <span className="kv-mono">kcal</span>
      </span>
    </Link>
  );
}
