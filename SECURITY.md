# Sécurité

[In English](#in-english)

## Signaler une faille

N'ouvre pas d'issue publique : écris depuis [le formulaire du site](https://maxxed-app.vercel.app/#retour), ou depuis l'insecte en bas de la colonne de l'app. Dis ce que tu as vu, sur quelle version, et laisse ton e-mail pour avoir une réponse. Seule la dernière version publiée est corrigée.

## Ce que Maxxed ne fait jamais

- Il ne demande ni mot de passe, ni clé d'API, ni commande à coller en dehors des deux lignes d'installation du [README](README.md#installer).
- Il n'est distribué que par [les versions de ce dépôt](https://github.com/KillermyB/maxxed/releases). Un script ou un fichier proposé dans un commentaire, une issue ou un message n'est pas de nous : ne le lance pas.

## Ce qui protège l'app

- Le service local n'écoute que ton ordinateur, et ses données demandent une clé tirée à chaque lancement.
- L'installation et la mise à jour contrôlent la somme SHA-256 de l'archive.
- Les outils de fabrication sont figés à une version précise, et les paquets Windows comparés à leur empreinte.
- Après la 1.19.1, une archive fabriquée par GitHub Actions porte une attestation : elle dit de quel commit de ce dépôt elle sort. Pour la contrôler : `gh attestation verify Maxxed-<version>-arm64.zip --repo KillermyB/maxxed`.

## In English

Please don't open a public issue for a vulnerability. Use [the form on the website](https://maxxed-app.vercel.app/en#retour) or the bug icon in the app, and leave your email if you want an answer. Only the latest release gets fixes.

Maxxed is only distributed through [this repository's releases](https://github.com/KillermyB/maxxed/releases). It never asks for a password or an API key. If a comment, an issue or a message offers you a script or a file, it isn't ours: don't run it.
