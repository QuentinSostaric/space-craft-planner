# Suivi de quête dans ItemFab Desktop

Le **HUD** peut suivre votre propre objectif de fabrication ou de collecte. Il affiche aussi le contrat suivi, l’objectif et, si disponibles, les compteurs et le temps restant. En jeu, les clics traversent les fiches. **F8** ouvre ou ferme les commandes du HUD. **F9** replie ou déplie le HUD. Libellés et matières suivent la langue d’ItemFab (français, anglais ou allemand). Les textes du jeu gardent leur langue et certains noms restent en anglais.

## Activer le suivi

1. Dans l’en-tête d’ItemFab Desktop, cliquez sur la **flèche à droite de HUD** puis sur **Connexion**. **Aperçu · 12 s** affiche un exemple, même sans jeu ni phrase de passe.
2. Dans Star Citizen, ouvrez **Options → Comms, FOIP, VR & Head Tracking**. Sélectionnez le dernier onglet à droite, puis descendez tout en bas, après les réglages Faceware.
3. Configurez la lecture locale. Le panneau **Connexion** distingue les conseils de configuration des informations reçues en direct.

| Option dans le jeu | Indication dans ItemFab |
| --- | --- |
| Local Services Access | **Local Only** conseillé pour jouer sur le même PC. |
| Game Telemetry | **Yes** requis. **Flux reçu** confirme la connexion. |
| Game Telemetry Actions | Facultatif. **Non communiqué** signifie que le flux ne donne pas l’état de cette option. ItemFab n’envoie aucune action. |
| Game Telemetry Debug Info | Facultatif. **Détecté** indique la présence du champ de débogage dans la dernière trame. **Non reçu** indique son absence dans le flux actif. |

4. Cliquez sur **Game Telemetry Passphrase** et collez la phrase dans ItemFab. N’utilisez jamais votre mot de passe RSI ou ItemFab. Si la phrase figure sur une capture partagée, utilisez **New Game Telemetry Passphrase → Regenerate** et remplacez-la dans ItemFab.
5. Pour retrouver la phrase au prochain démarrage, cochez la case d’enregistrement dans le trousseau puis cliquez sur **Activer**. Vérifiez la mention **Phrase enregistrée**. La case seule ne valide pas le formulaire.
6. Laissez ItemFab ouvert et passez une fois sur Star Citizen pour détecter la fenêtre. Si vous avez choisi une session temporaire, vous pouvez encore ouvrir **Connexion → Enregistrer dans le trousseau** sans ressaisir la phrase.

Privilégiez le mode fenêtré sans bordure sous Windows. Linux nécessite X11 ou XWayland. Wayland natif est incompatible.

## Activer ou désactiver le HUD

- **HUD** active ou désactive le suivi. À la première utilisation, ce bouton ouvre la configuration. Ensuite, il fonctionne en un clic, même avec une phrase conservée pour la session.
- La **flèche à droite de HUD** ouvre les réglages. **Terminé**, la croix et **Échap** ferment uniquement les réglages. Le suivi continue lorsque vous revenez dans ItemFab si la fenêtre de jeu détectée reste visible.
- **Arrêter** suspend le suivi sans effacer la phrase. Si elle est enregistrée, le suivi restera désactivé au prochain démarrage jusqu’à votre prochain clic sur **HUD**.
- Dans le menu principal et le menu de pause, **HUD en pause dans les menus** remplace les détails de quête. Le suivi reprend automatiquement en jeu. Le chargement ou l’absence de personnage masquent le panneau.
- Le HUD s’efface si le jeu est réduit ou si une autre application passe au premier plan. Repassez sur Star Citizen pour retrouver le suivi.

## Activer le mode souris

Les valeurs par défaut sont maintenant **F8** et **F9**. À la première ouverture de cette version, les anciennes valeurs **Ctrl + F8** et **Ctrl + F9** sont remplacées. Les autres touches personnalisées gardent la priorité. Les combinaisons avec Ctrl restent disponibles dans les réglages.

1. Une fois en jeu avec le suivi actif, appuyez sur **F8**. Sous Linux, relâchez la touche pour activer le panneau. Le pointeur apparaît sur sa barre de titre. Vous pouvez choisir les sections de **Quête**, ouvrir **Star Map**, saisir un lieu ou gérer le **Planificateur**. Le panneau reçoit le clavier pendant ce temps. Le jeu peut continuer à tourner en arrière-plan.
2. Les cartes aussi acceptent la souris. Faites défiler chaque liste avec la molette ou sa barre de défilement. Le champ **Filtrer** limite uniquement la liste correspondante. Le filtre reste visible sur la fiche quand vous retournez au jeu. Pour le retirer, repassez en mode souris et videz le champ. Si toutes les cartes ne tiennent pas en hauteur, une barre supplémentaire fait défiler l’ensemble. Sur un écran trop étroit pour les commandes et les cartes, les cartes réapparaissent à la fermeture des commandes.
3. Appuyez à nouveau sur le raccourci, utilisez **Échap**, la croix ou **Retour au jeu** pour rendre la main au jeu. Passer sur une autre application ferme le panneau sans lui reprendre le focus. Le suivi reste activé.
4. Pour changer la touche, ouvrez **ItemFab → flèche à droite de HUD → Affichage → Souris et édition → Modifier**. Appuyez sur **F1** à **F12**, **Inser**, **Début**, **Fin**, **Page précédente**, **Page suivante**, **Pause** ou **Arrêt défil**. Vous pouvez ajouter des modificateurs. Pour une lettre ou un chiffre, ajoutez **Ctrl** ou **Alt**. **Échap** annule la saisie.
5. Choisissez une combinaison libre dans le jeu et dans votre environnement de bureau. Un avertissement signale un conflit détecté par le système. Le raccourci est réservé quand le suivi est actif au premier plan en jeu ou quand les commandes du HUD sont ouvertes. Dans les menus du jeu, le suivi reste en pause.

Le bouton **Modifier dans le HUD** dans **Affichage** donne aussi accès aux commandes. Sans partie active, il ouvre un aperçu modifiable avec des données d’exemple, même sans phrase de passe. **Retour à ItemFab** ferme cet aperçu. Le placement et l’opacité se règlent toujours dans ItemFab.

## Suivre une fabrication ou une collecte personnelle

1. Ouvrez **F8 → Planificateur → File → Ajouter un plan**. Recherchez le blueprint par son nom ou son fabricant. **Mes plans** limite les résultats aux plans possédés dans ItemFab.
2. Choisissez de 1 à 99 exemplaires, vérifiez les matériaux et laissez **Suivre cette fabrication dans le HUD** coché. Validez avec **Ajouter à la file**. **Échap** rend la main au jeu.
3. Dans **Matériaux**, utilisez **−** et **+**, saisissez une quantité ou cochez une ligne. Le pas est de 0,01 SCU ou d’un objet. Ouvrez un matériau pour voir ses sources, le mode de collecte et la qualité minimale. **Ajouter une ressource** permet une collecte libre sans recette.
4. Dans **File**, changez l’ordre, la quantité ou les qualités, vérifiez les statistiques, cochez **Fait** ou retirez une fabrication après confirmation. **Fait** conserve les besoins et ne crédite aucun objet.
5. Dans **Tâches**, créez une tâche libre ou liée à une mission de blueprint. Vous pouvez aussi consulter vos notes, écrire une consigne ou cocher des lignes Markdown comme `- [ ] Récupérer le fer`. Une note épinglée affiche son titre et au plus la prochaine ligne à faire.

**Suivre** remplace l’objectif actif sans enlever les autres de la file. Le bouton de cible dans le planificateur d’ItemFab permet aussi d’épingler une fabrication, un matériau, une tâche ou une note. **Ouvrir dans ItemFab** ramène à la sélection épinglée pour les opérations plus longues et l’export Markdown. La fiche de cet objectif reste prioritaire si le contrat ou la Star Map manquent de place.

La progression est la moyenne des pourcentages par matériau, plafonnés à 100 % chacun. Le stock global est réparti dans l’ordre de la file, puis affecté aux besoins manuels. Si une modification risque de changer les réservations d’une autre fabrication, passez à **File entière**. Les unités mixtes ne sont ni additionnées à l’écran ni converties. Les quantités collectées sont déclarées manuellement. Les lieux suggérés sont des sources possibles.

Les options **Afficher le planificateur dans le HUD**, **Afficher la prochaine tâche** et **Suggérer des lieux de collecte** sont indépendantes du suivi de contrat. La file, les tâches et la collecte utilisent le planificateur habituel, y compris sa synchronisation de compte si vous êtes connecté. Les notes, l’ordre, les marques **Fait** et les préférences d’affichage restent sur cet appareil. Les changements validés dans l’éditeur, même hors partie, mettent à jour le vrai planificateur. Le HUD passif ne reçoit que le résumé épinglé et les informations nécessaires aux autres fiches.

## Replier le HUD pendant une interaction

**F9** replie les fiches vers le bord de l’écran. La languette reprend les symboles StarDeck des cartes visibles, dans le même ordre. Les caisses représentent le planificateur, la cible le contrat et le globe la Star Map. Le contenu se met à jour même pendant le repli. La transition respecte la préférence système de réduction des animations quand le moteur d’affichage la transmet.

- Appuyez à nouveau sur **F9** pour retrouver les fiches à leur emplacement. Vous pouvez aussi activer le mode souris avec **F8** et cliquer sur un symbole de la languette pour déplier l’ensemble. Les commandes restent ouvertes. En jeu, hors mode souris, les clics traversent la languette.
- Avec un préréglage, la languette rejoint le bord gauche ou droit. Après un déplacement libre, elle rejoint le bord le plus proche de votre point de placement, y compris en haut et en bas. Le suivi continue et la position enregistrée reste intacte.
- Pour changer cette touche, ouvrez **HUD → Affichage → Replier / déplier le HUD → Modifier** dans ItemFab. Les deux raccourcis doivent être différents. **Rétablir les touches** rétablit les deux valeurs par défaut.
- Le repli automatique fonctionne sur tous les profils. Aucun réglage à cocher. Le mode souris suspend la détection et conserve l’état déplié ou replié à l’ouverture. La grille de placement affiche temporairement la fiche complète. Le menu de pause du jeu garde son propre indicateur.
- Si une interface est déjà ouverte au démarrage ou au retour d’un Alt-Tab, ItemFab attend au moins 1,2 seconde de curseur libre. La commande **Interaction** maintenue empêche le repli. Après relâchement, il faut au moins 600 ms de curseur visible pour déclencher le repli. Les clics dans un kiosque ne le déplient pas. Deux observations du curseur masqué le restaurent.
- Sous **Linux X11 ou XWayland**, le maintien de n’importe quelle touche clavier ou d’un bouton de souris X11 de 1 à 5 suspend la transition. Cela couvre les réaffectations clavier sans connaître la touche choisie et peut retarder le repli si vous maintenez une autre touche.
- Sous **Windows**, réglez **Touche Interaction maintenue en jeu** dans **F8 → Quête** si vous avez remplacé **F**. ItemFab vérifie uniquement l’état de cette touche pendant la transition.
- **F9** reste prioritaire. Si vous redépliez la fiche pendant le repli automatique, elle reste visible jusqu’au prochain cycle du curseur. Un repli manuel reste en place jusqu’à la prochaine commande ou l’arrêt du suivi.

Le HUD surveille aussi les nouveaux événements d’inventaire du journal local pendant le suivi. Les marqueurs `Show Location Inventory` et `Close Inventory Grid` complètent la détection du curseur aux bornes de stockage. Le signal expire après 90 secondes en l’absence de fermeture. Les simples requêtes d’inventaire sont ignorées. La lecture commence en fin de fichier. Aucune ligne du journal n’est enregistrée ou transmise.

### Limites de la détection

Dans le [protocole CIG](https://github.com/cig-oss/sc-stardeck-plugin/blob/8e7c47f9f8834e31eb4363d9aff0d7fbd1ffc78b/crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/types.proto#L690-L701), `menu_open` décrit la pause. La [liste des commandes StarDeck](https://github.com/cig-oss/sc-stardeck-plugin/blob/8e7c47f9f8834e31eb4363d9aff0d7fbd1ffc78b/actions.toml#L23-L45) permet de déclencher des actions comme l’inventaire. Elle ne confirme pas si une interface reste ouverte. ItemFab n’envoie aucune de ces actions.

La détection repose sur un indice local pendant que le jeu est au premier plan. Windows expose la [visibilité du curseur](https://learn.microsoft.com/en-us/windows/win32/api/winuser/ns-winuser-cursorinfo). Sous Linux, [XFixes](https://www.x.org/releases/X11R7.7/doc/fixesproto/fixesproto.txt) permet de vérifier si le pointeur est transparent, comme le fait [Wine en mode X11](https://github.com/wine-mirror/wine/blob/master/dlls/winex11.drv/mouse.c#L169-L202) avec un curseur vide. Le test sous X11 réduit l’état instantané des touches et boutons à une information binaire. Aucune frappe, position du pointeur ou image de la partie n’est enregistrée.

Une interface dessinant son propre pointeur, un curseur système toujours visible ou un compositeur incompatible peuvent empêcher la détection. La [télémétrie de session](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/api/sc-game-telemetry-v1/messages/gameframe/) et [l’état du personnage](https://developers.robertsspaceindustries.com/sc/sdk/5.0.0/api/sc-game-telemetry-v1/messages/actorstate/) ne distinguent pas un kiosque du mode Interaction. Une commande à bascule, une manette ou un curseur qui persiste après le relâchement peuvent déclencher le repli. Dans ces cas, utilisez **F9** pour reprendre la main.

## Choisir l’écran et placer le HUD

1. Revenez dans ItemFab avec **Alt+Tab**, ouvrez la **flèche à droite de HUD → Affichage** et consultez **Écran du HUD**. Le nombre d’écrans détectés figure entre parenthèses.
2. **Auto · Fenêtre de jeu** suit les proportions de la fenêtre de Star Citizen. Avant détection, la grille utilise l’écran d’ItemFab. Choisissez un écran dans la liste pour placer le HUD sur toute la surface de cet écran, y compris si le jeu est sur un autre moniteur. La grille s’adapte immédiatement.
3. Faites glisser le rectangle ou cliquez dans la grille pour le centrer. Les flèches déplacent le HUD d’un pixel et **Maj + flèche** de dix pixels. X et Y indiquent la position du coin supérieur gauche par rapport à la surface choisie. Les deux boutons de position rétablissent les marges des coins supérieurs.
4. Réglez l’opacité du bloc de **20 à 100 %**. Les modifications s’appliquent en direct et sont conservées sur cet appareil. Si la taille du bloc ou la résolution change, le HUD conserve sa position relative dans l’espace disponible.
5. Cliquez sur **Terminé**. **Réinitialiser l’affichage** remet l’écran en mode automatique et rétablit la position et l’opacité par défaut sans changer le contenu, le raccourci ou le suivi.

Si l’écran choisi est débranché, le mode automatique prend le relais. ItemFab conserve votre choix et le rétablit lorsque l’écran est à nouveau détecté. Pour deux écrans portant le même nom, vérifiez l’ordre après un changement de disposition.

Le HUD laisse passer les clics et s’estompe brièvement sous le pointeur quand ItemFab est au premier plan. Dans les commandes du HUD, onglet **Quête**, décochez **Afficher le HUD pendant le placement dans ItemFab** pour travailler uniquement sur la grille. Le HUD redevient visible dès que vous fermez les réglages. Pendant le suivi, **Aperçu · 12 s** affiche des données de démonstration et la fermeture du dialogue rétablit immédiatement le contrat réel.

## Choisir les informations

Ouvrez les commandes du HUD avec votre raccourci puis sélectionnez **Quête**. Les réglages de contenu sont conservés sur cet appareil. **Réinitialiser le contenu** rétablit les réglages de quête et de Star Map, détache le lieu et réactive l’affichage pendant le placement. Le raccourci, la position et l’opacité sont conservés.

- **Tout**, **Plans seuls** et **Ressources seules** permettent de choisir rapidement les sections. Les quatre cases composent une vue personnalisée avec au moins une section visible.
- **Plans possibles** et **Ressources sur le lieu de quête** ont chacun un nombre de lignes visible de 1 à 12. L’ancienne option de liste entière devient 12 lignes. La largeur reste limitée à 360 pixels logiques et les listes ne changent plus de page. Le défilement et le filtre restent en mémoire pendant le repli et les mises à jour du même contenu. Ils sont temporaires et ne sont pas enregistrés sur disque.

## Distinguer l’objectif et la position actuelle

Dans **F8 → Quête**, cochez **Ressources sur le lieu de quête**. La carte Contrat suivi se limite à la mission, ses récompenses et ses lieux. Les besoins déjà listés par le planificateur sont écartés de la liste de minerais du contrat. Pour les ressources autour du joueur, sélectionnez **F8 → Star Map → Cible ou ici** et détachez tout lieu épinglé. Une source recensée sur une lune ne garantit aucun gisement sur le site précis.

- **Lieu de quête** correspond à un lieu nommé dans [l’objectif en cours](https://github.com/cig-oss/starcitizen-sdk/blob/sc-5.0.4/crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/types.proto#L543-L565). Un avant-poste peut renvoyer à la lune dont les ressources sont connues. Le nom affiché est celui de la zone de minage.
- Le jeu transmet le texte de l’objectif sans identifiant de lieu. Le repérage utilise les noms du catalogue anglais, avec des formulations en français, anglais et allemand. Une traduction ou une formulation inconnue peut empêcher la reconnaissance.
- **Zone du contrat** est un complément pour les destinations fixes vérifiées dans les données du jeu lorsque le texte ne donne aucun lieu. Cette zone peut différer de l’étape actuelle. Quand plusieurs lieux restent possibles, le HUD indique l’ambiguïté. La cible quantique et les zones où le contrat est proposé ne déterminent jamais le lieu de quête.

## Consulter la Star Map

1. Ouvrez les commandes du HUD avec votre raccourci et sélectionnez **Star Map**. Le mode **Cible** affiche une fiche pendant l’alignement ou le voyage vers une [destination quantique nommée](https://github.com/cig-oss/starcitizen-sdk/blob/sc-5.0.4/crates/sc-telemetry-proto/proto/sc/game/telemetry/v1/types.proto#L477-L508). Un simple clic sur la carte du jeu n’est pas signalé par le SDK.
2. **Lire aussi les nouveaux itinéraires dans Game.log si disponibles** peut afficher la fiche dès le calcul d’une route. ItemFab recherche localement les [événements de navigation décrits par GameGlass](https://gameglass.gg/games/star-citizen/data) dans les nouvelles lignes du jeu actif. Leur émission dépend de la version. Le suivi commence en fin de fichier et ne conserve aucun texte du journal. L’identifiant temporaire est effacé au plus tard après 90 secondes, dès la prise de relais de la cible quantique, à la perte de la session ou au passage dans les menus.
3. **Cible ou ici**, activé par défaut sur les nouveaux profils, affiche le lieu actuel en l’absence de cible ou d’itinéraire. Les choix déjà enregistrés restent prioritaires. **Désactivée** masque la fiche et arrête la lecture des itinéraires. Pour consulter un lieu indépendamment du jeu, recherchez son nom, puis cliquez dessus. Le lieu épinglé est prioritaire jusqu’à **Détacher** ou à la fermeture d’ItemFab. **Aperçu · 12 s** permet de le consulter sans session de jeu.
4. Choisissez **Missions**, **Plans** et **Ressources**, puis de 1 à 6 lignes par liste. La fiche passive réserve une ligne à chaque donneur avec les types connus, par exemple « Livraison » ou « Mercenariat ». Le nom du donneur est prioritaire si la ligne est trop longue. **Masquer la quête quand la fiche du lieu est visible** rend toute la place à cette fiche. La quête revient dès que la fiche disparaît.
5. Les missions **Local** ont une condition géographique directe. Les missions **Zone** sont proposées dans un ensemble de lieux qui inclut la zone indiquée. Il s’agit d’offres potentielles soumises notamment à la progression et à la réputation. Les types proviennent des catégories de contrat du jeu. Sans catégorie exploitable, seul le donneur est affiché. Les plans sont les récompenses possibles de ces missions et les ressources indiquent les méthodes de minage connues.
6. Décochez **Inclure les missions de zone et leurs plans** pour vous limiter aux conditions directes. Avec un lieu épinglé, ouvrez **Voir les récompenses et ressources** et saisissez le nom d’un plan, d’un employeur, d’un type ou d’une mission. Cette liste permet de retrouver les contrats associés à un plan et de filtrer les ressources du lieu.
7. Si un lieu ne comporte aucune donnée, **Afficher la zone si le lieu n’a aucune donnée** permet de consulter son secteur parent. Si les missions sont locales mais que les ressources proviennent de la zone parente, son nom s’affiche à côté des minerais. La fiche signale le périmètre des missions par **Données de la zone uniquement** et son nom. Décochez cette option pour limiter la recherche au lieu exact. Un compteur à zéro indique l’absence de données répertoriées.

## Comprendre les indications

Le jeu détecté doit correspondre à l’index embarqué (**LIVE 13468618**) et le planificateur doit utiliser le même canal. Si la version ou un identifiant manque, le HUD garde les données du jeu sans deviner le contrat d’après son titre.

- **Reste à collecter** — La carte Planificateur utilise les besoins de l’objectif épinglé. Quand les versions correspondent et que les suggestions sont activées, les sources sont classées en privilégiant la zone actuelle puis la cible quantique et les autres sites connus. Aucun gisement n’est garanti.
- **Contrat** — Selon la mission, le HUD indique un guide, les seuils de réputation et les gains en cas de succès. La projection utilise le score connu dans ItemFab uniquement si les versions correspondent. Sinon, seul le gain potentiel ou le seuil est affiché. Le pourcentage concerne le tirage du lot, sans garantie d’un plan particulier.

Le HUD n’envoie aucune commande de jeu et ne valide ni mission, ni stock, ni réputation.

## Données locales et arrêt

Le [service de télémétrie](https://github.com/cig-oss/starcitizen-sdk/blob/sc-5.0.4/docs/telemetry-service.md) utilise une connexion locale non chiffrée sur `127.0.0.1:2942`. Gardez le port par défaut. Les données de télémétrie restent en mémoire sur votre ordinateur, sans historique, synchronisation de compte ou envoi à un service d’analyse.

Par défaut, ItemFab garde la phrase en mémoire jusqu’à sa fermeture. La reprise automatique utilise le trousseau du système. Sous Linux, un service Secret Service tel que le trousseau GNOME doit être accessible et déverrouillé. ItemFab relit la phrase après écriture avant de confirmer l’enregistrement. La phrase enregistrée ne s’affiche jamais dans le champ de saisie.

Pour supprimer la phrase, ouvrez **Connexion** et utilisez **Arrêter et oublier** ou **Oublier la phrase**. En cas de rejet, recopiez la phrase actuelle. Si elle a été divulguée, utilisez **Regenerate** dans le jeu avant de la remplacer.

Pour l’assistance et la confidentialité, contactez [@ThSamon](https://x.com/ThSamon). Ne publiez jamais votre phrase secrète.

## Icônes StarDeck

Les repères de quête, de carte, de position, de navigation, de fret, de minage, de réglage et de réinitialisation proviennent du [kit StarDeck](https://github.com/cig-oss/sc-stardeck-plugin/tree/8e7c47f9f8834e31eb4363d9aff0d7fbd1ffc78b/tools/sc-icons). Le HUD les affiche hors ligne. Les libellés restent disponibles dans les trois langues.

Les icônes sont © Cloud Imperium Games. La [licence des icônes](https://github.com/cig-oss/sc-stardeck-plugin/blob/8e7c47f9f8834e31eb4363d9aff0d7fbd1ffc78b/tools/sc-icons/LICENSE.md) est consultable dans **Quête → Icônes StarDeck**. Elle réserve cet usage aux applications gratuites liées à Star Citizen ou Squadron 42 et impose de conserver la notice. ItemFab est un projet indépendant, sans affiliation ni approbation de Cloud Imperium Games.

## Mettre à jour l’index hors ligne

Avec Node 24 et les dépendances installées, [actualisez les données de missions](mission-intelligence.md#mise-à-jour-des-données). Dans le dépôt de l’exporteur, conservez les XML, la localisation anglaise et les exports `client-chunks`, `mission-rewards` et `blueprint-ref-index` du même build. Exécutez ces commandes à la racine d’ItemFab.

```sh
node scripts/buildOverlayIndex.mjs ../sc-craft-exporter
node scripts/buildOverlayIndex.mjs ../sc-craft-exporter --check
node --test tests/overlay-catalog.test.mjs tests/mission-snapshots.test.mjs
```

Vérifiez les identifiants de contrats et de lieux sur la nouvelle version, puis versionnez [le catalogue généré](../client/src/overlay/catalog.json). Le HUD utilise cette copie hors ligne.

ItemFab est un projet indépendant sans soutien ni approbation de RSI ou de Cloud Imperium Games. Avant toute intégration ou distribution, consultez la [version du SDK](https://github.com/cig-oss/starcitizen-sdk/blob/sc-5.0.4/SDK_VERSION.md) et les [conditions développeur de RSI](https://github.com/cig-oss/starcitizen-sdk/blob/sc-5.0.4/LICENSE), notamment les sections 1 à 5 sur la distribution, la gratuité, le contrôle du joueur et la confidentialité. Ce guide ne constitue pas un avis juridique.

### LIVE 5.0 — génération et destinations

Pour chaque nouvelle référence LIVE, suivre aussi `docs/world-5.0.md` dans sc-craft-exporter. Après l’import des snapshots de missions, exécuter `node scripts/buildOverlayIndex.mjs ../sc-craft-exporter` puis la même commande avec `--check`. Le générateur exige le dossier de même build `output/<label>-world-final` et crée ensemble `client/src/overlay/catalog.json` et `client/src/data/missionRoutes.json`. Vérifier les variations de volumes et adapter les fixtures à la nouvelle référence après investigation.

Un tableau physique peut proposer des contrats masqués dans le mobiGlas. La présence d’une borne ne garantit aucune offre. Les critères de portée, les variantes de livraison et les conditions du joueur restent distincts. Pour les sites générés, la télémétrie privilégie le GUID d’instance. À défaut, un nom unique du catalogue Starchitect permet de résoudre une cible temporaire. Une cible numérique seule ou un libellé générique répété restent indéterminés.

La carte de quête utilise le texte de l’objectif actif, indépendamment de la navigation et du lieu d’acquisition. Elle conserve le site précis des étapes et rattache le minage au corps parent. Le rôle d’une étape est déduit des verbes et prépositions disponibles et reste générique en l’absence d’indication. Tester les changements d’objectif, l’ambiguïté, la disparition du suivi et le changement de build.
