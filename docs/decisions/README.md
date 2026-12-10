# Décisions d'architecture (ADR)

Une décision = un fichier numéroté, court : contexte, décision, conséquences. On n'efface pas une décision, on en écrit une nouvelle qui la remplace (« Remplace 000X »).
Un agent qui veut faire autrement **lit l'ADR d'abord** et, s'il a une vraie raison, propose un nouvel ADR plutôt que de contourner.

| N°                                                 | Décision                                                                                            | Statut   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------- |
| [0001](0001-mono-repo-pnpm-turbo.md)               | Mono-repo pnpm + turbo, Next.js + Hono + Supabase                                                   | acceptée |
| [0002](0002-agent-first-noyau-unique.md)           | Agent-first : un noyau, un contrat d'outils, l'app et l'agent appellent la même chose               | acceptée |
| [0003](0003-supabase-rls-mono-utilisateur.md)      | Supabase avec RLS dès le départ, un seul utilisateur en v1                                          | acceptée |
| [0004](0004-railway-pwa-seule.md)                  | Hébergement Railway (web + agent), PWA seule (pas de natif)                                         | acceptée |
| [0005](0005-mcp-token-dans-url.md)                 | Auth MCP v0 : token dans l'URL, OAuth plus tard                                                     | acceptée |
| [0006](0006-bibliotheque-exercices.md)             | Référentiel d'exercices : free-exercise-db-with-videos, importé en base                             | remplacée par 0019 |
| [0007](0007-generateur-deterministe.md)            | Programme sportif généré par règles déterministes dans core (pas par LLM)                           | remplacée par 0022 |
| [0008](0008-navigation-menu-apps-barre-par-app.md) | Navigation : menu Applications + barre par app + feuilles (remplace la tab bar globale)             | acceptée |
| [0009](0009-outillage-agents.md)                   | Outillage pour coder avec des agents : CLAUDE.md en couches, tests du noyau, doc générée, Biome, CI | acceptée |
| [0010](0010-tiime-api-interne-lecture-seule.md)    | Entreprise : synchro Tiime par son API interne, en lecture seule, connexion SMS côté agent          | acceptée |
| [0011](0011-programme-fonde-sur-les-preuves.md)    | Sport : règles fondées sur les sources récentes — matériel préféré, morphologie, douleurs           | remplacée par 0022 |
| [0012](0012-methodes-de-reference.md)              | Sport : chaque programme suit une méthode de référence sourcée, choisie par profil ou par l'agent  | remplacée par 0022 |
| [0013](0013-base-aliments-ciqual-open-food-facts.md) | Nutrition : aliments CIQUAL en base + Open Food Facts à la recherche ; suggestions par règles    | acceptée, révisée par 0022 |
| [0014](0014-scan-code-barres-zxing-wasm.md)        | Nutrition : scan du code-barres à la caméra, décodé sur le téléphone (ZXing wasm) → Open Food Facts | acceptée |
| [0015](0015-photo-repas-vision-claude.md)          | Nutrition : estimer un repas à partir d'une photo (vision Claude, paquet `packages/vision`)         | acceptée |
| [0016](0016-exercices-classiques.md)                | Sport : exercices classiques par créneau, simples à installer — pas de farfelus                    | acceptée, révisée par 0022 |
| [0017](0017-deplacer-une-seance.md)                 | Sport : déplacer une séance (reporter, avancer) — le programme suit, jamais deux séances le même jour | acceptée |
| [0018](0018-noms-anglais-et-jour-le-jour.md)        | Sport : noms de séances et d'exercices en anglais ; programme en file, au jour le jour              | acceptée |
| [0019](0019-bibliotheque-exercices-gym-visual.md)   | Bibliothèque d'exercices : 1 324 exercices animés, données MIT, médias © Gym visual (remplace 0006)  | acceptée |
| [0020](0020-sport-nutrition-selecteur-et-barres.md) | Sport & Nutrition : sélecteur dans l'en-tête, une barre par espace, « + » seulement là où il sert (précise 0008) | acceptée |
| [0021](0021-sport-facon-de-s-entrainer.md)          | Sport : l'app s'adapte à la façon de s'entraîner — programme, à la carte, mes séances (précise 0002) | acceptée, révisée par 0022 |
| [0022](0022-sport-nutrition-sans-generation.md)  | Sport & Nutrition : plus rien n'est généré — on crée ses séances, son programme, sa base de repas (remplace 0007, 0011, 0012) | acceptée |
| [0023](0023-pilulier.md)                           | Pilulier : compléments et posologie cochés chaque jour ; repères de dose à la saisie, pas de conseil (précise 0022) | acceptée |
| [0024](0024-nutrition-recherche-portions-ajout-en-serie.md) | Nutrition : nouveau moteur Open Food Facts, portions et ml, ajout en série, une recherche pour quatre onglets | acceptée |
| [0025](0025-activite-en-plus.md)                   | Sport : noter une activité faite en plus du programme (durée, calories, Mes séances)                | acceptée |
| [0026](0026-circuits-au-minuteur.md)               | Sport : séances en circuit jouées au minuteur (étapes au temps ou aux reps, tours, repos, Tabata)  | acceptée |
