# Missions et réputation

## LIVE 5.0 du 18 décembre 2026

Le build `13468618` (version interne `5.0.205.33738`) contient 2 952 définitions de missions et 50 axes de réputation. Le répertoire affiche par défaut les 2 090 définitions sans indicateur de développement ou de non-publication. Les sept guides couvrent 37 étapes et 39 contrats, avec 12 autres définitions écartées. La présence d’un contrat dans ces fichiers ne garantit pas sa disponibilité sur un serveur.

Les seuils de la progression Contractor sont désormais de 0, 350, 750, 1 650, 4 800, 10 250 et 21 150 points. Le premier rang porte le nom Applicant. Pour les contrats accessibles en fonction du rang et des introductions, les tests du planificateur vérifient les exemples suivants en supposant la réussite complète des missions proposées.

| Objectif | Seuil | Parcours calculé depuis 0 |
| --- | ---: | --- |
| Shubin, droits partagés QV | 350 | 4 commandes de minage, sans supposer l’introduction terminée |
| Rayari, commandes de matériaux irradiés | 750 | 8 réussites, introduction comprise |
| InterSec, Tactical Strike Groups | 1 650 | 10 réussites, introduction comprise |

## Mise à jour des données

Les pages Missions et Réputation utilisent deux fichiers issus de la même extraction LIVE. Le numéro de build, la version interne et la date du manifeste sont regroupés dans `client/src/data/missionReference.ts`. Les fichiers publiés pour les anciens builds conservent leur nom et leur contenu.

1. Dans l’exporteur, générer `mission-intelligence-<build>.json` et `mission-operations.json` dans le même répertoire. Vérifier les paliers, les introductions et les conditions des opérations avec les fichiers de ce build.
2. Reporter le numéro, la version et la date du manifeste dans `missionReference.ts`. Exécuter `node scripts/importMissionResearch.mjs <répertoire des deux exports>` avec Node 24. Le script contrôle le canal LIVE, le schéma, la version, le numéro de build, le libellé et les effectifs.
3. Vérifier les libellés des trois langues et les parcours calculés avec les nouvelles valeurs. Exécuter `node --test tests/mission-snapshots.test.mjs`, `npm run test:client`, `npm run typecheck`, `npm run ui:guard` et `npm run test:e2e --workspace client -- operations.spec.ts reputation.spec.ts`.
4. En preview, vérifier la correspondance avec le catalogue LIVE et les liens de récompenses. Sur une autre build ou en PTU, vérifier que les liens vers un catalogue différent restent désactivés.

## Étude initiale du build 12519617

Les résultats, exemples de calcul et chiffres ci-dessous décrivent l’étude initiale de 2026. Pour les seuils actuels, consulter les fichiers du build indiqué dans `missionReference.ts`.

Branche : `codex/mission-intelligence`, dans l’app et l’exporter.

Le build de référence est **LIVE 4.10.191.2241, 12519617, 26 août 2026**, issu de la copie déjà extraite. Cette proposition enrichit Missions avec une recherche générale, un calcul de progression et des dossiers d’opérations. Elle ne modifie pas les datasets R2 publiés. Les nouvelles données sont des snapshots explicitement identifiés par build ; si le dataset sélectionné diffère, l’interface le signale et les liens de récompenses vers ses blueprints sont désactivés.

## Essayer les propositions

Avec `npm run dev` (Node 24), ouvrir :

- [Progression de réputation](http://localhost:5173/missions?view=reputation)
- [Accueil Missions : opérations et catalogue](http://localhost:5173/missions)
- [Déblocage Tactical Strike Groups](http://localhost:5173/missions?operation=tactical-strike-groups)
- [Tous les contrats](http://localhost:5173/missions?view=directory)
- [Récompenses de blueprints existantes](http://localhost:5173/missions?view=catalog)

Les liens historiques `/missions/<contrat>` et le catalogue publié restent compatibles. Les paramètres `track`, `target` et `operation` relient les dossiers aux objectifs de réputation. Les réglages et les étapes terminées sont conservés localement, séparés par build et par réputation/opération. Aucun compte n’est nécessaire.

## Données retrouvées

| Couverture | Résultat |
| --- | --- |
| Contrats ContractGenerator analysés | 2 513, contre 781 contrats de récompense de blueprints dans l’export antérieur |
| Axes faction + activité identifiés | 44 ; 40 portent des gains de contrats et sont sélectionnables |
| Contrats avec gain numérique de réussite | 2 207 |
| Candidats après restrictions du planificateur | 264, sur 9 axes ; un gain numérique ne suffit pas à rendre un contrat planifiable |
| Dossiers d’opérations | QV Breaker, Siege of Orison, Tactical Strike Groups, ASD Onyx, Storm Breaker, Hathor, Jumptown |
| Étapes documentées | 37, bilingues français/anglais |
| Variantes rattachées aux dossiers | 40 retenues et 11 exclues par les marqueurs de non-publication/développement |

Ces nombres concernent des **définitions présentes dans les fichiers**, pas le nombre de missions actuellement proposées par les serveurs. Le répertoire inclut aussi le contenu non publiable, masqué par défaut. Les missions MissionBroker historiques restent accessibles dans le catalogue de paiements existant ; les 2 513 contrats ne représentent pas à eux seuls toutes les structures de missions du jeu.

Les preuves détaillées et commandes d’extraction se trouvent dans l’exporter : `docs/MISSION_REPUTATION_DATAMINING.md` et `docs/MISSION_OPERATIONS_DATAMINING.md`. Elles conservent les GUID, fichiers sources, tokens de localisation et les contradictions rencontrées. L’ordre des résultats de mission a été vérifié dans le schéma binaire DCB avant d’interpréter les gains.

## Calcul du parcours

Le moteur recherche le chemin de coût minimal entre des états de réputation, en réévaluant les prérequis à chaque mission. Il compare les séquences complètes, tient compte des plafonds, des intervalles de rang inclus/exclus et du dépassement du seuil lors de la dernière mission. Le résultat est optimal **dans le modèle choisi et parmi les missions admissibles** ; atteindre le nombre de points d’un rang verrouillé ne prouve pas que sa certification est obtenue.

Deux modes :

- **Moins de missions** : minimiser le nombre de réussites complètes. Les durées restent absentes lorsqu’un délai de renouvellement d’offre n’est pas estimé.
- **Temps minimal** : minimiser la somme des durées personnelles, préparation et trajet inclus. Pour les générateurs avec renouvellement d’offres non immédiat ou inconnu, il faut explicitement confirmer que les durées incluent aussi l’attente. Les valeurs brutes `respawnTime` et `respawnTimeVariation` ne sont pas converties en secondes : leurs unités n’ont pas été confirmées.

Les gains supposent **100 % des objectifs accomplis**. Échecs, abandons, livraison partielle, disponibilité instantanée, concurrence et géométrie des déplacements ne sont pas simulés. Une perte absente des records reste inconnue, jamais remplacée par zéro. Les missions uniques, cooldowns personnels, chaînes de tags, autres réputations requises et conditions non résolues sont exclues plutôt que présumées satisfaites. La recherche est bornée : si sa limite est atteinte, aucun optimum n’est annoncé.

Exemples vérifiés sur le snapshot :

- Highpoint, Standing, **0 → 800** : 8 réussites de « Reduce Valakkar Breaker Station Population » à +100. Le temps est absent par défaut. Avec une hypothèse explicitement confirmée de 15 minutes par cycle complet, le modèle affiche 120 minutes.
- Shubin, **800 → 5 800** : avec renouvellement d’offres inclus et 15 minutes par cycle, 14 petites commandes jusqu’à 2 200 puis 24 moyennes : **38 missions, 9 h 30 estimées**. Sans confirmation d’attente, le sous-ensemble sans délai de renouvellement explicite donne un autre parcours. Shubin **0 → 800** n’a pas de route établie par ce modèle : l’interface ne saute pas le prérequis.

## Dossiers d’opérations

L’accueil Missions rassemble le bandeau des opérations et le catalogue de quêtes. Une fiche d’opération affiche d’abord son déblocage (employeur, catégorie, rang et points) et les blueprints possibles, puis le repère photographique, l’objectif en cours et le bouton « Terminer l’étape ». La validation avance vers la première étape restante ; « Annuler » restaure la dernière action. L’opération est identifiée dans l’URL ; sa progression est mémorisée localement. Le bouton « Aller au parcours » rejoint directement le terrain. Le détail des contrats de progression, le parcours complet et la préparation sont accessibles à la demande. Les preuves techniques restent dans les rapports de datamining. Ils sont des guides revus à partir des fichiers, pas une reconstruction automatique complète des interactions Subsumption.

- QV : Shubin 800 points et 175 000 aUEC pour les droits partagés ; 2 200 points et 850 000 aUEC pour les droits exclusifs. Courant, redémarrage, préparation optique, laser et astéroïde sont distingués.
- TSG : InterSec 5 800 points **et** tag d’introduction. Les variantes marquées non publiables sont exclues du guide.
- Siege : le dossier suit SOO2/Northrock du build 4.10 ; il ne mélange pas les objectifs de l’ancien événement CDF.
- Onyx : progression Hockrow et répétitions distinguées ; la divergence de description P2M4/P2M1 reste documentée dans le rapport technique.
- Storm Breaker : dossier de mécanismes documentés, sans prétendre connaître toute la chaîne ni des codes universels ; l’incohérence historique Pyro I/Pyro IV reste documentée dans le rapport technique.

Les codes dynamiques, quantités non établies, durée réelle, activation des événements et parcours physiques optimaux restent à documenter. Les sept dossiers ont une checklist ; les autres familles sont consultables dans les données générales ou inventoriées dans le rapport, sans guide complet inventé.

## Reproduction et intégration

1. Générer les deux exports dans l’exporter, à partir de la copie du build et avec les commandes documentées dans ses rapports.
2. Dans l’app : `node scripts/importMissionResearch.mjs /chemin/sc-craft-exporter/work/mission-intelligence`.
3. Le script contrôle le canal, le build et le schéma, conserve les champs de calcul et écrit les snapshots sous `client/public/data/`. Les gros fichiers XML et sorties de travail restent exclus de Git. Les empreintes SHA-256 sont affichées.
4. Exécuter `npm run test:client`, `npm run typecheck`, `npm run ui:guard` et `npm run build --workspace client`. Dans l’exporter : `npm run verify`.

Les snapshots sont chargés à la demande et mis en cache en mémoire. Une mise à jour future devra les versionner avec le build ou intégrer des chunks équivalents au pipeline de publication. Aucune migration ni publication de production n’est nécessaire pour examiner cette branche.

Une correction compatible accompagne la proposition : la normalisation des données publiées conserve maintenant `missionPayouts` et `resourceObjectiveIndex`, qui étaient supprimés alors qu’ils figuraient déjà dans le contrat de données.

## Validation

Tests d’extraction : ordre des résultats, gains multiples et inconnus, bornes de rang, cooldowns, refresh des offres, preuves et dépendances des opérations. Tests du moteur : contre-exemple au classement glouton, changements de rang, plafonds, durées, limites de recherche, exclusions. Tests d’interface : recalcul après modification, saisies invalides, mode temps/nombre, attente incluse, liens de déblocage et isolation des checklists par build/opération. Vérification manuelle dans le navigateur avec les données LIVE locales.


### Refonte UX du 6 septembre

La [revue ciblée](ux/operations-2026-09-06.md) détaille les décisions et les références photographiques. Les images distantes conservent leur attribution ; si leur chargement échoue, l’objectif et son action restent utilisables. Les repères ne prétendent pas cartographier le trajet exact. Les vues de Solanki, Hartmoore et Admin Center suivent les étapes d’Orison ; le laser QV dispose de sa propre photo.

Validation de la première refonte : 92 tests client, contrôle TypeScript et architecture UI ; vérification des vues sombre/claire, mobile 390 px, avancement et annulation dans le navigateur. Le cas réel d’un blueprint sans nom dans Onyx est couvert contre les régressions.


### Accueil unifié et déblocage intégré

Les quatre onglets ont été retirés. `/missions` affiche les opérations au-dessus du catalogue historique ; `/missions?operation=<id>` ouvre la fiche. Les liens de contrats et les anciens liens directs vers le planificateur restent compatibles. Les paiements aUEC sont repliés sous le catalogue.

`operationUnlockPlanner.ts` ajoute un modèle limité d’historique à côté du moteur général, sans modifier ses restrictions : une introduction vérifiée, jouée une fois, puis les contrats répétables dont tous les prérequis d’historique sont satisfaits. Le joueur peut confirmer une introduction déjà accomplie ; cette confirmation est partagée entre opérations du même employeur/axe/build. Le gain de l’introduction n’est jamais ajouté une seconde fois. Un rang ne prouve pas cet historique.

Exemples vérifiés sur le snapshot :

- InterSec Standing, Neutral 0 → Sr. Contractor 5 800 : 36 réussites, dont l’introduction, en changeant de contrat avec les rangs.
- Rayari Standing, 0 → Contractor 2 200 : 22 réussites avec introduction. Cet accès concerne les commandes de matériaux irradiés associées à Storm Breaker.
- Hathor : premières commandes Rayari de gemmes à 800 ; commande de Carinite seule à 2 200, avec introduction. Ces seuils n’ouvrent ni les cartes d’accès ni les contrats Foxwell.
- Shubin : introduction encore bloquée par des conditions non modélisées ; après sa confirmation et 100 points connus, sept contrats mènent aux 800 points des droits partagés QV. La fiche ne prétend pas résoudre le départ inconnu.

Le résultat minimise le nombre de contrats dans ce modèle, avec réussite complète et offres disponibles ; il ne garantit pas la durée réelle. Les conditions et preuves nouvelles sont également persistées dans la source `mission-operation-guides.json` de l’exporter, avec assertions sur les records XML.
