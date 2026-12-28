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
  <img src="docs/images/apercu-clair.webp" alt="L'aperçu de Maxxed sur trente jours : 1 574 $ au tarif API, 118 $ d'abonnements, soit douze fois leur prix, et l'usage jour par jour.">
</picture>

<p align="center"><sub>Toutes les images de cette page viennent de données inventées.</sub></p>

## Installer

Colle cette ligne dans le Terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/KillermyB/maxxed/main/install.sh | bash
```

- **Il te faut** un Mac avec macOS 13.5 ou plus récent, Apple Silicon ou Intel. Tout est dans l'app (46 Mo à télécharger).
- **Le script** contrôle la somme SHA-256 du fichier et ne demande jamais ton mot de passe.
- **Pour mettre à jour**, relance la même ligne. Tes données ne bougent pas.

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

<a href="https://maxxed-app.vercel.app/#film"><img src="docs/images/film.webp" alt="Voir la vidéo : Maxxed en 29 secondes, de la ligne à copier jusqu'à l'image à partager." width="640"></a>

<sub>La vidéo de 29 secondes, sur le site.</sub>

<img src="docs/images/widget.webp" alt="Le widget de la barre des menus : le coût du jour, les sept derniers jours et les quotas de la semaine." width="300" align="right">

- **Ton multiple.** Ce que ton usage aurait coûté à l'API, divisé par le prix de tes abonnements.
- **Où partent tes tokens.** Par jour, par projet, par modèle et par session.
- **Le coût du jour, dans la barre des menus.** Un clic, ou ⌃⌥T, ouvre le résumé.
- **Tes quotas de la semaine.** D'après le dernier relevé gardé par l'app Claude et par Codex.
- **Un mode anonyme.** Il masque les noms de tes projets.

<br clear="right">

### Partager ton chiffre

« Partager » fait une vidéo, un GIF ou une image, sur ton Mac, avec cinq dessins au choix. Les projets y restent toujours anonymes, et tu choisis si les montants se voient.

<img src="docs/images/partage.gif" alt="Un des cinq dessins à partager : un carré vaut le prix des abonnements, et les carrés s'empilent jusqu'à douze fois ce prix." width="560">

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

## Ce qu'il faut savoir

- **Les montants ne sont pas une facture.** C'est ce que le même usage aurait coûté à l'API, au tarif public. Ton abonnement, lui, a un prix fixe.
- **Le cloud de Claude ne laisse rien sur ton Mac.** Pour l'ajouter, copie le rapport d'usage de chaque projet et colle-le dans l'app. Il ne se met pas à jour seul.
- **claude.ai et ChatGPT** ne donnent pas leurs tokens. À partir de leur export officiel, Maxxed en fait une estimation, toujours affichée comme telle.
- **Claude Code et Codex ont été vérifiés sur de vrais journaux.** Gemini CLI, OpenCode, Qwen Code et Pi sont nouveaux : écrits d'après le code source de chaque outil, pas encore vérifiés chez quelqu'un. Compare avec `/stats` (Gemini CLI, Qwen Code) ou `opencode stats`, et [ouvre un ticket](https://github.com/KillermyB/maxxed/issues) si ça ne colle pas. [Détails et agents écartés](docs/COUVERTURE-AUTRES.md).
- **Les tarifs sont relevés à la main** sur les pages officielles. Un modèle inconnu s'affiche « sans tarif » et ne compte pas dans le total.

## Vie privée

Tes journaux, ta base et ta photo restent sur ton Mac. Pas de compte à créer, pas de mesure d'audience. La page de l'app n'est servie qu'à ton ordinateur, sans mot de passe : une autre session ouverte sur le même Mac pourrait la lire.

Au lancement puis une fois par jour, Maxxed lit deux fichiers publics sur GitHub : les tarifs et le numéro de la dernière version. Rien sur toi ni sur ton usage n'est envoyé ; GitHub voit ton adresse IP, comme pour n'importe quelle page. Pour arrêter ces lectures : Réglages > Mises à jour, puis éteins « Suivre les tarifs et les nouvelles versions ».

Tes données sont dans `~/Library/Application Support/Maxxed`.

### Prométhée, si tu l'utilises

Tu peux relier Maxxed à ton compte [Prométhée](https://www.promethee.io), l'app de focus, pour voir ce que coûte une heure de focus. C'est facultatif : sans ça, aucune requête ne part vers Prométhée.

Maxxed lit tes sessions de focus (tâche, horaires, durée) et les garde sur ton Mac. Il n'écrit rien, sauf si tu actives le bilan : une ligne par jour dans ta note, avec ton temps de focus et des montants, sans projet ni titre. Il lit alors tes notes des trois derniers jours, pour ne pas l'écrire deux fois. « Délier », dans les réglages, efface la connexion et les sessions gardées. Tout est décrit dans [docs/PROMETHEE.md](docs/PROMETHEE.md).

Ce lien n'est pas un produit officiel de Prométhée.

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

It reads local logs, never changes them, and keeps your data on your Mac, unless you choose to link a Prométhée account and turn on its daily note. At launch and then once a day, it fetches two public files from GitHub, the price list and the latest version number. Amounts are an API equivalent, not a bill, and Claude cloud usage has to be pasted in by hand.

Install or update with the `curl` line [above](#installer). It needs macOS 13.5 or later, on Apple silicon or Intel.
