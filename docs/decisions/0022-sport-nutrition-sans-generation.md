# 0022 — Sport & Nutrition : plus rien n'est généré, on crée ses séances, son programme et sa base de repas

**Date** : 2 déc. 2026 · **Statut** : acceptée · **Remplace [0007](0007-generateur-deterministe.md), [0011](0011-programme-fonde-sur-les-preuves.md), [0012](0012-methodes-de-reference.md)** · révise [0013](0013-base-aliments-ciqual-open-food-facts.md), [0016](0016-exercices-classiques.md), [0021](0021-sport-facon-de-s-entrainer.md)

## Contexte

Sport générait des programmes (split, exercices, blocs de 4 semaines, décharges, méthodes de référence) et composait
des séances « à la carte » ; Nutrition importait des recettes de départ et suggérait quoi manger. C'est beaucoup de
règles à entretenir pour un usage qui, aujourd'hui, est d'abord celui de Levani : il sait ce qu'il veut faire et
manger, et veut le saisir lui-même — par l'agent (MCP) ou dans l'app.

Demande de Levani : revenir au MCP de base, tout simplifier. Supprimer la génération de programmes ; garder la
création de programmes et les pages exercices. Supprimer la génération de repas et les conseils ; garder l'ajout à
une base perso (repas, recettes, aliments) avec favoris. L'onboarding et les défis restent. La génération reviendra
peut-être dans une version ultérieure, après essai.

## Décision

**Sport**

- **Plus de générateur.** Supprimés du noyau : `genererProgramme`, `composerSeance`, les créneaux et modèles de split,
  les prescriptions par bloc, les phases, les décharges, `methodes.ts`, la séance à la carte. Outils retirés :
  `generer_programme`, `lister_methodes`, `seance_a_la_carte`.
- **Un programme = une semaine type faite de ses propres séances**, répétée N semaines. `creer_programme`
  (`nom`, `semaines`, `seances` : quelle séance perso quel jour, `debut`) pose les séances ; `modifier_programme`
  change le nom, la durée ou la semaine type ; `arreter_programme` l'arrête ; `programme_actif` le décrit. Un jour
  porte au plus une séance de salle et une de boxe. Toutes les semaines sont identiques : pas de bloc, pas de focus,
  pas de décharge (`seances.bloc` et `focus` restent en base pour l'historique, plus rien ne les écrit).
- **Mes séances** restent la brique de base (`creer_seance_perso`…). Elles acceptent le type `boxe`, et une séance de
  boxe, de cardio ou de HIIT peut ne pas avoir d'exercices (consigne dans les notes, durée au chrono).
- **`chercher_exercice`** : l'agent trouve les exercices de la bibliothèque (nom, partie du corps, matériel) pour
  composer une séance à la demande de l'utilisateur. Les classiques (ADR 0016) sortent d'abord ; ils ne servent plus
  qu'à ce classement et à celui des équivalents.
- **Façon de s'entraîner** (ADR 0021) : deux modes, `programme` et `mes_seances`. L'ancien `a_la_carte` se lit
  `mes_seances`. « S'entraîner aujourd'hui » lance une de ses séances.
- Restent tels quels : séance en direct, charges et records, équivalents et remplacement d'exercice, déplacer une
  séance, recaler les séances manquées, favoris de séance, défis, onboarding (ses réponses règlent le profil ; à la
  fin on crée sa première séance, rien n'est généré).

**Nutrition**

- **Plus de suggestions ni de conseils.** Supprimés : `suggerer_repas`, le budget et les calories conseillées par
  repas, les recettes de départ (`recettes-base.ts`) et leur import. Les recettes de départ déjà importées restent
  en base mais ne sont plus listées (`ref` non nul).
- **Une base perso, trois objets, des favoris** :
  - aliments : la base partagée (CIQUAL, Open Food Facts) + `creer_aliment` (source `perso`) ;
  - recettes : `creer_recette` / `modifier_recette` / `supprimer_recette` — macros par portion calculées depuis les
    ingrédients (aliments + grammes) ou saisies à la main ;
  - repas enregistrés (table `repas_enregistres`) : un nom + des éléments aux macros figées, créés à partir
    d'éléments ou d'un repas du journal (`creer_repas`), notés d'un geste (`noter_repas`) ;
  - favoris : `marquer_favori` (aliment, recette, repas), `lister_favoris` ; les favoris sortent en premier.
- Restent : journal, bilan du jour, recherche et scan, photo d'un repas (ADR 0015 — une façon de saisir, pas un
  conseil), « refaire un repas ».

## Conséquences

- Le noyau Sport perd environ la moitié de son code ; l'agent ne « propose » plus de programme : il exécute ce que
  l'utilisateur lui dicte. Les descriptions d'outils le disent (« ne rien inventer »).
- Un programme généré avant cette décision (« hérité » : pas de `rythme.seances`) continue de fonctionner (séances,
  report, charges). Il se renomme sans rien toucher ; `planifier_seance_perso` « chaque semaine » y est refusé ;
  supprimer une séance perso n'enlève que ses propres séances. Lui donner une semaine type (`modifier_programme`
  avec `seances`) le reprend à la main : ses séances générées à venir sont alors remplacées — l'app le dit avant.
- La semaine type et la durée d'un programme vivent dans `programmes.rythme` (`seances`, `semaines`) ; les réglages
  (`seances_perso`, jours de salle) en sont le reflet et ne se règlent pas par `regler_sport`. `modifier_programme`
  ne repose les séances que si la semaine type ou la durée changent : renommer ne perd ni reports ni remplacements.
- Une séance posée une seule fois un jour sans séance du programme reste hors programme (annulable, purgée le
  lendemain si elle n'est pas faite) ; à la place d'une séance du programme, elle en fait partie.
- Migration `20261202120000_nutrition_base_perso.sql` : `recettes.favori`, `repas_enregistres`, `aliments_favoris`
  (RLS owner).
- Les ADR 0007, 0011 et 0012 ne s'appliquent plus ; 0016 ne vaut plus que pour le classement des exercices ;
  0021 garde l'idée (l'app s'adapte) avec deux modes ; 0013 garde la base d'aliments, pas les suggestions.
- Si la génération revient, ce sera par un nouvel ADR, au-dessus de ces briques (une séance générée = une séance
  perso proposée, un programme généré = un `creer_programme` proposé).
