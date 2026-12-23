# Sprites

Le personnage (8 couleurs) et la plante viennent de SpriteForge (projet « Quartier General »).

Pour en ajouter, dépose les PNG à fond transparent dans ce dossier et déclare-les dans `manifest.json` :

    { "person-0": "dev.png", "plant": "plante.png", "tree": "arbre.png", "coffee": "cafe.png", "printer": "imprimante.png" }

Clés reconnues : `person-0` à `person-7`, `plant`, `tree`, `coffee`, `printer`.
Toute clé absente garde le dessin intégré. Les sprites sont fixes (pas de cycle de marche pour l'instant).

Tailles conseillées : personnage 32×32, plante 24×24, arbre 48×48, machines 32×32. Le bas de l'image est posé au sol.
