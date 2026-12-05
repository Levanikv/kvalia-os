# 0023 — Pilulier : les compléments et leur posologie, cochés chaque jour ; des repères de dose, pas des conseils

**Date** : 3 déc. 2026 · **Statut** : acceptée (présentation compacte et placement sous les repas depuis le 5 déc. 2026) · précise [0022](0022-sport-nutrition-sans-generation.md)

## Contexte

Levani prend des compléments (vitamine D3, K2, créatine…) et veut savoir, chaque jour, ce qu'il doit prendre : la
dose et le moment, visibles sur la Home et dans Sport, à cocher d'un geste. La saisie se fait dans Nutrition. Ce
doit être une option, comme les défis, et les deux doivent être rangés proprement plutôt qu'empilés. Il demande
aussi qu'en tapant « créatine » la dose et le moment arrivent tout seuls.

## Décision

- **Un complément = une posologie** : nom, dose par prise et unité (g, mg, µg, UI, ml, gélule, comprimé, goutte,
  dose), moment (matin, midi, avant séance, après séance, soir, coucher, quand on veut), jours de la semaine (tous
  les jours, certains jours, une fois par semaine), consigne libre. Tables `complements` et `complements_prises`
  (une ligne = une prise cochée ce jour-là). Règles dans `packages/core/src/complements.ts`.
- **Outils** : `lister_complements`, `creer_complement`, `modifier_complement` (dont la pause), `noter_complement`
  (un complément, tout un moment, ou tout le jour), `supprimer_complement`. `brief` / `vue_jour` portent
  `complements` : l'agent sait quoi rappeler.
- **Repères, pas conseils** (`REPERES_COMPLEMENTS`) : pour une quinzaine de compléments courants, la dose et le
  moment qu'on lit sur les étiquettes pré-remplissent la saisie, avec une phrase (fourchette usuelle, comment le
  prendre). C'est une aide à la saisie d'une chose que l'utilisateur a décidé de prendre : tout reste modifiable,
  l'app le dit (« repère d'étiquette, pas un avis médical »), et rien n'est proposé à prendre. Un complément inconnu
  n'a pas de dose inventée. C'est la limite avec l'ADR 0022 : l'app ne suggère toujours rien, elle évite de retaper
  ce qui est écrit sur le pot.
- **Une option** : sans complément, rien ne s'affiche hors de l'onglet. Pas de réglage à activer.
- **Rangement** :
  - Nutrition a un onglet **Pilulier** (`/nutrition/complements`) : le pilulier du jour, puis « Ma posologie »
    (rangée du matin au coucher), ajout et modification en feuille.
  - Un seul bloc `Pilulier` (gélules à toucher, groupées par moment, « Tout prendre ») sert partout : Home, accueil
    Sport, accueil Nutrition, onglet Pilulier.
  - **La routine du jour** = pilulier + défis, l'un sous l'autre, avec le même en-tête (titre, compte, « Gérer »),
    en tête de la Home et sur l'accueil Sport. Ce qui n'est pas en place se propose en une puce (« + Pilulier »,
    « + Défi ») sur l'accueil Sport, pas en carte vide.

## Conséquences

- Les moments « avant / après la séance » ne dépendent pas d'une séance prévue : le complément apparaît ses jours de
  prise, à l'utilisateur de régler ses jours.
- Une prise se coche aujourd'hui ou un jour passé, jamais à l'avance. La série compte les jours de prise tenus.
- Pas de rappel push : la PWA n'en envoie pas encore ; le récap est sur la Home et l'agent le lit dans `brief`.
- Ajouter un repère = une entrée dans `REPERES_COMPLEMENTS` (dose, unité, moment, phrase) ; le test refuse les alias
  en double.
