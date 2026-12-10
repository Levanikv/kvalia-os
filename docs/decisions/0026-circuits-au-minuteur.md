# 0026 — Sport : séances en circuit, jouées au minuteur (HIIT, Tabata)

**Date** : 10 déc. 2026 · **Statut** : acceptée · Complète [0022](0022-sport-nutrition-sans-generation.md)

## Contexte

Une séance perso était soit une liste d'exercices en séries (à cocher), soit une séance « au chrono » sans contenu
(boxe, cardio, HIIT). Il manquait ce qui fait un HIIT ou un Tabata : un enchaînement d'étapes rythmé par un minuteur.
Demande de Levani : créer un circuit — par exemple corde à sauter 30 s puis 30 pompes —, jouer sur les secondes et
les répétitions, régler le repos entre les exercices et entre les tours, et le dérouler dans un écran minimaliste et
immersif (minuteur de l'étape, du tour, de la séance), comme les meilleures apps d'intervalles.

## Décision

- **Un format de séance perso, « Circuit »**, à côté de « Séries » (segmented control de l'éditeur). Un circuit =
  des **étapes** dans l'ordre (nom libre, `mode` « duree » en secondes ou « reps », `valeur`), un nombre de
  **tours**, un **repos entre les étapes**, un **repos entre les tours**, une préparation avant le départ.
  « Régler en Tabata » pose 8 tours de 20 s avec 10 s de repos.
- **Règles dans le noyau** (`circuit.ts`, pures, testées) : `Circuit` (schéma), `deroulerCircuit` (le circuit mis à
  plat, phase après phase : préparation, effort, repos, repos entre tours), `dureeCircuit` (une étape aux
  répétitions est estimée à 2,5 s par répétition), `resumeCircuit`, `tabata`.
- **Stockage** : colonne `circuit jsonb` sur `modeles_seance` et, en copie, sur `seances` (migration
  `20261210100000_circuits.sql`). Un circuit n'a pas d'exercices à cocher. Pas de nouvel outil : `creer_seance_perso`
  et `modifier_seance_perso` acceptent `circuit` ; planifier, mettre au programme, garder en favori le recopient.
- **Minuteur** (`CircuitLive`, plein écran) : une seule chose à l'écran — l'étape et son compte à rebours, ou ses
  répétitions avec « Fait » pour passer à la suivante. En haut le tour (et son chrono) et le chrono de la séance ;
  une pastille par étape du tour ; dessous, la suite. Fond de la couleur d'action pendant l'effort, sombre pendant
  le repos. Trois bips puis un long à chaque changement, vibration, écran maintenu allumé. Pause, étape
  précédente, étape suivante.
- **Temps compté sur l'horloge**, pas sur des intervalles : après une mise en veille, le minuteur retombe à la bonne
  phase. La durée réelle et les calories viennent du chrono de séance existant (`demarrer_seance`,
  `chrono_seance`, `terminer_seance` : MET du type × poids × durée).

## Conséquences

- Les étapes sont des noms libres (avec des suggestions) : pas de lien obligatoire vers la bibliothèque, donc pas
  de démonstration animée dans le minuteur. Le champ `exercice_id` existe dans le schéma pour l'ajouter plus tard.
- Quitter le minuteur en cours de route ne mémorise pas la phase : on reprend le circuit du début (la séance, elle,
  reste en cours).
- Les répétitions faites ne sont pas enregistrées étape par étape : un circuit compte par sa durée.
- Sur iPhone, le son passe par l'audio web : il faut que le téléphone ne soit pas en mode silencieux.

## Complément — l'éditeur en pile

L'éditeur montre le circuit comme le minuteur le joue : une pile de blocs de haut en bas (préparation, le tour avec
chaque étape et le repos qui la suit, repos entre les tours), chacun réglable d'un tap dans une feuille. Le repos entre
les étapes reste un seul réglage (`repos_exercice_s`) tant qu'on ne coupe pas « Même repos partout » ; sinon chaque
étape porte le sien (`etapes[].repos_s`, 0 = on enchaîne). Une étape en cours d'ajout reste un brouillon de l'écran :
elle n'entre dans le circuit que nommée.
