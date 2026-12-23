# Quartier Général

Un campus local en pixel art pour piloter une équipe d'agents IA qui tournent sur ton PC, avec [Ollama](https://ollama.com).

*A local, pixel-art headquarters to run a team of AI agents on your own machine with Ollama (Electron + React, UI in French).*

![Le campus en mode démo](docs/apercu.png)

> **Version alpha.** Des bugs sont probables. Relis ce que les agents produisent avant de t'y fier.

## Ce que ça fait

- Tu donnes un ordre au Directeur : il le découpe en tâches, réunit l'équipe, puis les agents les exécutent l'une après l'autre.
- Neuf départements, des agents réutilisés d'une mission à l'autre, avec une mémoire locale.
- Outils : fichiers dans un dossier dédié, recherche web DuckDuckGo, terminal de développement (désactivé par défaut).
- Serveurs [MCP](https://modelcontextprotocol.io) (programme local ou adresse HTTP), avec choix des outils autorisés.
- Vie de bureau : besoins, discussions, relations. Le bouton « Voir la démo » la montre avec des agents fictifs.

## Installation (Windows)

Il faut [Node.js](https://nodejs.org) 22 LTS, [Ollama](https://ollama.com/download) et au moins un modèle compatible avec les appels d'outils :

```powershell
ollama pull qwen3:4b
git clone https://github.com/relaxunmax/quartier-general.git
cd quartier-general
.\start.bat
```

Ou à la main : `npm.cmd ci` puis `npm.cmd run dev`. Pour créer un installateur : `npm.cmd run dist:win`.

macOS et Linux ne sont pas testés.

## Données et réseau

| Quoi | Où |
|---|---|
| Fichiers produits par les agents | `Documents\QuartierGeneral-Workspace` |
| Missions, agents, mémoires, réglages | dossier `userData` d'Electron |
| Secrets MCP | chiffrés par le système (DPAPI sous Windows) |

Les modèles tournent en local et aucun compte n'est demandé. Des données sortent du PC quand la recherche web est activée (elle l'est par défaut) ou quand tu ajoutes des serveurs MCP.

## Sécurité

Le terminal, une fois activé, **n'est pas un bac à sable** : un script Node ou Python lancé par un agent a tes droits. Lis [SECURITY.md](SECURITY.md) avant de l'activer.

## Limites connues

- Gmail, Calendar et l'API GitHub ne sont pas intégrés (sauf via un serveur MCP de ton choix).
- La recherche web lit la page HTML de DuckDuckGo : elle peut cesser de fonctionner.
- La qualité des plans et des rendus dépend du modèle local.
- Les personnages n'ont pas d'animation de marche.

## Structure

```
src/main/            processus Electron : orchestration, outils, MCP
src/renderer/        interface React
src/renderer/campus/ moteur et plan du campus (canvas)
public/sprites/      images remplaçables
```

## Contribuer

Voir [CONTRIBUTING.md](CONTRIBUTING.md). L'historique des versions est dans [CHANGELOG.md](CHANGELOG.md).

## Licence

[MIT](LICENSE)
