<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/maxxed-nom-sur-sombre.svg">
    <img src="brand/maxxed-nom-sur-clair.svg" alt="Maxxed" width="360">
  </picture>
</p>

<h3 align="center">Ton abonnement IA, tu en tires combien ?</h3>

<p align="center">Une app Mac gratuite qui lit l'usage de tes agents de code, le chiffre au tarif API<br>et te dit combien de fois tu as rentabilisé tes abonnements Claude et ChatGPT.</p>

<p align="center"><a href="https://maxxed-app.vercel.app"><b>Voir le site</b></a> · <a href="https://maxxed-app.vercel.app/#film">Voir la vidéo</a> · <a href="#installer">Installer</a> · <a href="#ce-que-lapp-montre">Ce qu'elle montre</a> · <a href="#vie-privée">Vie privée</a> · <a href="#in-english">In English</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/apercu-sombre.webp">
  <img src="docs/images/apercu-clair.webp" alt="L'aperçu de Maxxed sur trente jours : 1 566 $ au tarif API, 118 $ d'abonnements, soit douze fois leur prix, et l'usage jour par jour.">
</picture>

<p align="center"><sub>Toutes les images de cette page viennent de données inventées.</sub></p>

## Installer

Colle cette ligne dans le Terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/KillermyB/maxxed/main/install.sh | bash
```

- **Il te faut** un Mac avec macOS 13.5 ou plus récent, Apple Silicon ou Intel. Tout est dans l'app (environ 47 Mo à télécharger). Elle a été essayée sur macOS 15 et 26, pas encore sur macOS 13 et 14.
- **Le script** contrôle la somme SHA-256 du fichier et ne demande jamais ton mot de passe.
- **Pour mettre à jour**, clique sur « Installer » quand l'app annonce une nouvelle version : elle télécharge le fichier depuis GitHub, le vérifie, se ferme et se rouvre. Tes données ne bougent pas. Relancer la même ligne marche aussi, et c'est le seul moyen depuis la 1.13.

Au premier lancement, Maxxed cherche tes agents et te demande ce que tu paies.

<img src="docs/images/premier-lancement.webp" alt="Le premier lancement : le nombre de sessions trouvées, puis la liste des agents présents sur ce Mac." width="640">

<details>
<summary><b>Installer à la main, sans le Terminal</b></summary>
<br>

1. Télécharge le `.zip` de la [dernière version](https://github.com/KillermyB/maxxed/releases/latest) : `arm64` pour une puce Apple, `x64` pour un Mac Intel. Prends bien celui de ta puce : macOS 28 n'ouvrira plus les apps Intel.
2. Ouvre-le, glisse Maxxed dans Applications, puis lance l'app. macOS la bloque : elle n'est pas notarisée par Apple, ce qui demande un compte développeur payant.
3. Va dans Réglages Système > Confidentialité et sécurité et clique sur « Ouvrir quand même ». Le bouton reste environ une heure. Ton mot de passe est demandé une fois.

C'est la [marche à suivre d'Apple](https://support.apple.com/fr-fr/guide/mac-help/mh40617/mac). Un Mac géré par une entreprise peut l'interdire. La ligne `curl` évite ce blocage : contrairement à un navigateur, elle ne marque pas le fichier comme « à contrôler ».

</details>

## Ce que l'app montre

<a href="https://maxxed-app.vercel.app/#film"><img src="docs/images/film.webp" alt="Voir la vidéo : Maxxed en 30 secondes, de la ligne à copier jusqu'à l'image à partager." width="640"></a>

<sub>La vidéo de 30 secondes, sur le site.</sub>

<img src="docs/images/widget.webp" alt="Le widget de la barre des menus : le coût du jour, les sept derniers jours et les quotas de la semaine." width="300" align="right">

- **Ton multiple.** Ce que ton usage aurait coûté à l'API, divisé par le prix de tes abonnements.
- **Où partent tes tokens.** Par jour, par projet, par modèle et par session.
- **Le coût du jour, dans la barre des menus.** Un clic, ou ⌃⌥T, ouvre le résumé. Tu peux y afficher les tokens, ton quota ou l'icône seule à la place, et ouvrir Maxxed avec le Mac.
- **Tes quotas de la semaine.** D'après le dernier relevé gardé par l'app Claude et par Codex.
- **Un mode anonyme.** Il masque les noms de tes projets.

<br clear="right">

### Partager ton chiffre

« Partager » fait une vidéo, un GIF ou une image, sur ton Mac, avec cinq dessins au choix. Un sixième, « Focus », s'ajoute si tu relies [Promethee](#promethee-si-tu-lutilises). Les projets y restent toujours anonymes, et tu choisis si les montants se voient. Une phrase courte va avec, écrite avec tes chiffres et prête à copier. « Une autre » en propose une nouvelle.

Depuis le résumé de la barre des menus, « Partager ma journée » fait la même chose avec ta journée.

<img src="docs/images/partage.gif" alt="Un des dessins à partager : un carré vaut le prix des abonnements, et les carrés s'empilent jusqu'à douze fois ce prix." width="560">

## Les agents lus

| Agent | Journaux sur ton Mac |
| --- | --- |
| Claude Code (app, terminal, éditeur) | `~/.claude/projects` |
| Codex (app, terminal, éditeur) | `~/.codex` |
| Gemini CLI | `~/.gemini/tmp` |
| OpenCode | `~/.local/share/opencode` |
| Qwen Code | `~/.qwen/projects` |
| Pi | `~/.pi/agent/sessions` |

Rien à brancher : Maxxed trouve seul ceux que tu utilises. Il lit leurs journaux sans jamais les modifier et garde sa propre base, donc l'historique reste même si un agent efface le sien. OpenCode, Qwen Code et Pi passent par plusieurs fournisseurs : ils comptent dans les totaux, pas dans la rentabilité d'un abonnement.

## Ajouter tes projets Claude du cloud

Un projet Claude tourne sur les serveurs d'Anthropic : Maxxed ne peut pas le lire seul. Mais Claude en donne un rapport d'usage, à copier puis à coller.

1. Ouvre ton projet, dans l'onglet « Code » de l'app Claude ou sur claude.ai/code. « Projects » est à gauche, parfois rangé dans « More ». [Voir mes projets](https://claude.ai/code/projects/browse).
2. Clique sur la roue dentée, en haut du projet.
3. Va dans « Usage » et copie le rapport en entier. Il commence par « Project usage report ».
4. Dans Maxxed, clique sur « Les ajouter » dans l'aperçu, ou va dans Réglages > Projets Claude dans le cloud, et colle-le. Un rapport par projet, plusieurs à la suite si tu veux.

Dans l'app, un schéma animé montre chaque étape à côté de son texte.

Chaque projet s'ajoute à tes totaux au tarif API, marqué comme estimé. Ses fils lancés sur ce Mac ne comptent pas deux fois. Le rapport n'a pas de dates : un nouveau projet compte dans « Tout », pas dans les 30 derniers jours. Il ne se met pas à jour seul : le recoller remplace l'ancien.

## Ce qu'il faut savoir

- **Les montants ne sont pas une facture.** C'est ce que le même usage aurait coûté à l'API, au tarif public. Ton abonnement, lui, a un prix fixe.
- **Le cloud de Claude ne laisse rien sur ton Mac.** Ses projets s'ajoutent à la main : [voir comment](#ajouter-tes-projets-claude-du-cloud).
- **claude.ai et ChatGPT** ne donnent pas leurs tokens. À partir de leur export officiel, Maxxed en fait une estimation, toujours affichée comme telle.
- **Claude Code et Codex ont été vérifiés sur de vrais journaux.** Gemini CLI, OpenCode, Qwen Code et Pi sont nouveaux : écrits d'après le code source de chaque outil, pas encore vérifiés chez quelqu'un. Compare avec `/stats` (Gemini CLI, Qwen Code) ou `opencode stats`, et [ouvre un ticket](https://github.com/KillermyB/maxxed/issues) si ça ne colle pas. [Détails et agents écartés](docs/COUVERTURE-AUTRES.md).
- **Les tarifs sont relevés à la main** sur les pages officielles. Un modèle inconnu s'affiche « sans tarif » et ne compte pas dans le total.

## Vie privée

Tes journaux, ta base et ta photo restent sur ton Mac. Pas de compte à créer, pas de mesure d'audience. La page de l'app n'est servie qu'à ton ordinateur, sans mot de passe : une autre session ouverte sur le même Mac pourrait la lire.

Au lancement puis une fois par jour, Maxxed lit deux fichiers publics sur GitHub : les tarifs et le numéro de la dernière version. Rien sur toi ni sur ton usage n'est envoyé ; GitHub voit ton adresse IP, comme pour n'importe quelle page. Pour arrêter ces lectures : Réglages > Mises à jour, puis éteins « Vérifier tout seul, une fois par jour ». Ensuite, seul un clic sur « Vérifier les mises à jour » les relance. Une nouvelle version ne se télécharge que si tu cliques sur « Installer ».

Tes données sont dans `~/Library/Application Support/Maxxed`.

### Promethee, si tu l'utilises

Tu peux relier Maxxed à ton compte [Promethee](https://www.promethee.io), l'app de focus, pour voir ce que coûte une heure de focus. C'est facultatif : sans ça, aucune requête ne part vers Promethee.

L'onglet « Promethee » réunit le prix de ton heure de focus, jour par jour, puis la journée que tu choisis : tes sessions et les tokens de chaque heure. Le coût de chaque session, le bilan du soir et la liaison sont au même endroit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/promethee-sombre.webp">
  <img src="docs/images/promethee-clair.webp" alt="L'onglet Promethee, avec des données inventées : 4,63 $ par heure de focus sur trente jours, puis les sessions et les tokens d'une journée, heure par heure." width="760">
</picture>

Pour relier ton compte :

1. Ouvre l'onglet « Promethee ».
2. Clique sur « Relier mon compte » : la page de connexion de Promethee s'ouvre dans ton navigateur.
3. Connecte-toi, accepte, puis reviens dans Maxxed. Tes sessions arrivent toutes seules.

Maxxed lit tes sessions de focus (tâche, horaires, durée) et les garde sur ton Mac. Il n'écrit rien, sauf si tu actives le bilan : une ligne par jour dans ta note, avec ton temps de focus et des montants, sans projet ni titre. Il lit alors tes notes des trois derniers jours, pour ne pas l'écrire deux fois. « Délier », dans l'onglet Promethee, efface la connexion et les sessions gardées. Tout est décrit dans [docs/PROMETHEE.md](docs/PROMETHEE.md).

Cette liaison n'est pas un produit officiel de Promethee.

## Désinstaller

Quitte Maxxed et mets l'app à la corbeille. Pour effacer aussi l'historique :

```bash
rm -r ~/Library/Application\ Support/Maxxed
```

## Construire soi-même

Avec Node.js 24 ou plus, sans rien d'autre à installer :

```bash
git clone https://github.com/KillermyB/maxxed.git
cd maxxed
node outils/demo.mjs   # trois mois de données inventées, sur http://127.0.0.1:4755
npm start              # tes journaux, sur http://127.0.0.1:4747
npm test
bash macos/build.sh    # l'app, dans build/Maxxed.app
```

La dernière ligne demande les outils de développement d'Apple (`xcode-select --install`) et télécharge Node.js pour l'inclure. La page web de Maxxed est dans `site/`.

## Proposer un tarif ou un agent

- **Une idée ou un problème** : écris-le [sur le site](https://maxxed-app.vercel.app/#retour), ou [ouvre un ticket](https://github.com/KillermyB/maxxed/issues).
- **Un tarif** : modifie `data/pricing.json`, avec la page officielle dans `source` et la date dans `checkedAt`. Une fois accepté, il arrive chez tout le monde en un jour. Les règles de calcul sont dans [docs/TARIFS.md](docs/TARIFS.md).
- **Un agent** : ajoute un lecteur dans `src/readers/`, puis inscris-le dans `src/readers/index.js`. Le contrat tient en une page, [docs/CONTRAT.md](docs/CONTRAT.md). Dans les tests, n'utilise que des journaux inventés.

## Licence et crédits

Maxxed est sous licence [MIT](LICENSE), par [Killermy](https://github.com/KillermyB). Les polices [Geist](https://github.com/vercel/geist-font) sont sous licence OFL, et l'app contient [Node.js](https://nodejs.org). La lecture du quota Claude reprend la méthode de [Codenotch](https://github.com/vinzdg/codenotch), sous licence MIT. Détails dans [LICENCES-TIERCES.md](LICENCES-TIERCES.md).

Maxxed n'est lié ni à Anthropic, ni à OpenAI, ni à Google.

## In English

**How much do you get out of your AI plan?** There is an [English page](https://maxxed-app.vercel.app/en) with the details.

Maxxed is a small Mac app that counts the tokens your coding agents use (Claude Code, Codex, Gemini CLI, OpenCode, Qwen Code and Pi) and compares what they would cost at public API prices with what you pay for your Claude and ChatGPT subscriptions. The interface is in French.

It reads local logs, never changes them, and keeps your data on your Mac, unless you choose to link a Promethee account and turn on its daily note. At launch and then once a day, it fetches two public files from GitHub, the price list and the latest version number. Amounts are an API equivalent, not a bill, and Claude cloud usage has to be pasted in by hand.

Install it with the `curl` line [above](#installer). From 1.14 on, the app updates itself in one click. It needs macOS 13.5 or later, on Apple silicon or Intel.
