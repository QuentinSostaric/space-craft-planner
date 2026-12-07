# Pages d’opération dédiées — 7 décembre 2026

Suite de la revue du 6 septembre 2026. Chaque opération garde le même modèle de progression mais reçoit une identité propre et une image en jeu par objectif.

## Structure commune

`OperationPage.tsx` : en-tête (type, disponibilité non vérifiée, version d’introduction, systèmes, image principale créditée), « À savoir avant de partir », objectif en cours illustré avec action « Terminer l’étape », parcours, blueprints regroupés par liste de contrat avec leur chance, contrats liés (non publiés repliés), colonne accès et préparation, sources, navigation entre opérations.

Progression : clé `itemfab:operation:<build>:<id>` inchangée. Liste de préparation enregistrée sous `itemfab:operation-prep:<build>:<id>`, uniquement si l’opération déclare des prérequis.

## Identités (`operationEditorial.ts`)

| Opération | Parcours | Accent sombre / clair | Police | Depuis |
| --- | --- | --- | --- | --- |
| QV Breaker Stations | Puits de forage (`shaft`) | #f5b544 / #8a5a00 | Barlow Condensed | Alpha 4.7.0 |
| Siege of Orison | Ligne de navette (`line`) | #f7a6b4 / #a8264c | Fraunces | Alpha 4.10.0 |
| Tactical Strike Groups | Couloirs espace / station / sol (`lanes`) | #5eead4 / #0f766e | Oxanium | Alpha 4.8.0 |
| ASD Onyx Facilities | Dossier en trois phases (`dossier`) | #bef264 / #4d7c0f | Courier Prime | Alpha 4.3.0 |
| Storm Breaker | Radar schématique (`radar`) | #ff8a5b / #b3401a | Big Shoulders | Alpha 4.2.0 |
| Hathor Facilities | Cartes sans ordre imposé (`cards`) | #e3cf9f / #7a5c14 | Archivo | Alpha 4.1.0 |
| Jumptown | Deux camps, légal ou Ruto (`paths`) | #7cc4ff / #1d5f9a | Bungee | Alpha 3.16 |

Les polices viennent de Google Fonts (autorisé par la CSP) avec repli Manrope. Le radar de Storm Breaker est schématique et l’indique ; ce n’est pas une carte.

## Images par objectif (`operationStepImages.ts`)

35 images Star Citizen Wiki (starcitizen.tools), chacune avec lieu, légende en trois langues, crédit et lien vers la fiche source. Légendes factuelles : une image d’illustration d’un lieu n’est jamais présentée comme la position exacte de l’objectif. Sans image dédiée (Tactical Strike Groups « cœur exposé », Jumptown « livraison »), l’image principale de l’opération est reprise. Image indisponible : message de repli, l’objectif reste utilisable.

## Langues

Les textes du snapshot n’existent qu’en anglais et en français : l’allemand est fourni par `operationTextDe.ts` (clé : texte anglais, tutoiement). Une relecture par un germanophone reste souhaitable. Les jetons `~mission(...)` des titres de contrats sont remplacés par des repères lisibles et localisés.

## Vérifications

Tests unitaires (regroupement des blueprints par chance, liste de préparation, allemand, pager) et `e2e/operations.spec.ts` (7 pages × 4 projets : rendu sans erreur, progression, absence de débordement horizontal, pager). Les images et polices tierces sont bloquées en e2e pour rester déterministes.

Question ouverte : disponibilité réelle de chaque opération sur les serveurs, non vérifiable depuis les fichiers du jeu.
