-- Circuits (ADR 0026) : une séance perso, et chaque séance qui en est tirée, peut porter un circuit à jouer au
-- minuteur — étapes au temps ou aux répétitions, tours, repos entre les étapes et entre les tours.
-- Forme : packages/core/src/circuit.ts (schéma `Circuit`). Nul = séance classique (séries à cocher) ou au chrono.
alter table public.modeles_seance add column if not exists circuit jsonb;
alter table public.seances add column if not exists circuit jsonb;

comment on column public.modeles_seance.circuit is 'Circuit de la séance perso (schéma Circuit du noyau), nul pour une séance classique.';
comment on column public.seances.circuit is 'Copie du circuit de la séance perso au moment où la séance est posée.';
