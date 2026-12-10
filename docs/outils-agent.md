# Outils de l'agent (contrat MCP)

> Généré depuis `packages/core/src/tools.ts` par `pnpm doc:outils` — ne pas éditer à la main.
> Chaque outil est exposé tel quel par `apps/agent` (serveur MCP) et appelé par l'app via `executer()` : même entrée, même sortie, même règle.

65 outils. Ceux marqués **à confirmer** modifient beaucoup de données : l'agent demande avant.

## `ajouter_produit`

Ajoute un ou plusieurs articles à la liste de courses active. Crée le produit s'il n'existe pas. Fusionne les doublons (quantité cumulée).

**Entrée**
- `articles` : liste de objet { nom, quantite, unite }
- `origine` : `agent` · `siri` · `alexa` · `telegram` · `manuel` — défaut `"agent"`

**Sortie**
- `liste_id` : string (uuid)
- `lignes` : liste de objet { id, liste_id, produit_id, quantite, unite, coche, manque, origine }

## `liste_actuelle`

Renvoie la liste de courses active, groupée par rayon, avec les manques signalés.

**Entrée**
- (aucune)

**Sortie**
- `liste_id` : string (uuid) | null
- `rayons` : liste de objet { rayon, lignes }

## `ajouter_tache`

Crée une tâche. La date accepte « demain », « vendredi », « 12/11 » ou une date ISO.

**Entrée**
- `titre` : string
- `due` : string (optionnel) — Date relative ou ISO ; vide = sans échéance
- `priorite` : `basse` · `normale` · `haute` — défaut `"normale"`

**Sortie**
- `id` : string (uuid)
- `titre` : string
- `due` : string (date) | null
- `priorite` : `basse` · `normale` · `haute`
- `fait` : booléen

## `agenda_du_jour`

Les événements de l'agenda pour un jour (aujourd'hui par défaut). Stub en phase 0, réel en phase 1.

**Entrée**
- `jour` : string (date) (optionnel)

**Sortie**
- `jour` : string (date)
- `evenements` : liste de objet { id, titre, debut, fin, lieu }

## `brief`

Le condensé du jour : rendez-vous, séance, défis, compléments à prendre (pilulier), repas, tâches, habitudes, courses, dépenses de la semaine, alertes. Même données que la Home.

**Entrée**
- `jour` : string (date) (optionnel)

**Sortie**
- `jour` : string (date)
- `evenements` : liste de objet { id, titre, debut, fin, lieu }
- `taches` : liste de objet { id, titre, due, priorite, fait }
- `habitudes` : liste de objet { id, nom, moment, non_negociable, fait }
- `seance` : objet { id, type, titre, duree_min, etat, kcal, nb_exercices, nb_faits } | null
- `seances` : liste de objet { id, type, titre, duree_min, etat, kcal, nb_exercices, nb_faits } — défaut `[]`
- `defis` : liste de objet { id, nom, mesure, cible, valeur, atteint } — défaut `[]`
- `complements` : liste de objet { id, nom, dose, unite, moment, pris } — défaut `[]`
- `repas` : liste de objet { repas, recette_id, recette, portions, pris }
- `courses` : objet { liste_id, articles, manques } | null
- `depenses_semaine` : nombre
- `objectifs` : liste de objet { id, titre, type, valeur, cible, echeance }
- `alertes` : liste de objet { document_id, titre, expiration }

## `parametres_sport`

Lit les réglages Sport : façon de s'entraîner `mode` (programme = ses séances posées sur la semaine ; mes_seances = on lance une de ses séances quand on peut), semaine type du programme (`seances_perso`), jours, durée, matériel, objectif, niveau, poids de secours, profil. Rien n'est généré par l'app : les séances et le programme sont ceux que l'utilisateur a créés.

**Entrée**
- (aucune)

**Sortie**
- `mode` : `programme` · `mes_seances` — défaut `"programme"`
- `rythme` : objet { salle, boxe } — défaut `{"salle":4,"boxe":1}`
- `jours_salle` : liste de entier — défaut `[1,2,4,5]`
- `jours_boxe` : liste de entier — défaut `[3]`
- `duree_min` : entier — défaut `60`
- `materiel` : liste de string — défaut `["barbell","dumbbell","cable","leverage machine","body weight","ez barbell","smith machine","sled machine","weighted"]`
- `objectif` : `hypertrophie` · `force` · `perte_de_gras` · `endurance` — défaut `"hypertrophie"`
- `niveau` : `beginner` · `intermediate` · `advanced` — défaut `"intermediate"`
- `semaines` : entier — défaut `12`
- `poids_kg` : nombre (optionnel)
- `effort_s_par_serie` : entier — défaut `40`
- `seances_perso` : liste de objet { jour, modele_id } — défaut `[]`
- `profil` : objet { sexe, age, taille_cm, poids_kg, activite, objectifs, poids_cible_kg, seances_semaine, jours, duree_min, lieu, salle, materiel_maison, evenement, echeance_semaines, niveau, douleurs, nutrition, morpho, preference_materiel } (optionnel)
- `onboarding` : objet { etape, termine, passe } (optionnel)

## `regler_sport`

Modifie un ou plusieurs réglages Sport (durée d'une séance, matériel, objectif, niveau, poids de secours, `mode` : « programme » ou « mes_seances »). Accepte aussi `profil` (réponses de l'onboarding : sexe, âge, taille, poids, objectifs, jours, durée, lieu, matériel, niveau, douleurs, choix nutrition, `morpho`…) — il est fusionné au profil existant ; si le choix nutrition est « ia » ou « saisie », la cible kcal et les protéines suivent. `onboarding` mémorise l'étape où reprendre. Ne touche ni aux séances ni au programme : pour ça, creer_seance_perso, creer_programme, modifier_programme.

**Entrée**
- `mode` : `programme` · `mes_seances` — défaut `"programme"` (optionnel)
- `rythme` : objet { salle, boxe } — défaut `{"salle":4,"boxe":1}` (optionnel)
- `jours_salle` : liste de entier — défaut `[1,2,4,5]` (optionnel)
- `jours_boxe` : liste de entier — défaut `[3]` (optionnel)
- `duree_min` : entier — défaut `60` (optionnel)
- `materiel` : liste de string — défaut `["barbell","dumbbell","cable","leverage machine","body weight","ez barbell","smith machine","sled machine","weighted"]` (optionnel)
- `objectif` : `hypertrophie` · `force` · `perte_de_gras` · `endurance` — défaut `"hypertrophie"` (optionnel)
- `niveau` : `beginner` · `intermediate` · `advanced` — défaut `"intermediate"` (optionnel)
- `semaines` : entier — défaut `12` (optionnel)
- `poids_kg` : nombre (optionnel) (optionnel)
- `effort_s_par_serie` : entier — défaut `40` (optionnel)
- `profil` : objet { sexe, age, taille_cm, poids_kg, activite, objectifs, poids_cible_kg, seances_semaine, jours, duree_min, lieu, salle, materiel_maison, evenement, echeance_semaines, niveau, douleurs, nutrition, morpho, preference_materiel } (optionnel) (optionnel)
- `onboarding` : objet { etape, termine, passe } (optionnel) (optionnel)

**Sortie**
- `mode` : `programme` · `mes_seances` — défaut `"programme"`
- `rythme` : objet { salle, boxe } — défaut `{"salle":4,"boxe":1}`
- `jours_salle` : liste de entier — défaut `[1,2,4,5]`
- `jours_boxe` : liste de entier — défaut `[3]`
- `duree_min` : entier — défaut `60`
- `materiel` : liste de string — défaut `["barbell","dumbbell","cable","leverage machine","body weight","ez barbell","smith machine","sled machine","weighted"]`
- `objectif` : `hypertrophie` · `force` · `perte_de_gras` · `endurance` — défaut `"hypertrophie"`
- `niveau` : `beginner` · `intermediate` · `advanced` — défaut `"intermediate"`
- `semaines` : entier — défaut `12`
- `poids_kg` : nombre (optionnel)
- `effort_s_par_serie` : entier — défaut `40`
- `seances_perso` : liste de objet { jour, modele_id } — défaut `[]`
- `profil` : objet { sexe, age, taille_cm, poids_kg, activite, objectifs, poids_cible_kg, seances_semaine, jours, duree_min, lieu, salle, materiel_maison, evenement, echeance_semaines, niveau, douleurs, nutrition, morpho, preference_materiel } (optionnel)
- `onboarding` : objet { etape, termine, passe } (optionnel)

## `chercher_exercice`

Cherche dans la bibliothèque d'exercices (1 300 exercices animés) par nom — en anglais comme en salle (« bench press », « lat pulldown ») ou en français —, partie du corps et matériel. Les classiques sortent d'abord. À appeler pour obtenir les `exercice_id` avant creer_seance_perso ou modifier_seance_perso.

**Entrée**
- `requete` : string (trim) (optionnel) — Mots du nom, en anglais comme en salle ou en français (« bench press », « tirage »)
- `partie` : `chest` · `back` · `shoulders` · `upper arms` · `lower arms` · `upper legs` · `lower legs` · `waist` · `hips` · `cardio` (optionnel) — Partie du corps : pectoraux, dos, épaules, bras, avant-bras, cuisses, mollets, abdos, hanches, cardio
- `equipement` : `barbell` · `dumbbell` · `cable` · `leverage machine` · `body weight` · `ez barbell` · `smith machine` · `weighted` · `band` · `kettlebell` · `stability ball` · `rope` · `sled machine` (optionnel) — Matériel : barbell, dumbbell, cable, leverage machine, body weight…
- `limite` : entier — défaut `15`

**Sortie**
- liste de objet { id, nom, nom_fr, partie_corps, muscles, equipement, compose, classique, gif_url }

## `seance_du_jour`

Les séances prévues pour un jour (aujourd'hui par défaut) avec leurs exercices, prescriptions, kcal prévues et cochées. Un jour peut avoir deux séances (ex. muscu + boxe) : `seances` les liste toutes (salle d'abord) ; `seance` est la principale (la première pas encore faite).

**Entrée**
- `jour` : string (date) (optionnel)

**Sortie**
- `jour` : string (date)
- `seance` : objet { id, jour, type, titre, etat, focus, bloc, semaine, duree_min, kcal, kcal_prevues, notes, exercices } | null
- `seances` : liste de objet { id, jour, type, titre, etat, focus, bloc, semaine, duree_min, kcal, kcal_prevues, notes, exercices }

## `cocher_exercice`

Coche (ou décoche) un exercice d'une séance. Le premier coché démarre la séance ; les kcal de la séance sont recalculées.

**Entrée**
- `exercice_seance_id` : string (uuid)
- `fait` : booléen — défaut `true`

**Sortie**
- `seance_id` : string (uuid)
- `kcal` : nombre

## `deplacer_seance`

Déplace une séance pas encore commencée à un autre jour : empêchement (« je ne peux pas aujourd'hui, reporte à demain ») ou envie de s'entraîner un jour sans séance (déplacer la prochaine séance à aujourd'hui). Pour s'entraîner un jour en plus sans casser l'ordre (Push puis Pull puis Legs…), passer `suite` = « avancer » : toutes les séances suivantes remontent d'un créneau. Jamais deux séances de salle le même jour : si le jour visé est pris, `si_occupe` = « decaler » (défaut) pousse la séance en place et les suivantes d'un créneau — le programme suit, sa fin recule au besoin — ou « echanger » intervertit les deux. Rend la liste des séances déplacées : la résumer à l'utilisateur.

**Entrée**
- `seance_id` : string (uuid)
- `jour` : string (date) — Nouveau jour de la séance (aujourd'hui ou plus tard)
- `si_occupe` : `decaler` · `echanger` — défaut `"decaler"` — Si une autre séance de salle est déjà prévue ce jour-là : « decaler » la pousse au créneau suivant (et les suivantes au besoin), « echanger » intervertit les deux
- `suite` : `garder` · `avancer` — défaut `"garder"` — Quand la séance est avancée à un jour libre : « avancer » fait remonter toutes les suivantes d'un créneau (la séance d'après prend le jour libéré, etc.), « garder » ne touche pas aux autres

**Sortie**
- `seance_id` : string (uuid)
- `jour` : string
- `deplacees` : liste de objet { id, titre, de, vers }
- `fin` : string | null

## `recaler_programme`

Remet le programme d'aplomb après des séances manquées (prévues un jour passé, jamais commencées) : la plus ancienne prend le prochain créneau, les suivantes suivent dans l'ordre, le programme s'allonge d'autant. Rien n'est supprimé du programme. Sans séance manquée, ne fait rien. L'app le fait toute seule à l'ouverture de Sport ; à appeler quand l'utilisateur dit qu'il a raté des séances.

**Entrée**
- (aucune)

**Sortie**
- `recalees` : nombre
- `deplacees` : liste de objet { id, titre, de, vers }
- `fin` : string | null

## `demarrer_seance`

Démarre une séance (« je commence ma séance ») : lance le chrono sans rien cocher. Sans effet si elle tourne déjà ou est faite. Ensuite : valider_serie au fil des séries, terminer_seance à la fin.

**Entrée**
- `seance_id` : string (uuid)

**Sortie**
- `seance_id` : string (uuid)
- `etat` : string
- `debut_le` : string | null

## `chrono_seance`

Met en pause ou relance le chrono d'une séance en cours (le temps de pause n'est pas compté dans la durée ni les kcal).

**Entrée**
- `seance_id` : string (uuid)
- `action` : `pause` · `reprendre`

**Sortie**
- `seance_id` : string (uuid)
- `en_pause` : booléen
- `chrono_s` : nombre

## `valider_serie`

Valide la série suivante d'un exercice de la séance (reps et charge réellement faites ; sinon la prescription). La première série démarre la séance ; la dernière coche l'exercice et recalcule les kcal.

**Entrée**
- `exercice_seance_id` : string (uuid)
- `reps` : entier | null (optionnel)
- `charge_kg` : nombre | null (optionnel)

**Sortie**
- `seance_id` : string (uuid)
- `series_faites` : nombre
- `series` : nombre
- `exercice_fait` : booléen
- `kcal` : nombre | null

## `terminer_seance`

Termine une séance : les exercices restants sont comptés comme faits, sauf ceux passés dans `rates` (exercices_seance ids), qui sont reprogrammés en fin de la prochaine séance prévue du programme. Durée réelle = chrono, pauses déduites ; kcal figées (MET × poids actuel × durée). Ressenti 1–5 optionnel. Demande d'abord s'il y a des exercices ratés quand tout n'est pas coché.

**Entrée**
- `seance_id` : string (uuid)
- `ressenti` : entier (optionnel)
- `notes` : string (optionnel)
- `rates` : liste de string (uuid) — défaut `[]`

**Sortie**
- `seance_id` : string (uuid)
- `kcal` : nombre
- `duree_min` : nombre
- `poids_utilise` : nombre
- `rates` : liste de objet { exercice_seance_id, exercice_id, reprogramme }

## `noter_charge`

Note la charge soulevée (kg) et/ou les reps réalisées sur un exercice d'une séance. Sert aux graphes de progression et au pré-remplissage des séances suivantes.

**Entrée**
- `exercice_seance_id` : string (uuid)
- `charge_kg` : nombre | null (optionnel)
- `reps_faites` : entier | null (optionnel)
- `note` : string | null (optionnel)

**Sortie**
- `id` : string (uuid)
- `exercice_id` : string
- `seance_id` : string (uuid)
- `charge_kg` : nombre | null
- `realise` : objet { reps_faites, note }

## `historique_exercice`

Les charges notées sur un exercice (référentiel), de la plus récente à la plus ancienne.

**Entrée**
- `exercice_id` : string
- `limite` : entier — défaut `12`

**Sortie**
- liste de objet { id, seance_id, jour, titre, charge_kg, series, reps, reps_faites, fait }

## `equivalents_exercice`

Propose des exercices équivalents (même muscle cible, matériel disponible, même nature) pour remplacer un exercice d'une séance — machine prise, douleur, envie de varier. Les classiques (simples à installer) sortent en premier : proposer ceux-là d'abord.

**Entrée**
- `exercice_seance_id` : string (uuid)
- `limite` : entier — défaut `8`

**Sortie**
- liste de objet { id, nom, nom_fr, partie_corps, equipement, compose, raison, score, image_url, video_url, gif_url }

## `remplacer_exercice`

Remplace un exercice d'une séance par un autre (id du référentiel, voir equivalents_exercice). portee = « seance » (cette séance seulement) ou « programme » (toutes les séances à venir du programme qui contiennent cet exercice). Demander la portée à l'utilisateur si elle n'est pas dite.

**Entrée**
- `exercice_seance_id` : string (uuid)
- `nouvel_exercice_id` : string
- `portee` : `seance` · `programme` — défaut `"seance"`

**Sortie**
- `remplaces` : nombre
- `ancien` : string
- `nouveau` : string
- `nom` : string
- `portee` : `seance` · `programme`

## `enregistrer_seance_favorite`

Garde une séance dans « Mes séances » (favori) : ses exercices, séries, reps, repos et charges deviennent une séance perso réutilisable (à relancer avec planifier_seance_perso à une date). Pour n'importe quelle séance qu'on veut refaire. `nom` facultatif (sinon le titre de la séance). Si elle vient déjà d'une séance perso, rend celle-ci (`deja`).

**Entrée**
- `seance_id` : string (uuid)
- `nom` : string (trim) (optionnel)

**Sortie**
- `modele_id` : string (uuid)
- `nom` : string
- `nb_exercices` : nombre
- `deja` : booléen

## `ajouter_activite`

Note une activité faite en plus du programme, après coup : « j'ai fait 15 min de sac de frappe », « 30 min de course ». Crée une séance déjà faite, sans exercices, dont les calories (MET × poids × durée) comptent dans la journée ; la séance du jour n'est pas touchée. Activités connues : Sac de frappe, Shadow boxing, Sparring, Corde à sauter, Course à pied, Vélo, Marche, Natation, HIIT, Abdos / gainage, Mobilité / étirements — un nom libre est accepté (préciser `type`). `enregistrer` la garde dans « Mes séances ». Se retire avec annuler_seance.

**Entrée**
- `nom` : string (trim) — Ce qui a été fait : « Sac de frappe », « Shadow boxing », « Course à pied »… ou un nom libre
- `duree_min` : entier — Durée en minutes
- `jour` : string (date) (optionnel) — Jour de l'activité (aujourd'hui par défaut, jamais dans le futur)
- `type` : `boxe` · `cardio` · `hiit` · `maison` (optionnel) — Pour un nom libre : la famille (cardio par défaut)
- `enregistrer` : booléen — défaut `false` — Garder cette activité dans « Mes séances » pour la retrouver et la planifier

**Sortie**
- `seance_id` : string (uuid)
- `jour` : string
- `nom` : string
- `type` : string
- `duree_min` : nombre
- `kcal` : nombre
- `modele_id` : string (uuid) | null

## `annuler_seance`

Annule une séance hors programme pas encore commencée (séance perso posée une seule fois), ou retire une activité notée après coup (ajouter_activite) : elle disparaît du jour. Une séance du programme ne s'annule pas, elle se reporte (deplacer_seance) ; une séance commencée ou faite reste dans l'historique.

**Entrée**
- `seance_id` : string (uuid)

**Sortie**
- `seance_id` : string (uuid)
- `supprime` : booléen

## `lister_seances_perso`

Liste les séances de l'utilisateur (« Mes séances ») : nom, type, exercices (id du référentiel, séries, reps, repos, charge), et les jours de la semaine où elles sont posées dans le programme.

**Entrée**
- (aucune)

**Sortie**
- liste de objet { id, nom, type, notes, jours_semaine, exercices, circuit }

## `creer_seance_perso`

Crée une séance réutilisable (« Mes séances ») telle que l'utilisateur la décrit : nom, type (full, upper, lower, push, pull, legs, hiit, cardio, maison, boxe) et exercices du référentiel dans l'ordre (séries, reps, repos en s, charge facultative) — les `exercice_id` viennent de chercher_exercice. Une séance de boxe, de cardio ou de HIIT peut ne pas avoir d'exercices (consigne dans `notes`, durée au chrono). Pour un **circuit** (HIIT, Tabata, enchaînement au minuteur), passer `circuit` au lieu d'`exercices` : `etapes` (nom, `mode` « duree » en secondes ou « reps », `valeur`), `tours`, `repos_exercice_s`, `repos_tour_s` — ex. corde à sauter 30 s puis 30 pompes, 4 tours, 15 s entre les étapes, 60 s entre les tours ; un Tabata = 8 tours de 20 s avec 10 s de repos. Ne rien inventer : demander ce qui manque. Elle n'est pas planifiée : pour la poser, creer_programme (semaine type) ou planifier_seance_perso.

**Entrée**
- `nom` : string (trim)
- `type` : `full` · `upper` · `lower` · `push` · `pull` · `legs` · `hiit` · `cardio` · `maison` · `boxe` — défaut `"full"`
- `notes` : string | null (optionnel)
- `exercices` : liste de objet { exercice_id, series, reps, repos_s, charge_kg } — défaut `[]`
- `circuit` : objet { etapes, tours, repos_exercice_s, repos_tour_s, preparation_s } | null (optionnel)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `nb_exercices` : nombre
- `duree_min` : nombre

## `modifier_seance_perso`

Modifie une séance personnalisée (remplace nom, type et toute la liste d'exercices). Ses séances déjà planifiées à venir et non faites sont mises à jour ; l'historique ne bouge pas.

**Entrée**
- `nom` : string (trim)
- `type` : `full` · `upper` · `lower` · `push` · `pull` · `legs` · `hiit` · `cardio` · `maison` · `boxe` — défaut `"full"`
- `notes` : string | null (optionnel)
- `exercices` : liste de objet { exercice_id, series, reps, repos_s, charge_kg } — défaut `[]`
- `circuit` : objet { etapes, tours, repos_exercice_s, repos_tour_s, preparation_s } | null (optionnel)
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `nb_exercices` : nombre
- `seances_mises_a_jour` : nombre

## `supprimer_seance_perso` — à confirmer

Supprime une séance personnalisée. Si elle était dans la semaine type du programme, elle en sort : ses séances à venir disparaissent, les autres jours ne bougent pas (un programme qui n'a plus aucune séance s'arrête). Confirmer avant.

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `planifier_seance_perso`

Met une séance personnalisée au planning : soit chaque semaine un jour donné (jour_semaine 0 = dimanche … 6 = samedi) à partir d'a_partir_de (aujourd'hui par défaut) dans le programme actif — elle entre dans la semaine type, à la place de la séance du même genre ce jour-là ; soit une seule fois à une date, avec ou sans programme (remplace la séance du même genre, non faite, prévue ce jour ; un jour sans séance du programme, elle reste hors programme et peut s'annuler). Demander « chaque semaine ou une fois ? » si ce n'est pas dit.

**Entrée**
- `modele_id` : string (uuid)
- `jour_semaine` : entier (optionnel)
- `date` : string (date) (optionnel)
- `a_partir_de` : string (date) (optionnel)

**Sortie**
- `mode` : `chaque_semaine` · `une_fois`
- `jour_semaine` : nombre (optionnel)
- `nb_seances` : nombre (optionnel)
- `depuis` : string (optionnel)
- `seance_id` : string (uuid) (optionnel)
- `jour` : string (optionnel)
- `remplace` : nombre (optionnel)

## `creer_programme` — à confirmer

Crée le programme de l'utilisateur à partir de ses propres séances : une semaine type (`seances` : quelle séance perso quel jour, 0 = dimanche … 6 = samedi) répétée `semaines` fois à partir de `debut` (aujourd'hui par défaut ; le programme commence au premier jour de séance). Les séances doivent exister (lister_seances_perso, sinon creer_seance_perso d'abord). Remplace le programme actif à partir de ce jour : l'ancien s'arrête la veille, ses séances non faites à partir de là disparaissent, les séances faites restent. Passe la façon de s'entraîner en mode « programme ». Confirmer avant.

**Entrée**
- `nom` : string (trim) — défaut `"Mon programme"`
- `semaines` : entier — défaut `8` — Durée du programme en semaines
- `seances` : liste de objet { jour, modele_id } — La semaine type : quelle séance perso quel jour. Un jour porte au plus une séance de salle, plus la boxe.
- `debut` : string (date) (optionnel) — Premier jour souhaité (aujourd'hui par défaut). Le programme commence au premier jour de séance à partir de cette date.

**Sortie**
- `programme_id` : string (uuid)
- `nom` : string
- `debut` : string
- `fin` : string
- `nb_seances` : nombre
- `nb_exercices` : nombre

## `programme_actif`

Le programme en cours : nom, début, fin, nombre de semaines, semaine type (séance perso par jour) et avancement (séances faites / prévues). `programme` est nul s'il n'y en a pas — proposer alors d'en créer un (creer_programme) ou de lancer une séance (planifier_seance_perso à une date).

**Entrée**
- (aucune)

**Sortie**
- `programme` : objet { id, nom, debut, fin, semaines, manuel, semaine_type, seances } | null

## `modifier_programme` — à confirmer

Modifie le programme actif sans en créer un nouveau : nom, nombre de semaines (la fin suit), semaine type (`seances`, en entier : elle remplace l'ancienne). Changer seulement le nom ne touche à aucune séance. Si la semaine type ou la durée changent, les séances non démarrées à partir d'a_partir_de (aujourd'hui par défaut, jamais avant) sont reposées — reports et remplacements d'exercices compris ; faites et en cours ne bougent pas. Sur un programme généré par l'ancienne version (programme_actif.manuel = false), donner `seances` remplace ses séances générées à venir : le dire avant. Confirmer avant.

**Entrée**
- `nom` : string (trim) (optionnel)
- `semaines` : entier (optionnel)
- `seances` : liste de objet { jour, modele_id } (optionnel) — La nouvelle semaine type, en entier (elle remplace l'ancienne)
- `a_partir_de` : string (date) (optionnel) — Jour à partir duquel reposer les séances (aujourd'hui par défaut, jamais avant)

**Sortie**
- `programme_id` : string (uuid)
- `nom` : string
- `depuis` : string
- `fin` : string
- `nb_seances` : nombre

## `arreter_programme` — à confirmer

Arrête le programme actif : ses séances à venir pas commencées disparaissent, les séances faites restent dans l'historique, les séances perso ne sont pas touchées. Sans programme actif, ne fait rien (`programme_id` nul). Confirmer avant.

**Entrée**
- (aucune)

**Sortie**
- `programme_id` : string (uuid) | null
- `seances_supprimees` : nombre

## `reinitialiser_sport` — à confirmer

TEMPORAIRE (tests v0) : remet l'app Sport à zéro — supprime programmes, séances, séances perso, défis, réglages et onboarding Sport (pas les pesées ni la nutrition). Irréversible : ne l'appeler que si Levani le demande explicitement, après confirmation.

**Entrée**
- `confirmer` : literal

**Sortie**
- `supprime` : objet { seances, programmes, seances_perso, defis }

## `lister_defis`

Liste les défis de l'utilisateur (ex. 10 000 pas par jour, 10 min de mobilité, 50 pompes, une case « pas de sucre ») et leur état pour un jour (aujourd'hui par défaut) : valeur notée, cible atteinte, série de jours tenus, bilan de la semaine. du_jour = le défi vaut ce jour-là.

**Entrée**
- `jour` : string (date) (optionnel) — YYYY-MM-DD (aujourd'hui par défaut)

**Sortie**
- liste de objet { id, nom, mesure, cible, jours_semaine, libelle_jours, debut, fin, actif, du_jour, termine, a_venir, unite, valeur, atteint, serie, semaine }

## `creer_defi`

Ajoute un défi au programme : un nom, une mesure (pas, minutes, repetitions, ou case pour juste cocher), une cible par jour, les jours de la semaine (tous par défaut). Il commence aujourd'hui et s'arrête à la fin du programme actif, sauf dates données. Demander la cible si elle n'est pas claire.

**Entrée**
- `nom` : string (trim) — Ce qu'il faut faire, ex. « Marcher », « Gainage », « Pas de sucre »
- `mesure` : `pas` · `minutes` · `repetitions` · `case` — défaut `"case"` — pas, minutes, repetitions, ou case (juste fait / pas fait)
- `cible` : entier (optionnel) — Objectif du jour (ex. 10000 pas, 10 minutes, 50 reps). Ignoré pour « case ».
- `jours_semaine` : liste de entier (optionnel) — Jours où le défi vaut (0 = dimanche … 6 = samedi). Tous les jours par défaut.
- `debut` : string (date) (optionnel) — Premier jour (aujourd'hui par défaut)
- `fin` : string (date) | null (optionnel) — Dernier jour ; par défaut la fin du programme actif ; null = sans fin

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `mesure` : `pas` · `minutes` · `repetitions` · `case`
- `cible` : nombre
- `jours_semaine` : liste de nombre
- `libelle_jours` : string
- `debut` : string
- `fin` : string | null

## `modifier_defi`

Modifie un défi (nom, mesure, cible, jours, dates) ou le met en pause (actif=false) / le relance (actif=true). L'historique déjà noté ne bouge pas.

**Entrée**
- `nom` : string (trim) (optionnel) — Ce qu'il faut faire, ex. « Marcher », « Gainage », « Pas de sucre »
- `mesure` : `pas` · `minutes` · `repetitions` · `case` — défaut `"case"` (optionnel) — pas, minutes, repetitions, ou case (juste fait / pas fait)
- `cible` : entier (optionnel) (optionnel) — Objectif du jour (ex. 10000 pas, 10 minutes, 50 reps). Ignoré pour « case ».
- `jours_semaine` : liste de entier (optionnel) (optionnel) — Jours où le défi vaut (0 = dimanche … 6 = samedi). Tous les jours par défaut.
- `debut` : string (date) (optionnel) (optionnel) — Premier jour (aujourd'hui par défaut)
- `fin` : string (date) | null (optionnel) (optionnel) — Dernier jour ; par défaut la fin du programme actif ; null = sans fin
- `id` : string (uuid)
- `actif` : booléen (optionnel) — false = mettre le défi en pause (l'historique reste)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `mesure` : `pas` · `minutes` · `repetitions` · `case`
- `cible` : nombre
- `jours_semaine` : liste de nombre
- `libelle_jours` : string
- `debut` : string
- `fin` : string | null
- `actif` : booléen

## `noter_defi`

Note la progression d'un défi pour un jour (aujourd'hui par défaut, jamais dans le futur) : « j'ai fait 8 500 pas » → valeur=8500 ; « +10 min de gainage » → ajouter=10 ; « défi pas de sucre tenu » → fait=true. Appeler lister_defis d'abord pour trouver l'id.

**Entrée**
- `defi_id` : string (uuid)
- `jour` : string (date) (optionnel) — Jour concerné (aujourd'hui par défaut, jamais dans le futur)
- `valeur` : nombre (optionnel) — Valeur totale du jour (remplace) — ex. 8500 pas
- `ajouter` : nombre (optionnel) — Ajoute à la valeur du jour (négatif pour retirer) — ex. +1000 pas, +5 min
- `fait` : booléen (optionnel) — Pour un défi à cocher (ou pour marquer la cible atteinte d'un coup)

**Sortie**
- `defi_id` : string (uuid)
- `nom` : string
- `jour` : string
- `valeur` : nombre
- `cible` : nombre
- `atteint` : booléen

## `supprimer_defi` — à confirmer

Supprime un défi et tout son historique. Irréversible : pour simplement l'arrêter en gardant l'historique, préférer modifier_defi avec actif=false. Confirmer avant.

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `chercher_aliment`

Cherche un aliment dans la base (3 000 aliments génériques de la table CIQUAL de l'ANSES + produits de marque d'Open Food Facts + aliments perso) par nom (« skyr », « riz basmati cuit ») ou par code-barres. Rend les valeurs pour 100 g et la portion usuelle ; les favoris de l'utilisateur sortent d'abord. À appeler avant ajouter_au_journal, creer_recette ou creer_repas pour obtenir l'aliment_id. Introuvable → creer_aliment.

**Entrée**
- `requete` : string (trim) — Nom de l'aliment ou code-barres (8 à 14 chiffres)
- `distant` : booléen — défaut `true` — Interroger aussi Open Food Facts (produits de marque)

**Sortie**
- `aliments` : liste de objet { id, nom, marque, source, kcal, prot, gluc, lip, fibres, portion_g, portion_nom, nutriscore, favori, unite, portions }
- `open_food_facts` : `consulte` · `ignore` · `indisponible`

## `creer_aliment`

Ajoute un aliment perso à la base, avec ses valeurs pour 100 g (kcal, protéines, glucides, lipides, fibres) lues sur l'étiquette ou données par l'utilisateur — ne pas les inventer. Portion usuelle facultative (« 1 pot » = 150 g). Il se retrouve ensuite par chercher_aliment.

**Entrée**
- `nom` : string (trim)
- `marque` : string (trim) | null (optionnel)
- `kcal` : nombre — kcal pour 100 g (ou 100 ml)
- `prot` : nombre — défaut `0` — protéines, g pour 100 g
- `gluc` : nombre — défaut `0` — glucides, g pour 100 g
- `lip` : nombre — défaut `0` — lipides, g pour 100 g
- `fibres` : nombre | null (optionnel)
- `portion_g` : nombre | null (optionnel) — Portion usuelle en grammes (un pot, une tranche…)
- `portion_nom` : string (trim) | null (optionnel) — Nom de la portion : « 1 pot », « 1 tranche »
- `code_barres` : string (regex) | null (optionnel)

**Sortie**
- `id` : string
- `nom` : string
- `marque` : string | null
- `source` : string — ciqual (aliment générique), off (produit Open Food Facts) ou perso
- `kcal` : nombre — pour 100 g
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre
- `fibres` : nombre | null
- `portion_g` : nombre | null — Portion usuelle en grammes, si connue
- `portion_nom` : string | null
- `nutriscore` : string | null
- `favori` : booléen — défaut `false` — Dans les favoris de l'utilisateur
- `unite` : `g` · `ml` — défaut `"g"` — Unité de la quantité : ml pour un liquide (les valeurs « pour 100 g » valent alors pour 100 ml)
- `portions` : liste de objet { nom, quantite } — défaut `[]` — Portions usuelles (« 1 œuf » = 55, « 1 tranche » = 30, « 1 verre » = 200), en g ou en ml selon `unite`

## `journal_du_jour`

Le journal alimentaire d'un jour (aujourd'hui par défaut) : cible kcal (base + sport), mangé, reste, protéines / glucides / lipides et leurs cibles, puis les lignes par repas (petit-déjeuner, collation, déjeuner, encas, dîner).

**Entrée**
- `jour` : string (date) (optionnel)

**Sortie**
- `jour` : string
- `base` : nombre
- `brule` : nombre
- `cible` : nombre
- `consomme` : nombre
- `reste` : nombre
- `proteines` : nombre
- `proteines_cible` : nombre
- `glucides` : nombre
- `lipides` : nombre
- `macros_cible` : objet { prot, gluc, lip }
- `repas` : liste de objet { repas, libelle, kcal, lignes }

## `ajouter_au_journal`

Note quelque chose de mangé : un aliment de la base (aliment_id de chercher_aliment + quantite_g), une recette (recette_id + portions) ou une saisie libre (libelle + kcal, et si possible prot / gluc / lip). Sans repas précisé, c'est le repas du moment. « J'ai mangé 150 g de skyr » → chercher_aliment puis cet outil. Pour un repas enregistré entier : noter_repas.

**Entrée**
- `aliment_id` : string (optionnel) — Identifiant d'un aliment trouvé par chercher_aliment (avec quantite_g)
- `quantite_g` : nombre (optionnel) — Quantité en grammes (ou ml) pour un aliment
- `recette_id` : string (uuid) (optionnel) — Identifiant d'une recette (avec portions)
- `portions` : nombre (optionnel) — Nombre de portions de la recette (1 par défaut)
- `libelle` : string (trim) (optionnel) — Saisie libre : ce qui a été mangé (avec kcal)
- `kcal` : nombre (optionnel)
- `prot` : nombre (optionnel)
- `gluc` : nombre (optionnel)
- `lip` : nombre (optionnel)
- `jour` : string (date) (optionnel) — Jour concerné (aujourd'hui par défaut)
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` (optionnel) — petit_dej, collation (matin), dejeuner, encas (après-midi), diner ; par défaut le repas du moment

**Sortie**
- `id` : string (uuid)
- `jour` : string
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner`
- `libelle` : string
- `kcal` : nombre
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre

## `supprimer_du_journal`

Retire une ligne du journal alimentaire (id donné par journal_du_jour).

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `estimer_repas_photo`

Estime un repas à partir de sa photo : les aliments de l'assiette, leur poids, leurs calories et leurs macros, avec un niveau de confiance. Ne note rien : après ajustement, chaque élément se note avec ajouter_au_journal (libelle + kcal + prot / gluc / lip). `precision` sert à dire ce que la photo ne montre pas (« cuit à l'huile », « riz complet »).

**Entrée**
- `image_base64` : string — La photo du repas, encodée en base64 (sans préfixe « data: »), 5 Mo au plus
- `type_image` : `image/jpeg` · `image/png` · `image/webp` — défaut `"image/jpeg"`
- `precision` : string (trim) (optionnel) — Ce que la photo ne montre pas : « riz complet », « cuit à l'huile d'olive », « assiette de 27 cm »

**Sortie**
- `plat` : string
- `elements` : liste de objet { libelle, quantite_g, kcal, prot, gluc, lip }
- `total` : objet { kcal, prot, gluc, lip }
- `confiance` : `haute` · `moyenne` · `faible`
- `remarque` : string

## `repeter_repas`

Refait un repas à l'identique : recopie dans le journal du jour (aujourd'hui par défaut) ce qui avait été noté à ce repas la dernière fois, ou le jour `depuis`. « Même petit-déjeuner qu'hier » → cet outil.

**Entrée**
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` — Le repas à refaire
- `jour` : string (date) (optionnel) — Jour où le noter (aujourd'hui par défaut)
- `depuis` : string (date) (optionnel) — Jour à recopier (par défaut : la dernière fois que ce repas a été noté, dans les 14 jours)

**Sortie**
- `jour` : string
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner`
- `depuis` : string
- `lignes` : nombre
- `kcal` : nombre

## `lister_recettes`

Les recettes de l'utilisateur (celles qu'il a créées, lui ou l'agent) : macros par portion, ingrédients, étapes, repas où elles ont leur place, favori, nombre de fois notées. Favoris d'abord. Filtrable par repas ou favoris seulement.

**Entrée**
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` (optionnel)
- `favoris` : booléen (optionnel) — true : seulement les favoris

**Sortie**
- liste de objet { id, nom, repas, tags, temps_min, portions, kcal, prot, gluc, lip, fibres, favori, ingredients, etapes, utilisations }

## `creer_recette`

Ajoute une recette à la base de l'utilisateur. Avec des `ingredients` (aliment_id de chercher_aliment + grammes pour toute la recette) et le nombre de `portions`, les macros par portion sont calculées ; sans ingrédients, donner les macros par portion à la main (kcal au moins). Étapes et étiquettes facultatives. Elle se note ensuite avec ajouter_au_journal (recette_id + portions).

**Entrée**
- `nom` : string (trim)
- `repas` : liste de `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` — défaut `[]` — Repas où elle a sa place (vide = tous)
- `portions` : entier — défaut `1` — Nombre de portions que donne la recette
- `temps_min` : entier | null (optionnel)
- `ingredients` : liste de objet { aliment_id, quantite_g } — défaut `[]` — Les aliments de la recette : les macros par portion en sont calculées
- `kcal` : nombre (optionnel) — Par portion — seulement sans ingrédients (recette saisie à la main)
- `prot` : nombre (optionnel)
- `gluc` : nombre (optionnel)
- `lip` : nombre (optionnel)
- `fibres` : nombre | null (optionnel)
- `etapes` : liste de string (trim) — défaut `[]`
- `tags` : liste de string (trim) — défaut `[]` — Étiquettes libres
- `favori` : booléen (optionnel)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `repas` : liste de string
- `tags` : liste de string
- `temps_min` : nombre | null
- `portions` : nombre — nombre de portions que donne la recette
- `kcal` : nombre — par portion
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre
- `fibres` : nombre | null
- `favori` : booléen
- `ingredients` : liste de objet { aliment_id, nom, g }
- `etapes` : liste de string
- `utilisations` : nombre — nombre de fois où elle a été notée au journal

## `modifier_recette`

Modifie une recette (seuls les champs donnés changent). De nouveaux `ingredients` (la liste entière) ou un autre nombre de `portions` recalculent les macros. Les lignes déjà notées au journal ne bougent pas.

**Entrée**
- `nom` : string (trim) (optionnel)
- `repas` : liste de `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` — défaut `[]` (optionnel) — Repas où elle a sa place (vide = tous)
- `portions` : entier — défaut `1` (optionnel) — Nombre de portions que donne la recette
- `temps_min` : entier | null (optionnel) (optionnel)
- `ingredients` : liste de objet { aliment_id, quantite_g } — défaut `[]` (optionnel) — Les aliments de la recette : les macros par portion en sont calculées
- `kcal` : nombre (optionnel) (optionnel) — Par portion — seulement sans ingrédients (recette saisie à la main)
- `prot` : nombre (optionnel) (optionnel)
- `gluc` : nombre (optionnel) (optionnel)
- `lip` : nombre (optionnel) (optionnel)
- `fibres` : nombre | null (optionnel) (optionnel)
- `etapes` : liste de string (trim) — défaut `[]` (optionnel)
- `tags` : liste de string (trim) — défaut `[]` (optionnel) — Étiquettes libres
- `favori` : booléen (optionnel) (optionnel)
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `repas` : liste de string
- `tags` : liste de string
- `temps_min` : nombre | null
- `portions` : nombre — nombre de portions que donne la recette
- `kcal` : nombre — par portion
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre
- `fibres` : nombre | null
- `favori` : booléen
- `ingredients` : liste de objet { aliment_id, nom, g }
- `etapes` : liste de string
- `utilisations` : nombre — nombre de fois où elle a été notée au journal

## `supprimer_recette` — à confirmer

Retire une recette de la base. Ce qui a déjà été noté au journal reste. Confirmer avant.

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `lister_repas`

Les repas enregistrés de l'utilisateur (« Mes repas ») : un nom et plusieurs éléments (aliments, recettes, saisies libres) avec leurs macros, à noter d'un geste avec noter_repas. Favoris d'abord.

**Entrée**
- `favoris` : booléen (optionnel) — true : seulement les favoris

**Sortie**
- liste de objet { id, nom, repas, favori, kcal, prot, gluc, lip, elements }

## `creer_repas`

Enregistre un repas réutilisable (« mon petit-déj habituel ») : soit ses `elements` (aliment_id + quantite_g, recette_id + portions, ou libelle + kcal), soit `depuis` = ce qui a été noté au journal tel jour à tel repas. `repas` = le repas où il sera noté par défaut. Ne note rien au journal : pour ça, noter_repas.

**Entrée**
- `nom` : string (trim)
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` | null (optionnel) — Repas habituel (facultatif) : celui où il sera noté par défaut
- `elements` : liste de objet { aliment_id, quantite_g, recette_id, portions, libelle, kcal, prot, gluc, lip } (optionnel) — Ce qui compose le repas : aliments, recettes ou saisies libres
- `depuis` : objet { jour, repas } (optionnel) — À la place d'`elements` : reprendre ce qui a été noté au journal ce jour-là, à ce repas
- `favori` : booléen (optionnel)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` | null — repas habituel, s'il y en a un
- `favori` : booléen
- `kcal` : nombre
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre
- `elements` : liste de objet { libelle, kcal, prot, gluc, lip, fibres, aliment_id, quantite_g, recette_id, portions }

## `modifier_repas`

Modifie un repas enregistré : nom, repas habituel, favori, ou `elements` (la liste entière, elle remplace l'ancienne).

**Entrée**
- `nom` : string (trim) (optionnel)
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` | null (optionnel) (optionnel) — Repas habituel (facultatif) : celui où il sera noté par défaut
- `elements` : liste de objet { aliment_id, quantite_g, recette_id, portions, libelle, kcal, prot, gluc, lip } (optionnel) (optionnel) — Ce qui compose le repas : aliments, recettes ou saisies libres
- `favori` : booléen (optionnel) (optionnel)
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` | null — repas habituel, s'il y en a un
- `favori` : booléen
- `kcal` : nombre
- `prot` : nombre
- `gluc` : nombre
- `lip` : nombre
- `elements` : liste de objet { libelle, kcal, prot, gluc, lip, fibres, aliment_id, quantite_g, recette_id, portions }

## `supprimer_repas` — à confirmer

Supprime un repas enregistré. Ce qui a déjà été noté au journal reste. Confirmer avant.

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `noter_repas`

Note un repas enregistré au journal : tous ses éléments d'un coup, au jour donné (aujourd'hui par défaut) et au repas donné (par défaut son repas habituel, sinon le repas du moment). « J'ai pris mon petit-déj habituel » → lister_repas puis cet outil.

**Entrée**
- `repas_id` : string (uuid) — Repas enregistré (lister_repas)
- `jour` : string (date) (optionnel) — Jour où le noter (aujourd'hui par défaut)
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner` (optionnel) — Par défaut : le repas habituel du repas enregistré, sinon le repas du moment

**Sortie**
- `jour` : string
- `repas` : `petit_dej` · `collation` · `dejeuner` · `encas` · `diner`
- `nom` : string
- `lignes` : nombre
- `kcal` : nombre

## `marquer_favori`

Met en favori (ou retire, favori=false) un aliment, une recette ou un repas enregistré. Les favoris sortent en premier dans les recherches et les listes, et dans l'écran d'ajout de l'app.

**Entrée**
- `genre` : `aliment` · `recette` · `repas`
- `id` : string — Identifiant de l'aliment, de la recette ou du repas enregistré
- `favori` : booléen — défaut `true` — false pour le retirer des favoris

**Sortie**
- `genre` : `aliment` · `recette` · `repas`
- `id` : string
- `favori` : booléen

## `lister_favoris`

Tous les favoris Nutrition de l'utilisateur : aliments, recettes et repas enregistrés.

**Entrée**
- (aucune)

**Sortie**
- `aliments` : liste de objet { id, nom, marque, source, kcal, prot, gluc, lip, fibres, portion_g, portion_nom, nutriscore, favori, unite, portions }
- `recettes` : liste de objet { id, nom, repas, tags, temps_min, portions, kcal, prot, gluc, lip, fibres, favori, ingredients, etapes, utilisations }
- `repas` : liste de objet { id, nom, repas, favori, kcal, prot, gluc, lip, elements }

## `lister_complements`

Le pilulier de l'utilisateur : ses compléments (vitamine D3, K2, créatine, magnésium…) avec leur posologie — dose, moment de la journée, jours de prise — et leur état pour un jour (aujourd'hui par défaut) : `du_jour` = à prendre ce jour-là, `pris`, `serie` = jours tenus d'affilée. Rangés du matin au coucher. « Qu'est-ce que je dois prendre aujourd'hui ? » → cet outil, ne citer que ceux `du_jour`.

**Entrée**
- `jour` : string (date) (optionnel) — YYYY-MM-DD (aujourd'hui par défaut)

**Sortie**
- liste de objet { id, nom, dose, unite, libelle_dose, moment, libelle_moment, jours_semaine, libelle_jours, note, actif, du_jour, pris, serie }

## `creer_complement`

Ajoute un complément au pilulier : nom, dose et unité par prise, moment (matin, midi, soir, coucher, avant_seance, apres_seance, libre), jours de prise (tous par défaut ; un seul jour = hebdomadaire), consigne libre. Si la dose ou le moment ne sont pas donnés et que le complément est courant (créatine, D3, K2, magnésium, oméga-3, zinc, whey, caféine…), le repère usuel est appliqué : le dire à l'utilisateur avec `repere`, en rappelant que c'est un repère d'étiquette, pas un avis médical, et qu'il peut le changer. Ne jamais inventer une dose pour un complément inconnu : la demander.

**Entrée**
- `nom` : string (trim) — Le complément : « Créatine », « Vitamine D3 », « Magnésium »…
- `dose` : nombre | null (optionnel) — Quantité par prise (ex. 5, 2000, 1). Vide : le repère usuel s'il est connu.
- `unite` : `g` · `mg` · `µg` · `UI` · `ml` · `gélule` · `comprimé` · `goutte` · `dose` | null (optionnel) — g, mg, µg, UI, ml, gélule, comprimé, goutte, dose
- `moment` : `matin` · `midi` · `soir` · `coucher` · `avant_seance` · `apres_seance` · `libre` (optionnel) — matin, midi, soir, coucher, avant_seance, apres_seance, libre. Vide : le repère usuel, sinon libre.
- `jours_semaine` : liste de entier (optionnel) — Jours de prise (0 = dimanche … 6 = samedi). Tous les jours par défaut ; un seul jour = une fois par semaine.
- `note` : string (trim) | null (optionnel) — Consigne libre : « avec un repas », « dans le shaker »…

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `dose` : nombre | null
- `unite` : string | null
- `libelle_dose` : string
- `moment` : `matin` · `midi` · `soir` · `coucher` · `avant_seance` · `apres_seance` · `libre`
- `libelle_jours` : string
- `repere` : string | null — Fourchette usuelle et façon de le prendre, si le complément est connu

## `modifier_complement`

Modifie un complément (nom, dose, unité, moment, jours, consigne — seuls les champs donnés changent) ou le met en pause (actif=false) / le relance (actif=true). L'historique des prises ne bouge pas.

**Entrée**
- `nom` : string (trim) (optionnel) — Le complément : « Créatine », « Vitamine D3 », « Magnésium »…
- `dose` : nombre | null (optionnel) (optionnel) — Quantité par prise (ex. 5, 2000, 1). Vide : le repère usuel s'il est connu.
- `unite` : `g` · `mg` · `µg` · `UI` · `ml` · `gélule` · `comprimé` · `goutte` · `dose` | null (optionnel) (optionnel) — g, mg, µg, UI, ml, gélule, comprimé, goutte, dose
- `moment` : `matin` · `midi` · `soir` · `coucher` · `avant_seance` · `apres_seance` · `libre` (optionnel) (optionnel) — matin, midi, soir, coucher, avant_seance, apres_seance, libre. Vide : le repère usuel, sinon libre.
- `jours_semaine` : liste de entier (optionnel) (optionnel) — Jours de prise (0 = dimanche … 6 = samedi). Tous les jours par défaut ; un seul jour = une fois par semaine.
- `note` : string (trim) | null (optionnel) (optionnel) — Consigne libre : « avec un repas », « dans le shaker »…
- `id` : string (uuid)
- `actif` : booléen (optionnel) — false = mettre en pause (il n'apparaît plus dans le pilulier, l'historique reste)

**Sortie**
- `id` : string (uuid)
- `nom` : string
- `dose` : nombre | null
- `unite` : string | null
- `libelle_dose` : string
- `moment` : `matin` · `midi` · `soir` · `coucher` · `avant_seance` · `apres_seance` · `libre`
- `libelle_jours` : string
- `actif` : booléen

## `noter_complement`

Coche une prise pour un jour (aujourd'hui par défaut, jamais dans le futur) : un complément précis (`complement_id`), tous ceux d'un moment (« j'ai pris ceux du matin » → moment=matin) ou tous ceux du jour (tous=true). pris=false pour décocher. Appeler lister_complements d'abord pour trouver l'id.

**Entrée**
- `complement_id` : string (uuid) (optionnel) — Un complément précis (lister_complements)
- `moment` : `matin` · `midi` · `soir` · `coucher` · `avant_seance` · `apres_seance` · `libre` (optionnel) — À la place : tous les compléments de ce moment-là
- `tous` : booléen (optionnel) — À la place : tous les compléments du jour
- `jour` : string (date) (optionnel) — Jour concerné (aujourd'hui par défaut, jamais dans le futur)
- `pris` : booléen — défaut `true` — false pour décocher

**Sortie**
- `jour` : string
- `notes` : liste de string — Compléments cochés ou décochés
- `pris` : nombre
- `total` : nombre

## `supprimer_complement` — à confirmer

Supprime un complément et l'historique de ses prises. Irréversible : pour simplement l'arrêter, préférer modifier_complement avec actif=false. Confirmer avant.

**Entrée**
- `id` : string (uuid)

**Sortie**
- `id` : string (uuid)
- `supprime` : booléen

## `connecter_tiime`

Connecte l'agent au compte Tiime de la SASU. À utiliser quand une synchro Tiime échoue faute de connexion (« connexion requise », jeton expiré) ou quand Levani demande de (re)connecter Tiime. Tiime demande alors une vérification : si `attend_code` est faux, c'est une notification dans l'app Tiime sur l'iPhone — demander à Levani de la valider puis appeler valider_code_tiime sans code ; si `attend_code` est vrai, demander le code reçu (SMS, e-mail) puis appeler valider_code_tiime avec. Ne jamais demander son mot de passe.

**Entrée**
- `methode` : `push` · `sms` · `email` (optionnel) — Méthode de vérification ; par défaut celle que Tiime propose (notification dans l'app)

**Sortie**
- `statut` : `connecte` · `code_requis`
- `methode` : string | null
- `attend_code` : booléen — Vrai : demander un code ; faux : faire valider la notification dans l'app Tiime
- `message` : string

## `valider_code_tiime`

Termine la connexion Tiime lancée par connecter_tiime : avec le code reçu (SMS, e-mail), ou sans code une fois la notification validée dans l'app Tiime. Si la réponse est encore `code_requis`, le code était faux ou la notification pas encore validée : redemander à Levani.

**Entrée**
- `code` : string (regex) (optionnel) — Code de vérification reçu par Levani ; vide pour une notification validée dans l'app

**Sortie**
- `statut` : `connecte` · `code_requis`
- `methode` : string | null
- `attend_code` : booléen — Vrai : demander un code ; faux : faire valider la notification dans l'app Tiime
- `message` : string

## `synchroniser_tiime`

Rapatrie depuis Tiime (lecture seule, rien n'est modifié dans Tiime) : compte pro et ses transactions, factures émises avec leur statut, notes de frais, trajets d'indemnités kilométriques. À appeler avant de répondre sur les chiffres de la SASU si la dernière synchro date de plus d'un jour, ou quand Levani le demande. Sans `depuis`, reprend depuis la dernière synchro (ou le 1er janvier de l'année précédente la première fois).

**Entrée**
- `depuis` : string (date) (optionnel) — Date de départ des transactions (YYYY-MM-DD)

**Sortie**
- `depuis` : string
- `comptes` : nombre
- `transactions` : nombre
- `factures` : nombre
- `notes_frais` : nombre
- `trajets` : nombre
- `avertissements` : liste de string

## `pilotage_sasu`

Chiffres de la SASU sur une année à partir des données Tiime synchronisées : CA facturé (HT/TTC), encaissé, factures en attente, solde et flux du compte pro, dépenses sans justificatif, notes de frais (dont à rembourser), indemnités kilométriques. Regarder `derniere_sync` : si elle est ancienne, proposer synchroniser_tiime. Rappeler que ce n'est pas un avis comptable.

**Entrée**
- `annee` : entier (optionnel) — Année civile ; par défaut l'année en cours

**Sortie**
- `annee` : nombre
- `derniere_sync` : string | null
- `factures` : objet { emises, ca_facture_ht, ca_facture_ttc, payees, encaisse_ttc, en_attente, en_attente_ttc }
- `banque` : objet { solde, entrees, sorties, operations, sans_justificatif }
- `notes_frais` : objet { nombre, montant, a_rembourser }
- `indemnites_km` : objet { trajets, km, montant }
