<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/maxxed-nom-sur-sombre.svg">
    <img src="brand/maxxed-nom-sur-clair.svg" alt="Maxxed" width="360">
  </picture>
</p>

<h3 align="center">Ton abonnement IA, tu en tires combien ?</h3>

<p align="center">Une app gratuite, pour Mac et Windows, qui lit l'usage de tes agents de code, le chiffre au tarif API<br>et te dit combien de fois tu as rentabilisé tes abonnements Claude et ChatGPT.</p>

<p align="center"><a href="https://maxxed.ch"><b>Voir le site</b></a> · <a href="https://maxxed.ch/#film">Voir la vidéo</a> · <a href="#installer">Installer</a> · <a href="#ce-que-lapp-montre">Ce qu'elle montre</a> · <a href="#vie-privée">Vie privée</a> · <a href="#in-english">In English</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/apercu-sombre.webp">
  <img src="docs/images/apercu-clair.webp" alt="L'aperçu de Maxxed sur trente jours : plus de 1 500 $ au tarif API, 118 $ d'abonnements, soit douze fois leur prix, et l'usage jour par jour.">
</picture>

<p align="center"><sub>Toutes les images de cette page viennent de données inventées.</sub></p>

## Installer

Sur Mac, colle cette ligne dans le Terminal :

```bash
curl -fsSL https://raw.githubusercontent.com/KillermyB/maxxed/main/install.sh | bash
```

Sur Windows, colle celle-ci dans PowerShell, sans droits d'administrateur :

```powershell
irm https://raw.githubusercontent.com/KillermyB/maxxed/main/install.ps1 | iex
```

- **Sur Mac**, il te faut macOS 13.5 ou plus récent, Apple Silicon ou Intel. L'app a été essayée sur macOS 15 et 26, pas encore sur macOS 13 et 14.
- **Sur Windows**, il te faut Windows 10 (1809) ou plus récent, ou Windows 11 pour une puce ARM. L'app a été essayée sur Windows 11 ARM, Windows Server 2022 et 2025, en machines de test, pas encore sur un PC personnel : [dis-nous ce que tu vois](https://github.com/KillermyB/maxxed/issues). Son icône est près de l'horloge, parfois parmi les icônes masquées.
- **Tout est dans l'app** (entre 41 et 47 Mo à télécharger). Le script contrôle la somme SHA-256 du fichier et ne demande jamais ton mot de passe.
- **Pour mettre à jour**, clique sur « Installer » quand l'app annonce une nouvelle version : elle télécharge le fichier depuis GitHub, le vérifie, se ferme et se rouvre. Tes données ne bougent pas. Relancer la même ligne marche aussi, et c'est le seul moyen depuis la 1.13 sur Mac. Si ton Mac a déjà Maxxed ailleurs que dans Applications, c'est cette copie qui est mise à jour.

Au premier lancement, Maxxed cherche tes agents et te demande ce que tu paies.

<img src="docs/images/premier-lancement.webp" alt="Le premier lancement : le nombre de sessions trouvées, les agents présents sur ce Mac, puis ceux que Maxxed sait lire aussi." width="640">

<details>
<summary><b>Installer à la main, sans le Terminal</b></summary>
<br>

**Sur Mac**

1. Télécharge le `.zip` de la [dernière version](https://github.com/KillermyB/maxxed/releases/latest) : `arm64` pour une puce Apple, `x64` pour un Mac Intel. Prends bien celui de ta puce : macOS 28 n'ouvrira plus les apps Intel.
2. Ouvre-le, glisse Maxxed dans Applications, puis lance l'app. macOS la bloque : elle n'est pas notarisée par Apple, ce qui demande un compte développeur payant.
3. Va dans Réglages Système > Confidentialité et sécurité et clique sur « Ouvrir quand même ». Le bouton reste environ une heure. Ton mot de passe est demandé une fois.

C'est la [marche à suivre d'Apple](https://support.apple.com/fr-fr/guide/mac-help/mh40617/mac). Un Mac géré par une entreprise peut l'interdire. La ligne `curl` évite ce blocage : contrairement à un navigateur, elle ne marque pas le fichier comme « à contrôler ».

**Sur Windows**

Télécharge l'archive `win-x64` de la [dernière version](https://github.com/KillermyB/maxxed/releases/latest), extrais-la en entier et ouvre `Maxxed.exe`. L'app n'est pas signée : Windows peut afficher un avertissement SmartScreen.

</details>

## Ce que l'app montre

<a href="https://maxxed.ch/#film"><img src="docs/images/film.webp" alt="Voir la vidéo : Maxxed en 30 secondes, de la ligne à copier jusqu'à l'image à partager." width="640"></a>

<sub>La vidéo de 30 secondes, sur le site.</sub>

<img src="docs/images/widget.webp" alt="Le widget de la barre des menus : le coût du jour, les sept derniers jours et les quotas de la semaine." width="300" align="right">

- **Ton multiple.** Ce que ton usage aurait coûté à l'API, divisé par le prix de tes abonnements.
- **Où partent tes tokens.** Par jour, par semaine ou par mois, puis par projet, par modèle et par session. En tête des sessions : la part évitable, les plus chères, la raison de chacune et une astuce pour dépenser moins.
- **Le coût du jour, dans la barre des menus du Mac.** Un clic, ou ⌃⌥T, ouvre le résumé. Tu peux y afficher les tokens, ton quota ou l'icône seule à la place, et ouvrir Maxxed avec le Mac. Sur Windows, le même résumé s'ouvre depuis l'icône près de l'horloge, ou avec Ctrl+Alt+T.
- **Tes quotas de la semaine.** D'après le dernier relevé gardé par l'app Claude et par Codex. Si tu l'actives, Maxxed demande aussi un relevé à Codex ou à Claude Code toutes les 30 minutes ; c'est l'outil qui se connecte, Maxxed ne voit aucun jeton. Celui d'Antigravity se lit sur Mac, si tu l'actives : Maxxed lance alors la commande officielle de Google, sans lire de jeton.
- **Le conseil d'abonnement.** Ta formule est-elle trop grande, trop petite ou la bonne ? Maxxed compare tes semaines de quota à la formule d'en dessous, et attend trois semaines relevées avant de te conseiller plus petit. Pour ChatGPT, il peut dire qu'il te reste de la marge, mais pas qu'une formule plus petite suffirait : OpenAI ne publie pas l'écart de quota entre les siennes.
- **Tes records**, dans l'onglet Analyse. Ta plus longue série, ton meilleur jour, et vingt et un paliers à débloquer, d'Étincelle à Mythe. Chacun a son aura, aux couleurs de tes outils, et se partage d'un clic.
- **Des alertes avant la fin de tes quotas.** Une notification à 80 % et à 95 % de ta semaine, et une autre, plus tôt, si à ton rythme tu tombes à court avant la remise à zéro. Chacune n'arrive qu'une fois par semaine. Pour les couper : Réglages > Abonnements, tuile « Quotas ».
- **Un mode anonyme.** Il masque les noms de tes projets.
- **En français ou en anglais.** À l'installation, l'app prend la langue de ton ordinateur. Tu peux en changer dans Réglages > Général, tuile « Langue ».

<br clear="right">

### Le bilan de ta semaine

Le lundi, une petite carte en bas de la colonne de gauche te prévient que ton bilan est prêt. Un clic l'ouvre : ta semaine en une image animée, avec ce qu'elle aurait coûté au tarif API, ton meilleur jour et combien de fois tes abonnements sont remboursés. Trois dessins tournent d'une semaine à l'autre : Rang, Ville et Carte. « Partager » l'enregistre en vidéo, en GIF ou en image. Pour le revoir, clique sur « semaine », au même endroit.

<img src="docs/images/bilan.webp" alt="Le bilan d'une semaine, dessin Rang, avec des données inventées : 467 $ au tarif API, quinze fois le prix des abonnements, et le lundi comme meilleur jour." width="640">

### Partager ton chiffre

« Partager » fait une vidéo, un GIF ou une image, sur ton ordinateur, avec neuf dessins au choix. L'onglet « Promethee » en a quatre de plus, dans la nuit : Arcades, Balance, Constellation et Aqueduc. « Sablier » et « Focus » s'ajoutent si tu relies [ton compte Promethee](#promethee-si-tu-lutilises). Le bilan de la semaine a les trois siens, et tes records aussi : clique sur un palier atteint. Les vidéos ont un son, composé pour chaque dessin ; décoche « Le son » pour une vidéo muette. Sur Mac, il demande macOS 26 ou plus récent ; avant, la vidéo part sans lui. Les projets y restent toujours anonymes, et tu choisis si les montants se voient. Pour poster une image sur Promethee, choisis-le dans « Où je poste » : l'image laisse la place au bandeau, au pseudo et au rapport qu'il ajoute. Une phrase courte va avec, écrite avec tes chiffres et prête à copier. « Une autre » en propose une nouvelle.

Depuis le résumé, « Partager ma journée » fait la même chose avec ta journée.

<img src="docs/images/partage.gif" alt="Un des dessins à partager : un carré vaut le prix des abonnements, et les carrés s'empilent jusqu'à douze fois ce prix." width="560">

## Les agents lus

| | Agents |
| --- | --- |
| **Vérifiés** sur de vrais journaux | Claude Code et Codex : app, terminal et éditeur |
| **Nouveaux**, essayés sur des journaux inventés | Gemini CLI, OpenCode, Qwen Code, Pi, Antigravity, Copilot CLI, Cline, Roo Code, Kilo Code, Kilo CLI, Goose, Kimi, OpenClaw, Oh My Pi |
| **Nouveaux**, un total par session à une date approchée | Droid, Mistral Vibe, Zed, Hermes |

Rien à brancher : Maxxed trouve seul ceux que tu utilises. Sous Windows, il lit aussi Claude Code et Codex dans WSL, tant que WSL tourne. Il lit leurs journaux sans jamais les modifier et garde sa propre base, donc l'historique reste même si un agent efface le sien. La plupart des nouveaux passent par plusieurs fournisseurs : ils comptent dans les totaux, pas dans la rentabilité d'un abonnement. [Où chacun écrit, et ce qui manque](docs/COUVERTURE-AUTRES.md).

## Ajouter tes projets Claude du cloud

Un projet Claude tourne sur les serveurs d'Anthropic : Maxxed ne peut pas le lire seul. Mais Claude en donne un rapport d'usage, à copier puis à coller.

1. Ouvre ton projet, dans l'onglet « Code » de l'app Claude ou sur claude.ai/code. « Projects » est à gauche, parfois rangé dans « More ». [Voir mes projets](https://claude.ai/code/projects/browse).
2. Clique sur la roue dentée, en haut du projet.
3. Va dans « Usage » et copie le rapport en entier. Il commence par « Project usage report ».
4. Dans Maxxed, clique sur « Ajouter tes projets Claude du cloud » dans l'aperçu, ou va dans Réglages > Données, tuile « Projets Claude dans le cloud », et colle-le. Un rapport par projet, plusieurs à la suite si tu veux.

Dans l'app, un schéma animé montre chaque étape à côté de son texte.

Chaque projet s'ajoute à tes totaux au tarif API, marqué comme estimé. Ses fils lancés sur ce Mac ne comptent pas deux fois. Le rapport n'a pas de dates : dis quand le projet a commencé, et son montant se répartit sur ses jours. Sinon, il ne compte que dans « Tout ». Il ne se met pas à jour seul : le recoller remplace l'ancien.

## Ce qu'il faut savoir

- **Les montants ne sont pas une facture.** C'est ce que le même usage aurait coûté à l'API, au tarif public. Ton abonnement, lui, a un prix fixe.
- **Le cloud de Claude ne laisse rien sur ton ordinateur.** Ses projets s'ajoutent à la main : [voir comment](#ajouter-tes-projets-claude-du-cloud).
- **claude.ai et ChatGPT** ne donnent pas leurs tokens. À partir de leur export officiel, Maxxed en fait une estimation, toujours affichée comme telle.
- **Claude Code et Codex ont été vérifiés sur de vrais journaux.** Les dix-huit autres sont nouveaux : écrits d'après le code publié et essayés sur des journaux inventés, pas encore vérifiés chez quelqu'un. Compare avec `/stats` (Gemini CLI, Qwen Code) ou `opencode stats`, et [ouvre un ticket](https://github.com/KillermyB/maxxed/issues) si ça ne colle pas. [Détails et agents écartés](docs/COUVERTURE-AUTRES.md).
- **Les tarifs sont relevés à la main** sur les pages officielles. Un modèle inconnu s'affiche « sans tarif » et ne compte pas dans le total.

## Vie privée

Tes journaux, ta base et ta photo restent sur ton ordinateur. Pas de compte à créer, pas de mesure d'audience. La page de l'app n'est servie qu'à ton ordinateur, sans mot de passe : une autre session ouverte sur la même machine pourrait la lire.

Au lancement puis une fois par jour, Maxxed lit deux fichiers publics sur GitHub : les tarifs et le numéro de la dernière version. Rien sur toi ni sur ton usage n'est envoyé ; GitHub voit ton adresse IP, comme pour n'importe quelle page. Pour arrêter ces lectures : Réglages > Mises à jour, puis éteins « Vérifier tout seul, une fois par jour ». Ensuite, seul un clic sur « Vérifier les mises à jour » les relance. Une nouvelle version ne se télécharge que si tu cliques sur « Installer ». Les relevés de quota par Codex ou Claude Code sont éteints par défaut. Si tu signales un problème depuis l'app, elle envoie ton texte, ton e-mail si tu le laisses, sa version et celle de ton système.

L'insecte au bas de la colonne sert à écrire un problème ou une idée. Au clic sur « Envoyer », et jamais avant, ton message part par le site de Maxxed avec ton e-mail si tu le laisses, la version de l'app et celle de ton système.

Tes données sont dans `~/Library/Application Support/Maxxed` sur Mac, et dans `%LOCALAPPDATA%\Maxxed` sur Windows.

### Promethee, si tu l'utilises

Tu peux relier Maxxed à ton compte [Promethee](https://www.promethee.io), l'app de focus, pour voir ce que coûte une heure de focus. C'est facultatif : sans ça, aucune requête ne part vers Promethee.

L'onglet « Promethee » réunit le prix de ton heure de focus, jour par jour, puis la journée que tu choisis : tes sessions et les tokens de chaque heure. Le coût de chaque session, le bilan du soir et la liaison sont au même endroit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/promethee-sombre.webp">
  <img src="docs/images/promethee-clair.webp" alt="L'onglet Promethee, avec des données inventées : le prix d'une heure de focus sur trente jours, puis les sessions et les tokens d'une journée, heure par heure." width="760">
</picture>

Pour relier ton compte :

1. Ouvre l'onglet « Promethee ».
2. Clique sur « Relier mon compte » : la page de connexion de Promethee s'ouvre dans ton navigateur.
3. Connecte-toi, accepte, puis reviens dans Maxxed. Tes sessions arrivent toutes seules.

Maxxed lit tes sessions de focus (titre, horaires, durée) et les garde sur ton ordinateur. Il n'écrit rien, sauf si tu actives le bilan : une ligne par jour dans ta note, avec ton temps de focus et des montants, sans titre, et sans nom de projet sauf si tu le demandes. Il lit alors tes notes des trois derniers jours, pour ne pas l'écrire deux fois. « Délier », dans l'onglet Promethee, efface la connexion et les sessions gardées. Tout est décrit dans [docs/PROMETHEE.md](docs/PROMETHEE.md).

Cette liaison n'est pas un produit officiel de Promethee.

## Désinstaller

Sur Windows : Paramètres, Applications, Maxxed. Ton historique reste dans `%LOCALAPPDATA%\Maxxed`, à effacer à la main si tu n'en veux plus.

Sur Mac : quitte Maxxed et mets l'app à la corbeille. Pour effacer aussi l'historique :

```bash
rm -r ~/Library/Application\ Support/Maxxed
```

## Construire soi-même

Avec Node.js 24 ou plus, sans rien d'autre à installer :

```bash
git clone https://github.com/KillermyB/maxxed.git
cd maxxed
node outils/demo.mjs   # trois mois de données inventées ; ouvre l'adresse complète écrite dans le terminal
npm start              # tes journaux ; même chose
npm test
node outils/parcours.mjs # un robot clique partout, sur la démo ; --webkit : dans le moteur de la fenêtre Mac
bash macos/build.sh    # l'app Mac, dans build/Maxxed.app
```

La dernière ligne demande les outils de développement d'Apple (`xcode-select --install`) et télécharge Node.js pour l'inclure. L'app Windows se construit avec `windows/build.ps1`. La page web de Maxxed est dans `site/`.

## Proposer un tarif ou un agent

- **Une idée ou un problème** : écris-le dans l'app, avec l'insecte au bas de la colonne, [sur le site](https://maxxed.ch/#retour), ou [ouvre un ticket](https://github.com/KillermyB/maxxed/issues).
- **Un tarif** : modifie `data/pricing.json`, avec la page officielle dans `source` et la date dans `checkedAt`. Une fois accepté, il arrive chez tout le monde en un jour. Les règles de calcul sont dans [docs/TARIFS.md](docs/TARIFS.md).
- **Un agent** : ajoute un lecteur dans `src/readers/`, puis inscris-le dans `src/readers/index.js`. Le contrat tient en une page, [docs/CONTRAT.md](docs/CONTRAT.md). Dans les tests, n'utilise que des journaux inventés.

## Licence et crédits

Maxxed est sous licence [MIT](LICENSE), par [Killermy](https://github.com/KillermyB). Les polices [Geist](https://github.com/vercel/geist-font) sont sous licence OFL, et l'app contient [Node.js](https://nodejs.org). La lecture du quota Claude reprend la méthode de [Codenotch](https://github.com/vinzdg/codenotch), sous licence MIT. Détails dans [LICENCES-TIERCES.md](LICENCES-TIERCES.md).

Maxxed n'est lié ni à Anthropic, ni à OpenAI, ni à Google.

## In English

**How much do you get out of your AI plan?** There is an [English page](https://maxxed.ch/en) with the details.

Maxxed is a small app for Mac and Windows that counts the tokens your coding agents use (Claude Code and Codex, plus eighteen newer ones tested only on made-up logs) and compares what they would cost at public API prices with what you pay for your Claude and ChatGPT subscriptions. A new install follows your system language, French or English. To change it, open Settings, then General (Réglages, then Général). On Monday, it sums up your week in an animated image you can share. It also notifies you at 80% and 95% of your weekly quota, and sooner if you're about to run out. From your quota readings, it tells you whether your plan is too big, too small or right. For ChatGPT, it can say you have room to spare, but not that a smaller plan would do, because OpenAI doesn't publish the quota gap between its plans.

It reads local logs (on Windows, also those of Claude Code and Codex in WSL while it's running), never changes them, and keeps your data on your computer, unless you choose to link a Promethee account and turn on its daily note. At launch and then once a day, it fetches two public files from GitHub, the price list and the latest version number. The bug icon at the bottom of the side column sends us a problem or an idea: only when you click Send, with your email if you leave it, the app version and your system version. Amounts are an API equivalent, not a bill, and Claude cloud usage has to be pasted in by hand.

Install it with the `curl` line on Mac or the `irm` line on Windows, both [above](#installer). For an installer that speaks English, run `export MAXXED_LANGUE=en` first on Mac, or `$env:MAXXED_LANGUE = 'en'` on Windows. The app then updates itself in one click. It needs macOS 13.5 or later, on Apple silicon or Intel, or Windows 10 (1809) or later. The Windows app isn't signed, and hasn't been tried on a personal PC yet.
