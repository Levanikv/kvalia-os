-- Nutrition : la base perso de l'utilisateur (ADR 0022) — ses recettes, ses repas enregistrés, ses favoris.
--  · `recettes.favori` : une recette mise en avant dans l'écran d'ajout.
--  · `repas_enregistres` : un repas réutilisable = un nom + des éléments (aliments, recettes, saisies libres) dont les
--    macros sont figées, comme une ligne du journal. Noté d'un geste (outil noter_repas).
--  · `aliments_favoris` : les aliments de la base partagée (`aliments`) que l'utilisateur met en favori.
-- Règles : packages/core/src/nutrition.ts et aliments.ts.

alter table public.recettes add column if not exists favori boolean not null default false;

create table if not exists public.repas_enregistres (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  nom         text not null check (length(trim(nom)) between 1 and 80),
  repas       text check (repas is null or repas in ('petit_dej', 'collation', 'dejeuner', 'encas', 'diner')),
  favori      boolean not null default false,
  elements    jsonb not null default '[]'::jsonb,   -- [{libelle, kcal, prot, gluc, lip, fibres, aliment_id, quantite_g, recette_id, portions}]
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists repas_enregistres_user_idx on public.repas_enregistres (user_id);

create table if not exists public.aliments_favoris (
  user_id     uuid not null references auth.users(id) on delete cascade,
  aliment_id  text not null references public.aliments(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, aliment_id)
);

do $$
declare t text;
begin
  foreach t in array array['repas_enregistres', 'aliments_favoris'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner_select" on public.%I', t);
    execute format('drop policy if exists "owner_insert" on public.%I', t);
    execute format('drop policy if exists "owner_update" on public.%I', t);
    execute format('drop policy if exists "owner_delete" on public.%I', t);
    execute format('create policy "owner_select" on public.%I for select to authenticated using (user_id = (select auth.uid()))', t);
    execute format('create policy "owner_insert" on public.%I for insert to authenticated with check (user_id = (select auth.uid()))', t);
    execute format('create policy "owner_update" on public.%I for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
    execute format('create policy "owner_delete" on public.%I for delete to authenticated using (user_id = (select auth.uid()))', t);
  end loop;
end $$;
