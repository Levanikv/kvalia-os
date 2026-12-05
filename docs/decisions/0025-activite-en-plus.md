# 0025 — Sport : noter une activité faite en plus du programme

**Date** : 5 déc. 2026 · **Statut** : acceptée · Complète [0021](0021-sport-facon-de-s-entrainer.md) et [0022](0022-sport-nutrition-sans-generation.md)

## Contexte

Le programme dit ce qui est prévu, pas tout ce qu'on fait : 15 minutes de sac de frappe après la séance, une course
le dimanche. Ces activités n'avaient pas de place — ni dans la journée Sport, ni dans les calories de Nutrition.

## Décision

- **Un outil, `ajouter_activite`** (`nom`, `duree_min`, `jour`, `type`, `enregistrer`) ; règle `ajouterActivite`
  dans `sport.ts`. Il crée une **séance déjà faite, hors programme, sans exercices**, pour aujourd'hui ou un jour
  passé. La séance du jour n'est pas touchée et il peut y en avoir plusieurs.
- **Calories** = MET × poids × durée, comme les autres séances. Une table d'activités courantes (`ACTIVITES` : sac
  de frappe, shadow boxing, sparring, corde, course, vélo, marche, natation, HIIT, abdos, mobilité) porte le MET et
  le type ; un nom libre prend le MET de son type.
- **« Garder dans Mes séances »** : crée (ou réutilise) une séance perso du même nom, sans exercices, qu'on peut
  planifier ou relancer au chrono.
- **Retrait** : `annuler_seance` accepte une activité notée après coup (faite, jamais chronométrée, sans exercices).
- **Écran** : sous la séance du jour, « J'ai fait autre chose aujourd'hui » → feuille (activité, durée, garder). Ses
  activités récentes passent en tête avec leur dernière durée (`activitesRecentes`).
- **Nutrition** : `SportDuJour` liste sous le bilan les séances et activités faites et leurs calories.

## Conséquences

- Une activité compte dans les calories brûlées du jour, donc dans la cible de Nutrition si l'ajustement est actif.
- Elle n'entre pas dans le défi de la semaine tel qu'il compte les séances de salle (une boxe ou un cardio n'y
  comptait déjà pas).
- Pas de migration : tout tient dans `seances` et `modeles_seance`.
