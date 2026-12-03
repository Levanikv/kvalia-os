"use server";
import { revalidatePath } from "next/cache";
import {
  AlimentEntree,
  ComplementEntree,
  EntreeJournal,
  executer,
  ModificationComplement,
  ModificationRecette,
  NotationComplement,
  RecetteEntree,
  Repas,
  SortiePhotoRepas,
  type ElementEstime,
} from "@kvalia/core";
import { analyseurClaude } from "@kvalia/vision";
import { session } from "@/lib/session";

/** Toutes les actions passent par `executer` : même règle que l'agent (packages/core). */

/** En production, Next masque le message d'une erreur levée dans une server action : on le renvoie explicitement. */
type Resultat<T> = { ok: true; valeur: T } | { ok: false; erreur: string };
async function tenter<T>(f: () => Promise<T>): Promise<Resultat<T>> {
  try {
    return { ok: true, valeur: await f() };
  } catch (e) {
    return { ok: false, erreur: e instanceof Error ? e.message : "Action impossible." };
  }
}

function revalider() {
  revalidatePath("/nutrition");
  revalidatePath("/sport");
  revalidatePath("/");
}

/** Recherche d'aliments : la base seule (`distant: false`, rapide) ou avec Open Food Facts (produits de marque). */
export async function chercherAlimentAction(requete: string, distant: boolean) {
  const { supabase, user } = await session();
  return tenter(() => executer("chercher_aliment", { requete: requete.trim().slice(0, 80), distant }, { db: supabase, userId: user.id }));
}

export async function ajouterAuJournalAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("ajouter_au_journal", EntreeJournal.parse(brut), { db: supabase, userId: user.id });
    revalider();
    return r;
  });
}

export async function supprimerDuJournalAction(id: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("supprimer_du_journal", { id }, { db: supabase, userId: user.id });
    revalider();
    return r;
  });
}

/** Photo d'un repas (JPEG réduit, en base64) → aliments, quantités, calories. Ne note rien. */
export async function estimerPhotoAction(image_base64: string, precision?: string) {
  const { supabase, user } = await session();
  return tenter(() =>
    executer("estimer_repas_photo", { image_base64, type_image: "image/jpeg", precision }, { db: supabase, userId: user.id, vision: analyseurClaude() }),
  );
}

const ElementsPhoto = SortiePhotoRepas.shape.elements.max(15);

/** Note les éléments d'une estimation (après ajustement) : une ligne du journal par aliment. */
export async function ajouterElementsAction(jour: string, repas: string, elements: ElementEstime[]) {
  const { supabase, user } = await session();
  return tenter(async () => {
    let kcal = 0;
    for (const e of ElementsPhoto.parse(elements)) {
      const entree = {
        jour,
        repas: Repas.parse(repas),
        libelle: `${e.libelle} · ≈ ${Math.round(e.quantite_g)} g`,
        kcal: e.kcal,
        prot: e.prot,
        gluc: e.gluc,
        lip: e.lip,
      };
      kcal += (await executer("ajouter_au_journal", EntreeJournal.parse(entree), { db: supabase, userId: user.id })).kcal;
    }
    revalider();
    return { kcal };
  });
}

/** Refaire un repas comme la dernière fois qu'il a été noté. */
export async function repeterRepasAction(jour: string, repas: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("repeter_repas", { jour, repas: Repas.parse(repas) }, { db: supabase, userId: user.id });
    revalider();
    return r;
  });
}

// ---------- Ma base : aliments perso, recettes, repas enregistrés, favoris ----------

/** Ajoute un aliment perso (valeurs pour 100 g) : il se retrouve ensuite à la recherche. */
export async function creerAlimentAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(() => executer("creer_aliment", AlimentEntree.parse(brut), { db: supabase, userId: user.id }));
}

export async function marquerFavoriAction(genre: "aliment" | "recette" | "repas", id: string, favori: boolean) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("marquer_favori", { genre, id, favori }, { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

export async function creerRecetteAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("creer_recette", RecetteEntree.parse(brut), { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

export async function modifierRecetteAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("modifier_recette", ModificationRecette.parse(brut), { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

export async function supprimerRecetteAction(id: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("supprimer_recette", { id }, { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

/** Enregistre comme repas réutilisable ce qui a été noté au journal ce jour-là, à ce repas. */
export async function enregistrerRepasAction(nom: string, jour: string, repas: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("creer_repas", { nom, depuis: { jour, repas: Repas.parse(repas) } }, { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

export async function renommerRepasAction(id: string, nom: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("modifier_repas", { id, nom }, { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

export async function supprimerRepasAction(id: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("supprimer_repas", { id }, { db: supabase, userId: user.id });
    revalidatePath("/nutrition", "layout");
    return r;
  });
}

/** Note un repas enregistré au journal : tous ses éléments d'un geste. */
export async function noterRepasAction(repas_id: string, jour: string, repas: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("noter_repas", { repas_id, jour, repas: Repas.parse(repas) }, { db: supabase, userId: user.id });
    revalider();
    return r;
  });
}

// ---------- Pilulier : compléments, posologie, prises du jour ----------

function revaliderPilulier() {
  revalidatePath("/nutrition", "layout");
  revalidatePath("/sport");
  revalidatePath("/");
}

/** Coche ou décoche une prise : un complément, tout un moment, ou tout le jour (outil noter_complement). */
export async function noterComplementAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("noter_complement", NotationComplement.parse(brut), { db: supabase, userId: user.id });
    revaliderPilulier();
    return r;
  });
}

export async function creerComplementAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("creer_complement", ComplementEntree.parse(brut), { db: supabase, userId: user.id });
    revaliderPilulier();
    return r;
  });
}

export async function modifierComplementAction(brut: unknown) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("modifier_complement", ModificationComplement.parse(brut), { db: supabase, userId: user.id });
    revaliderPilulier();
    return r;
  });
}

export async function supprimerComplementAction(id: string) {
  const { supabase, user } = await session();
  return tenter(async () => {
    const r = await executer("supprimer_complement", { id }, { db: supabase, userId: user.id });
    revaliderPilulier();
    return r;
  });
}
