# Historique

Notes de développement des versions alpha, de la plus ancienne à la plus récente. Certaines limites citées ont été levées depuis ; le README fait foi.

## Mise à jour alpha — simultanéité et exploration
- Les tâches d'une mission sont lancées en parallèle avec Promise.all.
- Les écritures du fichier de données sont sérialisées pour éviter les collisions lors des mises à jour concurrentes.
- Campus : déplacement clavier ZQSD ou flèches, zoom avec +/- et sélection d'un bureau avec description.
- La simultanéité effective dépend de la capacité d'Ollama et de la mémoire disponible ; les requêtes locales peuvent ralentir si trop de tâches démarrent ensemble.
- Le campus reste une scène pixel-art isométrique en cours d'enrichissement, pas encore la version finale.
- Les serveurs MCP externes restent à intégrer dans une prochaine étape.

## Alpha 3 — campus Phaser isométrique

Le campus de cette version utilise **Phaser 3** dans le renderer React/Electron. La scène est dessinée en pixel-art directement par le code (plateforme, sols, cloisons, fenêtres, bureaux, écrans, chaises, plantes, café et salle de réunion). Cela permet de tester le moteur et les interactions sans dépendre d'un pack graphique externe.

- ZQSD / WASD / flèches : déplacement du personnage joueur.
- Molette ou boutons +/- : zoom.
- Clic sur une zone de département : sélection et panneau d'information.
- Les personnages agents sont placés dans leur département à partir des données réelles chargées par QG ; l'indicateur vert signale un agent en travail.

**Limites de cette Alpha 3 :** le campus est une première scène Phaser générée par code, pas encore la version finale. Les déplacements du personnage joueur sont libres sur la carte (les collisions et les animations de marche détaillées restent à faire). Les outils Tiled et Aseprite/LibreSprite ne sont pas requis ni encore intégrés dans le pipeline de cette version ; ils pourront servir à l'étape suivante pour éditer la carte et remplacer les éléments provisoires par des sprites dessinés à la main.


## Correctif modèles et appels d'outils
Les agents qui utilisent les outils Ollama sont automatiquement affectés à `qwen3:4b`
lorsqu'ils étaient configurés avec `gemma3:4b`, qui ne prend pas en charge les appels
d'outils. Si Ollama renvoie explicitement l'erreur « does not support tools », QG
bascule l'agent vers `qwen3:4b` puis réessaie l'appel. Le modèle du Directeur reste
configurable séparément dans les paramètres.


## Alpha 4 — fiabilité de l'orchestration locale
- Chaque tâche parallèle dispose de son propre agent et de sa mémoire.
- Les écritures concurrentes sont sérialisées sans réécrire un instantané périmé.
- L'exécution est limitée à deux tâches simultanées pour préserver les ressources locales.
- Une relance réactive les agents et remet les tâches en erreur en attente.
- Les agents basculent de Gemma 3 vers Qwen3 lorsqu'un appel d'outil incompatible est détecté.

Limites : les serveurs MCP externes ne sont pas encore implémentés. Les outils actuels sont le Workspace, la recherche web et le terminal contrôlé. La scène Phaser reste une première carte procédurale ; les sprites dessinés à la main et le niveau de finition visé restent à réaliser.


## Alpha 5 — nouveau campus et serveurs MCP
Cette section remplace les limites décrites plus haut concernant le campus et les connecteurs MCP.

- Campus redessiné (île isométrique, pôles colorés, café, box & pause, salle de réunion). Phaser n'est plus utilisé.
- Les déplacements suivent l'état réel : au travail = à son poste ; tâche finie = imprimante puis café ; disponible = pause de temps en temps. « Voir la démo » montre des agents fictifs.
- Six postes par pôle : les agents actifs puis les plus récents sont affichés.
- Connecteurs > Serveurs MCP : programme local (stdio) ou adresse HTTP. Les secrets sont chiffrés par Windows.
- Pour PixelLab : « Adresse web », URL MCP indiquée sur ton compte PixelLab, puis l'en-tête `Authorization: Bearer ta_clé`. Ne coche que les outils utiles.
- Sprites PixelLab : voir `public/sprites/LISEZMOI.md`.

Non inclus : GLM via colibri (seul Ollama est branché), animations de marche dessinées.


## Alpha 8 — vie de bureau
- Chaque agent a une énergie, un besoin de lien et de détente. C'est une simulation : quand un besoin baisse, il va au café, discute ou fait une pause. Une mission passe toujours avant.
- Les relations montent avec les discussions et les missions réussies à plusieurs (page Agents).
- Les discussions peuvent être écrites par le modèle local et restent dans la mémoire des agents, marquées « non vérifiée ».
- Les agents sont désormais réutilisés d'une mission à l'autre, et lisent les rendus déjà terminés de leurs collègues.


## Alpha 9 — ordres, réunion et fiches

- Un ordre au Directeur devient toujours une mission (seules les salutations et les simples questions restent une conversation).
- Avant de travailler, le Directeur réunit l'équipe en salle de réunion. Les répliques s'affichent dans le chat.
- Pour le code : une tâche Développement puis une relecture, le fichier est enregistré dans le Workspace et sa syntaxe Python est vérifiée. Le programme n'est pas exécuté : teste-le avant de t'y fier.
- Les tâches s'exécutent l'une après l'autre.
- Clic sur un personnage dans la vue d'ensemble : fiche (identité, vie inventée, activité, besoins, travail, opinions, relations).
- Le modèle choisi dans Paramètres s'applique aussi aux agents déjà créés, à leur prochaine mission.


## Alpha 10 — nouvelle carte

- Plan 4 × 3 : salle de réunion et café au centre, allées pavées, lampadaires aux carrefours.
- Parc à droite : grand bassin avec fontaine, mare, cerisiers, sapins, bancs et parterres.
- Le décor extérieur (`public/sprites`) est fait de petites images PNG que tu peux remplacer ; la disposition des pièces est dans `src/renderer/campus/layout.ts`.


## Alpha 11 — refonte de l'open space

Un seul grand plateau en parquet avec baies vitrées, sans cloisons entre les pôles (un tapis de couleur par pôle). Seules la salle de réunion et la direction restent vitrées. Mobilier redessiné : postes avec écrans et fauteuils, bibliothèques, baies serveur, tableaux, comptoir du café, salon avec bornes d’arcade, ping-pong et poufs.
