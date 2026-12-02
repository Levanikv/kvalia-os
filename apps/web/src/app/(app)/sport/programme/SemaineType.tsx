import Link from "next/link";
import { Icon } from "@/components/Icon";

const LETTRES = ["D", "L", "M", "M", "J", "V", "S"];
export const ORDRE_SEMAINE = [1, 2, 3, 4, 5, 6, 0];

export type JourType = { jour: number; titre: string | null; detail: string; href?: string | null };

/** Carte « Semaine type » : un jour par ligne (L…D), séance ou repos, lien vers la séance si elle existe. */
export function SemaineType({ jours, note }: { jours: JourType[]; note?: string }) {
  return (
    <section className="flex flex-col gap-[var(--stack-sm)]">
      <div className="flex items-baseline justify-between px-[var(--inline-xs)]">
        <h2 className="type-title-lg">Semaine type</h2>
        {note && <span className="kv-mono">{note}</span>}
      </div>
      <ul className="cascade overflow-hidden rounded-[var(--radius-card)] border border-line-subtle bg-surface-container-default">
        {jours.map((j) => {
          const contenu = (
            <>
              <span
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full type-label-lg ${j.titre ? "bg-surface-container-inverse text-fg-inverse" : "bg-action-tertiary text-fg-secondary"}`}
              >
                {LETTRES[j.jour]}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate type-title-sm">{j.titre ?? "Repos"}</span>
                <span className="block kv-mono">{j.titre ? j.detail : "Récupération"}</span>
              </span>
            </>
          );
          return (
            <li key={j.jour} className="border-b border-line-subtle last:border-b-0">
              {j.href ? (
                <Link href={j.href} className="tap flex items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)]">
                  {contenu}
                  <Icon name="chevron_right" size={20} className="text-icon-tertiary" />
                </Link>
              ) : (
                <div className="flex items-center gap-[var(--inline-lg)] px-[var(--inset-md)] py-[var(--inset-sm)]">{contenu}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
