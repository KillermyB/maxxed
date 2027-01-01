/* Les versions de l'app, la plus récente en premier. Pour en ajouter une : un bloc en haut de la liste, puis `node site/build-nouveautes.mjs`.
   titre : ce qui change pour la personne, en quelques mots. points : quatre lignes au plus, **gras** sur le premier mot si besoin, [texte](https:…) pour un lien.
   Une petite version (1.18.1) n'a pas son bloc : une ligne « **1.18.1** : … » dans celui de la version précédente.
   visuel (facultatif) : { genre: "capture", nom } prend assets/versions/<nom>-clair.webp et <nom>-sombre.webp, et sur la page anglaise <nom>-en-clair.webp et <nom>-en-sombre.webp s'ils existent ;
   { genre: "compare", nom, avant, apres } prend <nom>-avant.webp et <nom>-apres.webp ; { genre: "dessins", ids } reprend les vidéos de la galerie ;
   « ia » et « maj » sont dessinés dans la page. date : celle de la publication sur GitHub, en temps universel. */
export const versions = [
  {
    v: "1.23.0", date: "2027-01-01T16:37:37Z",
    visuel: { genre: "capture", nom: "1.23.0" },
    fr: { titre: "Tes projets dans ton bilan Promethee", points: [
      "**Le nom des projets** : le bilan ajouté à ta note Promethee peut nommer ceux du jour. Dans l’onglet Promethee, active « Avec le nom des projets », sous « Ajouter un bilan à ma note du jour ».",
      "**Cinq au plus** : du plus cher au moins cher, sous les noms que tu leur as donnés dans Maxxed. Les autres sont comptés.",
      "**Coupé au départ** : sans ce choix, aucun nom de projet n’est envoyé. Le texte exact s’affiche juste en dessous. Si d’autres voient ta note, ils verront aussi ces noms.",
    ] },
    en: { titre: "Your projects in your Promethee summary", points: [
      "**Project names**: the summary added to your Promethee note can name the day’s projects. In the Promethee tab, turn on “With project names”, under “Add a summary to my daily note”.",
      "**Five at most**: starting with the most expensive, under the names you gave them in Maxxed. The others are counted.",
      "**Off to begin with**: unless you turn it on, no project name is sent. The exact text shows just below. If others can see your note, they’ll see these names too.",
    ] },
  },
  {
    v: "1.22.0", date: "2026-12-29T00:56:56Z",
    visuel: { genre: "capture", nom: "1.22.0" },
    fr: { titre: "Tes vidéos ont du son", points: [
      "**Un son par carte** : Maxxed le compose et le cale sur l’animation. Les pièces tombent, le compteur monte, un accord se pose avec le nombre.",
      "**Écouter avant d’enregistrer** : clique sur le haut-parleur sous l’aperçu. Rien ne se joue sans ce clic.",
      "**Sans son** : décoche « Le son », et la vidéo part muette. Le GIF et l’image ne changent pas.",
      "**Sur Mac** : écrire le son demande macOS 26 ou plus récent. Avant, la vidéo part muette, et la fenêtre te le dit.",
    ] },
    en: { titre: "Your videos have sound", points: [
      "**A sound for each card**: Maxxed composes it and times it to the animation. Coins drop, the counter climbs, a chord lands with the number.",
      "**Listen before you save**: click the speaker under the preview. Nothing plays without that click.",
      "**No sound**: untick “Sound”, and the video goes out silent. GIFs and images don’t change.",
      "**On a Mac**: writing sound needs macOS 26 or later. On older versions the video goes out silent, and the window tells you.",
    ] },
  },
  {
    v: "1.21.0", date: "2026-12-28T17:29:26Z",
    visuel: { genre: "dessins", ids: ["sablier", "constellation", "multiple"] },
    fr: { titre: "Des cartes prêtes pour Promethee", points: [
      "**Où je poste** : choisis Promethee, et l’image laisse libres le bandeau, le pseudo et le rapport qu’il ajoute. L’aperçu te montre où ils se posent.",
      "**Des films qui racontent** : le sablier se retourne, la balance penche, une étincelle allume l’aqueduc. Plus aucun dessin ne se fige à mi-parcours.",
      "**1080p** : la vidéo large sort en 1920 × 1080, quand l’ordinateur le permet.",
      "**Plus solide** : la lecture de tes journaux, la mise à jour et le signalement tiennent mieux face à l’imprévu.",
      "**1.21.1** : des chiffres plus justes sur « Tout » et sur un mois incomplet, une app qui reste légère toute la journée, et une vingtaine de petits défauts d’affichage en moins. Sous Windows, une fenêtre agrandie se rouvre agrandie, et l’app dit pourquoi un fichier ne s’enregistre pas.",
      "**1.21.2** : avec un gros historique, les premiers chiffres arrivent plus vite au lancement. Dans Partager, le thème Promethee ne fige presque plus la fenêtre. Et ta base est contrôlée en entier avant de remplacer sa copie de secours.",
      "**1.21.3** : « Où je poste » ne se montre plus que pour une image. Promethee n’ajoute rien aux vidéos, donc une vidéo ou un GIF garde toujours sa carte entière. Sous Windows, quitter Maxxed ferme la fenêtre tout de suite.",
      "**1.21.4** : sur les cartes à partager, le chiffre part de zéro et monte avec l’animation. Les vidéos et les GIF commencent au début, sans montrer le résultat dès la première image.",
    ] },
    en: { titre: "Cards ready for Promethee", points: [
      "**Where I post**: pick Promethee, and the image leaves room for the banner, username and report it adds. The preview shows where they go.",
      "**Films that tell a story**: the hourglass turns over, the scales tip, a spark lights the aqueduct. No design freezes halfway anymore.",
      "**1080p**: the wide video now comes out at 1920 × 1080, when the computer allows it.",
      "**Sturdier**: reading your logs, updating and sending a report cope better with the unexpected.",
      "**1.21.1**: more accurate figures for “All” and for a partial month, an app that stays light all day, and about twenty small display flaws gone. On Windows, a maximized window reopens maximized, and the app tells you why a file can’t be saved.",
      "**1.21.2**: with a large history, the first figures show up sooner at launch. In Share, the Promethee theme barely freezes the window anymore. And your database is fully checked before it replaces its backup.",
      "**1.21.3**: “Where I post” now only shows for images. Promethee adds nothing to videos, so a video or GIF always keeps its full card. On Windows, quitting Maxxed closes the window right away.",
      "**1.21.4**: on share cards, the number starts at zero and climbs with the animation. Videos and GIFs start at the beginning, without showing the result in the first frame.",
    ] },
  },
  {
    v: "1.20.0", date: "2026-12-28T16:01:40Z",
    visuel: { genre: "dessins", ids: ["arcades", "balance", "aqueduc"] },
    fr: { titre: "De nouvelles cartes à partager", points: [
      "**Quatre cartes pour Promethee** : Arcades, Balance, Constellation et Aqueduc. Elles se dessinent avec tes chiffres, en vidéo, en GIF ou en image.",
      "**Sablier** : une cinquième, si ton compte Promethee est relié. Elle montre ce que coûte une heure de focus.",
      "**WSL, sous Windows** : Maxxed y lit aussi Claude Code et Codex, tant que WSL tourne. Rien à régler, et rien n’y est écrit. Merci à [@Shiido123](https://promethee.io/shiido), qui l’a proposé et en a écrit la première version.",
    ] },
    en: { titre: "New cards to share", points: [
      "**Four cards for Promethee**: Arches, Scales, Constellation and Aqueduct. They are drawn with your own figures, as a video, a GIF or an image.",
      "**Hourglass**: a fifth one, if your Promethee account is linked. It shows what an hour of focus costs.",
      "**WSL, on Windows**: Maxxed also reads Claude Code and Codex there, while WSL is running. Nothing to set up, and nothing is written there. Thanks to [@Shiido123](https://promethee.io/shiido), who suggested it and wrote the first version.",
    ] },
  },
  {
    v: "1.19.0", date: "2026-12-28T11:19:33Z",
    visuel: { genre: "capture", nom: "1.19.0" },
    fr: { titre: "Ton abonnement est-il le bon ?", points: [
      "**Conseil** : trop grand, trop petit ou le bon, d’après tes semaines de quota. Pour ChatGPT, Maxxed peut dire qu’il te reste de la marge, pas qu’une formule plus petite suffirait.",
      "**Où partent tes tokens** : en tête des sessions, la part évitable, les plus chères, la raison et une astuce.",
      "**Records** : ta plus longue série, ton meilleur jour, et vingt et un paliers à débloquer et à partager.",
      "**Bilan de la semaine** : une petite carte te prévient quand il est prêt. Il ne s’ouvre plus tout seul.",
      "**1.19.1** : cinq onglets au lieu de sept. Records passe dans Analyse, et Couverture dans les Réglages, sous le nom « Sources ».",
      "**1.19.2** : tes chiffres sont mieux protégés. L’app et son service se reconnaissent par une clé, neuve à chaque lancement, et la fabrication de l’app est mieux contrôlée.",
    ] },
    en: { titre: "Are you on the right plan?", points: [
      "**Advice**: too big, too small or the right one, based on your quota weeks. For ChatGPT, Maxxed can say you have room to spare, not that a smaller plan would do.",
      "**Where your tokens go**: at the top of Sessions, the avoidable share, the most expensive ones, the reason and a tip.",
      "**Records**: your longest streak, your best day, and twenty-one tiers to unlock and share.",
      "**Your week in review**: a small card tells you when it’s ready. It no longer opens by itself.",
      "**1.19.1**: five tabs instead of seven. Records moves to Analysis, and Coverage to Settings, under the name “Sources”.",
      "**1.19.2**: your figures are better protected. The app and its service recognize each other with a key, renewed at every launch, and the way the app is built is under tighter control.",
    ] },
  },
  {
    v: "1.18.0", date: "2026-12-28T07:14:24Z",
    visuel: { genre: "dessins", ids: ["rang", "ville", "carte"] },
    fr: { titre: "Le bilan de ta semaine", points: [
      "**Bilan** : le lundi, ta semaine en une image animée, prête à partager. Trois dessins tournent : Rang, Ville et Carte.",
      "**Alertes** : une notification à 80 % et à 95 % de ton quota de la semaine, et plus tôt si tu vas tomber à court.",
      "**Windows** : l’app suit l’échelle de chaque écran, et se remet à jour dès que le PC sort de veille.",
      "**Vidéos partagées** : leur vignette est l’image finie, plus une image vide.",
      "**1.18.1** : les réglages tiennent en quatre rubriques, Général, Abonnements, Données et Mises à jour.",
      "**1.18.2** : de petits défauts d’affichage sont corrigés, dont le bouton Partager du widget et les titres des fenêtres.",
      "**1.18.3** : un seul effet au survol sur chaque bouton, sur l’avatar et dans le widget.",
    ] },
    en: { titre: "Your week in review", points: [
      "**Weekly review**: on Monday, your week as an animated image, ready to share. Three designs take turns: Rank, City and Card.",
      "**Alerts**: a notification at 80% and 95% of your weekly quota, and sooner if you’re about to run out.",
      "**Windows**: the app follows each screen’s scaling, and refreshes as soon as the PC wakes up.",
      "**Shared videos**: their thumbnail is the finished image, no longer a blank one.",
      "**1.18.1**: settings now fit in four sections, General, Plans, Data and Updates.",
      "**1.18.2**: small display flaws are fixed, including the widget’s Share button and dialog titles.",
      "**1.18.3**: a single hover effect on each button, on the avatar and in the widget.",
    ] },
  },
  {
    v: "1.17.1", date: "2026-12-28T05:06:34Z",
    visuel: { genre: "compare", nom: "1.17.1", avant: "1.17.0", apres: "1.17.1" },
    fr: { titre: "Un sombre vraiment noir", points: [
      "Le mode sombre perd son brun, dans l’app, le widget et les images à partager.",
      "L’icône garde son dessin, sur fond noir.",
      "Les fenêtres et les bulles se détachent mieux de la page.",
    ] },
    en: { titre: "Dark mode, now truly black", points: [
      "Dark mode loses its brown tint, in the app, the widget and the images you share.",
      "The icon keeps its design, on a black background.",
      "Windows and tooltips stand out better from the page.",
    ] },
  },
  {
    v: "1.17.0", date: "2026-12-28T04:36:52Z",
    visuel: { genre: "dessins", ids: ["romans", "duel", "cadran", "modeles"] },
    fr: { titre: "L’app parle anglais", points: [
      "**Langue** : français ou anglais, au choix dans les réglages.",
      "**Quotas** : ceux de Claude et de ChatGPT, toutes les 30 minutes si tu l’actives.",
      "**Partage** : quatre dessins de plus, Romans, Duel, Cadran et Modèles.",
      "**Signaler** : un bouton pour nous écrire depuis l’app.",
    ] },
    en: { titre: "The app speaks English", points: [
      "**Language**: French or English, your pick in the settings.",
      "**Quotas**: Claude’s and ChatGPT’s, every 30 minutes if you turn it on.",
      "**Sharing**: four more designs, Novels, Duel, Clock and Models.",
      "**Report**: a button to write to us from the app.",
    ] },
  },
  {
    v: "1.16.0", date: "2026-12-28T03:08:32Z",
    visuel: { genre: "ia", avant: ["Claude Code", "Codex", "Gemini CLI", "OpenCode", "Qwen Code", "Pi"], plus: ["Antigravity", "Copilot CLI", "Cline", "Roo Code", "Kilo Code", "Kilo CLI", "Goose", "Kimi", "OpenClaw", "Oh My Pi", "Droid", "Mistral Vibe", "Zed", "Hermes"] },
    fr: { titre: "Windows, et vingt IA lues", points: [
      "**Windows** : la même app que sur Mac. Elle n’est pas signée, et pas encore essayée sur un PC personnel.",
      "**Quatorze IA de plus**, essayées sur des journaux inventés, pas encore sur de vrais.",
      "**Graphiques** par jour, par semaine ou par mois.",
      "**Avatar** : ta photo, ou un dessin à peindre case par case.",
    ] },
    en: { titre: "Windows, and twenty AI tools", points: [
      "**Windows**: the same app as on Mac. It isn’t signed, and hasn’t been tried on a personal PC yet.",
      "**Fourteen more AI tools**, tried on made-up logs, not on real ones yet.",
      "**Charts** by day, week or month.",
      "**Avatar**: your photo, or a drawing you paint cell by cell.",
    ] },
  },
  {
    v: "1.15.0", date: "2026-12-28T02:08:00Z",
    visuel: { genre: "capture", nom: "1.15.0" },
    fr: { titre: "Un onglet Promethee", points: [
      "Le prix de ton heure de focus, jour après jour, et le coût de chaque session.",
      "Un dessin à partager, « Focus », sans nom de tâche ni de projet.",
      "Des guides animés pour relier ton compte ou ajouter un projet Claude du cloud.",
    ] },
    en: { titre: "A Promethee tab", points: [
      "The price of an hour of focus, day after day, and the cost of each session.",
      "A design to share, “Focus”, with no task or project names.",
      "Animated guides to link your account or add a Claude cloud project.",
    ] },
  },
  {
    v: "1.14.0", date: "2026-12-28T01:16:52Z",
    visuel: { genre: "maj", de: "1.13.0", a: "1.14.0" },
    fr: { titre: "Mise à jour en un clic", points: [
      "Maxxed se télécharge, se remplace et se rouvre. Tes données restent.",
      "**Barre des menus** : le coût du jour, les tokens, ton quota ou l’icône seule.",
      "**Partage** : une phrase prête à copier, écrite avec tes chiffres.",
      "**Cloud** : un guide pour ajouter tes projets Claude, en collant leur rapport.",
    ] },
    en: { titre: "One-click updates", points: [
      "Maxxed downloads, replaces and reopens itself. Your data stays.",
      "**Menu bar**: today’s cost, tokens, your quota or just the icon.",
      "**Sharing**: a line ready to copy, written with your numbers.",
      "**Cloud**: a guide to add your Claude projects by pasting their report.",
    ] },
  },
  {
    v: "1.13.0", date: "2026-12-27T23:18:57Z",
    visuel: { genre: "capture", nom: "1.13.0" },
    fr: { titre: "La première version publique", points: [
      "Gratuite, code ouvert, sur Mac.",
      "Six IA lues : Claude Code, Codex, Gemini CLI, OpenCode, Qwen Code et Pi.",
      "Cinq dessins à partager, en vidéo, en GIF ou en image.",
    ] },
    en: { titre: "The first public version", points: [
      "Free, open source, on Mac.",
      "Six AI tools: Claude Code, Codex, Gemini CLI, OpenCode, Qwen Code and Pi.",
      "Five designs to share, as a video, a GIF or an image.",
    ] },
  },
];
