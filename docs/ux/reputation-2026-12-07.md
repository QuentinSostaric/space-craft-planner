# Réputation — 7 décembre 2026

La page Missions s’ouvre désormais sur la réputation : une carte par organisation, puis une page par organisation où l’on parcourt les rangs un à un. Maquette : canvas « Réputation — page d’accueil et page organisation ».

## Parcours

- **Accueil** (`/missions`) : rangs connus, source des rangs (saisie ou app desktop), opérations, recherche unique (organisation, mission ou blueprint), filtres (rang connu, légales, hors-la-loi, autres), tri, cartes par organisation, lien « Tous les contrats » vers l’ancien catalogue (`/missions?view=contracts`).
- **Organisation** (`/missions?organization=<id>&track=<scope>&rank=<n>`) : pistes de réputation, échelle des rangs avec rang précédent / suivant, missions nouvelles à ce rang, déjà proposées, plus proposées, blueprints nouveaux et possibles, votre rang et sa provenance, itinéraire vers le rang suivant, détail du calcul.
- Adresses existantes conservées : contrat (`/missions/<slug>`), opération (`?operation=`), planificateur (`?view=reputation`), annuaire (`?view=directory`).

## Règles (`utils/reputationModel.ts`)

- Organisations : employeurs du dataset fusionnés avec les pistes de la recherche missions (GUID de piste, puis nom normalisé). Pistes d’affinité exclues (rangs « PLACEHOLDER »). Organisation sans piste classée ni mission : pas de carte.
- Légalité : type de faction du dataset ; sinon légalité unanime des missions de l’employeur ; sinon table éditoriale courte ; sinon « Autres ».
- Mission proposée au rang `r` si toutes ses exigences sur la piste sont vraies au seuil de `r` (borne basse incluse, borne haute exclue, exclusions respectées). Nouvelle : proposée à `r`, pas à `r − 1`. Retirée : l’inverse.
- Blueprints : listes des contrats du dataset reliés par nom technique ; nouveau = absent au rang précédent.
- Tags de fin exigés : reliés aux missions qui les produisent (« Après : … »). Gain absent : « gain non établi ».
- Itinéraire : planificateur existant ; la chaîne d’introduction interne à la piste est supposée faite et affichée comme telle.

## Rang du joueur (`services/reputationStore.ts`, `utils/reputationEstimate.ts`)

- Saisi (daté), Détecté (journal seul), Estimé (saisie + contrats lus après), Non renseigné. Jamais « Neutral » par défaut.
- La saisie alimente aussi la clé du planificateur (`itemfab:mission-route:<build>:<piste>`) ; les valeurs déjà présentes dans ces clés sont reprises une fois.
- App desktop : `scan_contracts_from_logs` lit Game.log et `logbackups`, la surveillance en direct émet `sc-log-contract-events`. Lignes lues : notifications `Contract Accepted: <titre>` et `Contract Complete: <titre>`, horodatées, dédoublonnées.
- Calcul par piste : pour chaque contrat accepté ou terminé, `valeur = max(valeur, minimum requis)` ; pour chaque contrat terminé, `+ gain` plafonné. Titre ambigu (plusieurs contrats aux effets différents) ou inconnu : non compté, compté à part.
- Limites affichées : client du jeu en anglais, historique limité aux journaux conservés, échecs et abandons non pénalisés.

## Vérifications

`utils/reputationModel.test.ts` (fusion, bornes hautes, nouveautés, prérequis, itinéraire, rapprochement des titres, estimation, données réelles du build 12519617), tests de composants dans `MissionTools.test.tsx`, `e2e/reputation.spec.ts`, et tests Rust de lecture des notifications de contrat.
