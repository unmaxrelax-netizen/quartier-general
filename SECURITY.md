# Sécurité

## Signaler une faille

N'ouvre pas de ticket public. Utilise l'onglet **Security > Report a vulnerability** du dépôt GitHub.

## Ce qu'il faut savoir

- Les outils de fichiers limitent les chemins au Workspace. Ils ne vérifient pas les liens symboliques.
- Le terminal (désactivé par défaut) filtre le nom de la commande et les caractères spéciaux. **Ce n'est pas un bac à sable** : `node`, `python`, `npm` et `git` peuvent exécuter du code avec tous tes droits.
- Les pages web et les réponses des serveurs MCP sont lues par les agents et peuvent contenir des instructions piégées (injection de prompt). Évite d'activer ensemble le web et le terminal.
- Un serveur MCP local est un programme qui tourne avec tes droits.
- Les dépendances de développement et Electron doivent être mises à jour régulièrement (`npm audit`).

Seule la dernière version est suivie.
