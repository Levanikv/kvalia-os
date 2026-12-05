# 0024 — Nutrition : une recherche qui répond, des portions, et l'ajout en série

**Date** : 5 déc. 2026 · **Statut** : acceptée · Complète [0013](0013-base-aliments-ciqual-open-food-facts.md) et [0022](0022-sport-nutrition-sans-generation.md)

## Contexte

Retours de Levani à l'usage : « je tape banane, ça galère à me le trouver » ; après chaque aliment ajouté, l'app
renvoyait au journal alors qu'un repas en compte plusieurs ; la quantité ne se donnait qu'en grammes, même pour un
œuf ou un verre de lait ; chaque onglet de l'écran d'ajout avait sa propre façon de chercher (ou aucune).

Constats en regardant de près :

- **L'ancien moteur de recherche d'Open Food Facts (`cgi/search.pl`) renvoie une erreur 503** : aucun produit de
  marque n'arrivait plus, seule la table CIQUAL répondait.
- La recherche locale classait mal (« Nectar de banane » pouvait passer devant « Banane, pulpe, crue ») et ne
  comprenait pas « œuf » (CIQUAL écrit « Oeuf »).
- Une source française plus riche a été cherchée : la référence française reste la **table CIQUAL de l'ANSES**
  (déjà en base, 3 092 aliments) ; les bases des applis du commerce (Yazio, MyFitnessPal) sont propriétaires. Le
  manque venait de la recherche, pas de la source.

## Décision

- **Produits de marque** : Open Food Facts par son nouveau moteur **Search-a-licious**
  (`search.openfoodfacts.org/search`), limité aux **produits vendus en France** (`countries:"en:france"`), en
  français. Réponse en une demi-seconde ; résultats toujours mis en cache dans `aliments`. La fiche par code-barres
  ne change pas.
- **Classement** (`rechercher` dans `aliments.ts`) : l'aliment lui-même d'abord (le nom avant la virgule = le mot
  cherché), puis la forme de base (cru, cuit, nature), le générique avant la marque, les noms courts. `normaliser`
  ramène « œ » à « oe ».
- **Unité et portions, calculées par le noyau** (pas de migration) : `uniteAliment` dit si l'aliment se mesure en
  **ml** (conditionnement « 33 cl », sous-groupe CIQUAL, nom) ; `portionsAliment` propose la portion déclarée par le
  produit puis les **portions d'usage** (1 œuf = 55 g, 1 banane = 120 g, 1 tranche de pain de mie = 28 g, 1 verre =
  200 ml…) depuis une table de règles. `AlimentSortie` les expose (`unite`, `portions`) à l'app et à l'agent.
- **Quantité au choix** (`Quantite.tsx`) : « Par portion » (½ portion par ½ portion) ou « En grammes / En
  millilitres » (raccourcis en cl pour les liquides). Les deux règlent la même quantité, enregistrée en g ou ml.
- **Ajout en série** : sur « Ajouter à un repas », noter ne quitte plus l'écran — un message confirme, le total du
  repas se met à jour, « Terminé » (barre fixe) ramène au journal. La feuille d'ajout ouverte sur une recherche y
  retourne après chaque ajout.
- **Une seule recherche pour les quatre onglets** (Favoris, Aliments, Recettes, Repas), au-dessus du segmented
  control ; elle suit quand on change d'onglet. Les aliments trouvés s'affichent dans la page, plus dans une feuille.
- **Noms d'usage** : « Banane » en titre, « pulpe, crue » en précision (`titreAliment`).
- **Un composant par usage** : tableau dans `docs/conventions.md`.

## Conséquences

- Le journal garde la quantité en nombre (`quantite_g`) : pour un liquide ce sont des millilitres, affichés « g »
  dans le détail d'une ligne déjà notée — à corriger si ça gêne.
- Les portions d'usage sont des moyennes : elles se corrigent en passant « en grammes ».
- Si le moteur d'Open Food Facts tombe, la recherche locale continue de répondre (« produits de marque
  indisponibles »).
