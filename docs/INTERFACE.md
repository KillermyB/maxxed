# Interface

HTML, CSS et modules ES servis tels quels depuis `public/`, sans build ni dépendance. Le serveur doit envoyer `text/javascript` pour les `.js`, sinon rien ne s'exécute.

| Fichier | Rôle |
| --- | --- |
| `js/main.js` | démarrage, suivi de l'analyse, chargement, cadre permanent |
| `js/accueil.js`, `css/accueil.css` | premier lancement en trois étapes, chargé seulement quand il sert |
| `js/sources.js` | nom, couleur et ordre des fournisseurs et de leurs agents ; ratio des abonnements |
| `js/state.js` | période, filtres et vue, conservés dans l'URL |
| `js/views.js` | synthèse, aperçu, sessions, couverture, réglages |
| `js/conseil.js`, `css/conseil.css` | tuile « Conseil » de l'aperçu : la formule payée est-elle la bonne |
| `js/analyse.js` | vue Analyse : à retenir, mois par mois, hausses et baisses, rendement des modèles |
| `js/raisons.js` | « Où partent tes tokens », en tête de la vue Sessions, et la raison en tête d'une fiche de session |
| `js/records.js`, `css/records.css` | vue Records : plus longue série, meilleur jour, mur des paliers |
| `js/rythme.js`, `js/paliers.js`, `js/aura.js` | la régularité (partagée avec le dessin « Jours »), les paliers et leur date, le dessin d'une aura ; aucun ne touche à la page |
| `js/bandes.js` | rangées de cases des vues Analyse et Couverture : parts d'un tout, niveaux jour par jour, écarts de part et d'autre d'un axe |
| `js/anon.js` | mode anonyme : remplace projets et titres dès la réponse du service, donc aussi dans l'adresse et les bulles |
| `js/partage.js`, `js/partage/`, `css/partage.css` | fenêtre de partage : vingt dessins animés, en vidéo, GIF ou image ; chargée au premier clic |
| `js/semaine.js`, `js/partage/bilan.js` | bilan de la semaine finie : quand il se présente, puis sa fenêtre, chargée quand elle s'ouvre |
| `js/theme.js` | clair (par défaut), sombre ou comme le Mac ; pose `data-theme` avant l'affichage, et la fenêtre Mac suit |
| `js/portrait.js` | l'avatar de l'en-tête : photo, jeton ou portrait animé ; il s'endort après 22 s sans geste, puis se réveille |
| `js/jeton.js` | les huit avatars « jeton » et ceux qu'on compose, dessinés en SVG |
| `js/avatar.js` | le même avatar dessiné dans un canvas, pour le partage |
| `js/profil.js` | choix de l'avatar, prénom |
| `js/atelier.js` | éditeur de photo (cadrage, zoom, rotation, miroir, rendus) et avatar à peindre case par case |
| `js/charts.js` | égaliseur par jour, calendrier de points, heures |
| `js/temps.js` | le pas des graphiques (jour, semaine du lundi, mois), la page qu'on feuillette, le clavier des colonnes |
| `js/promethee.js`, `css/focus.css` | onglet Promethee : focus jour par jour, une journée heure par heure, coût de chaque session, bilan, liaison ; sans compte relié, ce que ça donnera |
| `js/focus.js` | ce que l'aperçu et l'onglet Sessions montrent du focus, et les briques partagées avec l'onglet |
| `js/liaison.js`, `js/flamme.js` | état de la liaison, bilan, invitation ; le logo de Promethee |
| `js/guide.js`, `js/guides.js`, `css/guide.css` | les guides animés : la mécanique, puis les étapes et leurs dessins (projets Claude du cloud, Promethee) |
| `js/signaler.js` | signaler un problème ou proposer une idée ; chargé au premier clic |
| `js/forms.js` | abonnements, devise, import, tarifs, mises à jour |
| `js/topo.js` | carte de la première analyse |
| `js/format.js` | montants, tokens, dates, en français ou en anglais |
| `js/dom.js` | création d'éléments : tout texte passe par des nœuds texte |

## Règles

- **Le sombre est un noir neutre**, `#0a0a0a`, sans teinte brune : fonds, filets et gris ont leurs trois canaux égaux ou presque. Seul le texte garde son blanc chaud `#f2f0e9`. Les fenêtres et les bulles s'éclaircissent d'un cran, `#131313`, car une ombre ne s'y voit pas. Un corail trop pâli redevient marron : la grille d'activité garde des crans vifs dans la période et passe au gris en dehors. L'icône suit, de `#1f1f1f` à `#050505`. Mêmes valeurs dans `app.css`, `partage/toile.js`, `avatar.js`, `windows/Maxxed.cs` et `macos/icone.swift`.
- **La couleur appartient aux fournisseurs.** ChatGPT et Codex sont en vert `#10a37f`, Claude en corail `#d97757`, une teinte plus claire pour le cloud. Gemini CLI et les agents sans fournisseur unique (OpenCode, Qwen Code, Pi) sont en tons d'encre. Ces valeurs sont celles que des sites de palettes attribuent à ces deux marques. Tout le reste est en encre : la réponse et la sélection s'inversent (noir sur clair, clair sur noir), et le ratio n'est surligné que si les abonnements sont rentabilisés.
- **Aucune liste de fournisseurs en dur dans une vue.** `sides()` regroupe les sources par fournisseur, `present()` dit lesquels montrer : un agent trouvé, un usage connu ou un prix saisi. Un fournisseur absent ne prend pas de place, même dans la couverture. Un lecteur récent y porte « nouveau » tant qu'il n'a pas été comparé au compteur de l'outil (`FRESH`, dans `views.js`). Un agent ajouté dans `src/readers/index.js` apparaît sans toucher à l'interface ; il prend un ton d'encre s'il n'est pas dans `sources.js`.
- **Un multiple ne compte que les abonnements payés** et les outils qu'ils couvrent (`balance()`). « Aucun » est une réponse, pas un prix.
- **`PUT /api/settings` ne reçoit que les clés changées** : un formulaire n'écrase pas l'autre.
- **Une liste garde ses autres lignes quand elle filtre l'écran** : elle est chargée sans son propre filtre. Une journée seule demande aussi une vue par source, pour répartir les heures.
- **Pas de `style="…"` ni de script en ligne** : la CSP de `index.html` les bloque. Les styles dynamiques passent par `element.style`.
- **Fenêtre macOS** : si le user-agent contient `MaxxedApp`, `data-app` libère 28 px en haut. Le sélecteur de fichier de l'import demande `runOpenPanelWith` côté WKWebView.

## URL

`vue`, `periode` (`jour`, `7j`, `30j`, `mois`, `tout`, `dates` avec `du` et `au`), `source`, `projet`, `modele`, `mesure`, `q`, `tri`, `liste` (`focus` : les sessions de focus dans la vue Sessions). Une valeur par défaut n'apparaît pas. `accueil` (1 à 3) est l'étape du premier lancement.

## Origine

Le langage visuel vient de killermy.ch : tuiles à légende basse, mots surlignés, index à points de conduite, égaliseur, grille de points, courbes de niveau. L'icône de l'app se redessine avec `swift macos/icone.swift sortie.png`. Geist et Geist Mono sont sous licence OFL (`public/fonts/OFL.txt`).

## Gestes

`public/js/gestes.js` et la fin de `public/css/app.css` portent les interactions : thème qui se lève en fondu (opacité seulement, pour rester fluide dans WebKit), sections qui entrent et sortent dans le flou, chiffres lettre à lettre quand ils changent, fond qui s'ouvre sous la souris, onde au clic, points qui s'écartent. Aucune boucle JavaScript ne tourne au repos, et tout s'arrête avec « Réduire les animations ».

## Premier lancement

`main.js` ouvre l'accueil si `settings.welcomed` est faux, ou avec « Revoir l'accueil » dans les réglages. Trois étapes : les agents trouvés pendant que les journaux se lisent (`progress` de `/api/status` allume l'égaliseur), les formules, puis le multiple. L'étape est dans l'adresse et dans `localStorage` (`maxxed:accueil`) : elle survit à un rechargement. Entrée continue, Échap et le retour du navigateur reculent. Pendant l'accueil, la page derrière ne se redessine pas.

`verdict()` choisit ce que la dernière étape a le droit de dire : un multiple surligné, un multiple gris sous 1 (en pourcentage sous 0,1), le montant au tarif API sans abonnement, « Ça commence à peine » sous un dollar ou trop peu de jours, ou rien à compter. Sans usage sur 30 jours, tout l'historique répond. Si l'analyse n'est pas finie, son avancement tient la place du chiffre.

## Avatar

`profile.avatar` vaut `photo`, `jeton:0` à `jeton:7`, `portrait` ou `null`. Une photo est lue par le navigateur (HEIC compris dans l'app Mac), recadrée au carré et réduite à 512 px dans la page, puis envoyée en PNG. Un jeton reprend les cellules du logo : les colonnes font la coiffure, les yeux clignent, et rien ne bouge au repos. Un portrait animé rangé dans `<données>/portrait/` remplace le jeton par défaut ; ses fichiers ne sont pas dans le dépôt.

## Partage

`openShare({ main, base, hours?, focus?, design?, jour?, semaine?, palier?, light? })` est le seul point d'entrée : `design` choisit le dessin montré d'abord, `jour` annonce une seule journée, quelle que soit la période affichée, `semaine` la semaine du bilan et `palier` (`{ famille, niveau }`) un record sur tout l'historique, sans les filtres de la page. Un dessin avec `fits(F)` n'est proposé que si ces données le permettent : `rang`, `ville` et `carte` ne viennent qu'avec le bilan, les trois `palier-…` qu'avec l'onglet Records, `focus` demande un compte Promethee relié et du temps de focus, `duel` deux outils, `modeles` deux modèles, `cadran` trois heures d'usage, `romans` au moins dix romans de tokens. `partage/phrases.js` écrit la phrase qui accompagne le fichier : courte, une seule idée, et une autre à chaque ouverture. `partage/faits.js` prépare tout ce qu'un dessin a le droit de montrer : les projets y sont toujours anonymes, les montants deviennent des parts s'ils sont masqués. **Un dessin ne lit jamais la réponse du service directement.**

Un dessin (`rang`, `ville`, `carte`, `multiple`, `romans`, `duel`, `cadran`, `modeles`, `ticket`, `egaliseur`, `jours`, `resume`, `focus`, `palier-serie`, `palier-jour`, `palier-total`, `arcades`, `balance`, `constellation`, `sablier`, `aqueduc`) est `{ id, theme, name, pitch, length, ready, sons(F, k, format), draw(s, F, t) }`, où `draw` ne dépend que de l'instant `t` : aperçu, vidéo, GIF et image viennent du même code. `sons` est sa partition. Pour en ajouter un, l'écrire puis l'inscrire dans `partage/dessins.js`. La fenêtre les range en six thèmes (`THEMES` : Records, pour l'onglet du même nom, Semaine, pour le bilan seulement, puis Total, Outils, Rythme, Promethee) et n'en montre qu'un à la fois, quatre vignettes au plus, sans défilement ; changer de thème reprend le dernier dessin choisi dedans. Une vidéo et un GIF commencent au début : le chiffre part de zéro et le résultat ne se montre qu'une fois atteint. En contrepartie, la vignette qu'une messagerie prend sur la première image montre un compteur à zéro.

| Fichier | Taille | Fabrication |
| --- | --- | --- |
| MP4 H.264, 60 i/s, son AAC | 1920 × 1080, 1080 × 1080, 1080 × 1920 | `VideoEncoder` image par image, puis `partage/mp4.js` écrit le fichier |
| GIF, 20 ou 25 i/s, en boucle | 800 × 450, 600 × 600, 486 × 864 | `partage/gif.js` dans un worker, ou dans la page s'il est refusé |
| PNG | le double de la vidéo | `partage/png.js` : 255 couleurs quand elles suffisent, sinon le PNG du canvas, sans ses blocs superflus |

Le poids compte : un fichier léger part vite et reste net une fois recompressé. La vidéo n'a une image complète que toutes les quatre secondes. Dans le GIF, les aplats sont toujours exacts ; ailleurs, une nuance très proche peut en remplacer une autre pendant un mouvement, jamais sur une image qui tient. Un dessin où tout bouge à la fois (le ticket) demande 20 images par seconde avec `gifFps`.

`romans` compte 120 000 tokens par roman, écrit sur l'image. `duel` ne compare que les deux outils les plus utilisés et dit les autres à part. `cadran` n'a pas le cloud, qui n'a pas d'heure ; la fenêtre demande l'usage de chaque outil au service, et le cadran se passe des couleurs s'il ne répond pas.

**Le compteur.** `s.count` lit les nombres d'un texte (`runs`) et les fait monter comme un compteur kilométrique : les chiffres de gauche n'arrivent qu'à leur tour, et la place s'ouvre avec eux. `over` donne la durée, et `pace` l'allure. Quand la scène doit mener le nombre, `rise(t)` la remplace : `tally` ajoute un poids à chaque étoile, chaque feu ou chaque perle, et `reach` dit l'instant où poser une case pour qu'elle arrive avec son chiffre. Dans « 24 sur 30 », seul le premier nombre se compte.

**Le déroulé d'un film.** Tout est posé à `ready`. Une seconde plus tard vient un second mouvement, qui dit quelque chose du dessin : une lueur compte les cases du multiple, trois livres sortent du rang, les deux outils du duel tirent sur la corde, l'égaliseur joue deux mesures, l'aiguille refait un tour. Puis le bout du d s'étire (`s.bye`), et l'image finale tient. Un essai refuse un dessin qui se fige trop tôt ou qui bouge encore à la fin. Le GIF joue le film, tient l'image finie, puis la défait en une demi-seconde jusqu'à la première.

### Le son

Chaque vidéo a un son, calculé note par note dans `partage/son.js` : aucun fichier enregistré, donc rien à créditer ni à télécharger. Chaque dessin a sa partition, `sons(F, k, format)`, écrite à côté de son `draw` avec les mêmes instants : une pièce qui tombe, un livre qui se pose, une étoile qui naît ont leur bruit à l'image près. `k` est l'atelier : `piece`, `bloc`, `carreau`, `lame`, `verre`, `bulle`, `papier`, `feu`, `sable`, `souffle`, `nappe`, et `nombre`, qui fait entendre le compteur. Tout se joue en ré majeur pentatonique (`note`), où des notes tirées des données s'accordent toujours.

Le déroulé est le même partout : ça monte, tout se retient un instant, puis `arrivee` pose le nombre. Le second mouvement s'entend, tout bas. `finish` ajoute la pièce, resserre les écarts, met toutes les cartes à -20 LUFS (mesuré comme les plateformes, `loudness`) et retient les pointes. Le hasard a une graine : le même film rend le même son.

`fabrique.js` l'encode en AAC avec `AudioEncoder`, et `mp4.js` lui écrit une piste ; l'encodeur du Mac met 2 112 échantillons d'amorce devant, que la liste de montage saute ; celui de Windows n'en met pas (`amorce`). Safari n'a cet encodeur que depuis la version 26 (macOS 26). Sans lui, ou quand la vidéo s'enregistre en la jouant, le film part muet et la fenêtre le dit. « Le son » le coupe dans le fichier. L'aperçu, lui, reste muet tant qu'on n'a pas cliqué sur le haut-parleur (`partage/ecoute.js`) ; l'image suit alors l'horloge du son. `bandeDouce` calcule par petits morceaux, pour que la page ne se fige pas.

### Les cartes Promethee × Maxxed

`arcades`, `balance`, `constellation`, `sablier` et `aqueduc` forment le thème `promethee`. Un dessin qui porte une `palette` remplace celle de l'app : il est toujours de nuit, et la fenêtre cache alors le choix du fond. DM Sans porte tout le texte. `arcades` reprend le noir et l'ivoire du site ; les quatre autres suivent l'esprit du rapport hebdomadaire de Promethee, un trait de craie sur une nuit qui vire à l'orange, avec le feu pour la donnée. `partage/craie.js` tient ce qui leur est commun. `croquis` garde un dessin sous une clé (`mass` pour une masse noire, `line` et `tick` pour les traits) et `trace` le montre, tracé jusqu'à `k`. `fire` est le feu, `country` et `soil` le paysage, `reading` un nom et son chiffre, `both` les deux noms côte à côte, Promethee d'abord. Dans `free`, les zones où on lit : le ciel et le sol y restent vides.

### Poster sur Promethee

Promethee ajoute à une image postée un bandeau en haut à gauche, le pseudo en haut à droite et le rapport de la session en bas au centre. Il n'ajoute rien à une vidéo : le réglage « Où je poste » ne se montre donc que pour une image, et une vidéo ou un GIF sort toujours en carte entière. Il vaut « Partout » au départ, et le dessin se sert alors de toute sa surface. Sur « Promethee », `scene` reçoit `place: true` et le dessin laisse ces trois zones libres. `partage/habillage.js` les tient, en parts de la hauteur de l'image (`zones(w, h)`). `head`, `foot`, `top` et `bottom` font presque tout le travail : l'en-tête se lit à droite du bandeau, la signature et l'adresse se rangent de part et d'autre du rapport, ou au-dessus en vertical. Un dessin qui met autre chose dans un coin lit `s.place` et `s.Z`. Le fond est toujours sombre, car le pseudo et le rapport s'écrivent en blanc. Dans les cartes Maxxed × Promethee, la flamme est toujours au centre du bandeau (`Z.bandeau.logo`) : même postée avec le réglage sur « Partout », elle est exactement sous celle de Promethee. Avec `place`, elle n'est pas dessinée, et le bandeau la remplace. La fenêtre montre ces ajouts par-dessus l'aperçu, jamais dans le fichier, dont le nom finit par `-promethee`.

Chacune raconte une donnée. Dans `arcades`, une lumière est une part égale des tokens, et chaque outil a ses villes sur la planète. La galerie est un vrai volume : `gallery` suit un rayon par point (murs, colonnes, voûtes, dallage, reflet), `paint` garde l'image et ne recalcule en finesse que les arêtes. La première image coûte de 0,5 à 1 s, les suivantes de 15 à 30 ms ; dans ces boucles, pas de « for … of » qui déstructure, il est cinq fois plus lent. Dans `balance`, les abonnements sont face à la valeur des tokens et l'angle suit le multiple ; il lui faut un abonnement. Dans `constellation`, une étoile est un jour, reliée à la suivante quand les deux se suivent. Dans `sablier`, le focus coule et nourrit le feu des tokens, avec le prix d'une heure ; il demande un compte Promethee relié. Dans `aqueduc`, un feu par journée brûle sur le tablier, d'autant plus haut qu'elle a dépensé. `since` retire les jours d'avant le premier usage, sinon la moitié du dessin serait vide.

Chaque scène raconte son chiffre. `balance` : les pièces tombent et la font pencher, puis le feu prend et l'emporte. `sablier` : on le retourne, le sable nourrit le feu. `aqueduc` : une étincelle court sur le tablier et allume les jours. `constellation` : la lunette suit l'étoile qui naît, puis revient à la plus belle. `arcades` : les villes s'allument, puis une onde les traverse. `camera` fait reculer le premier plan plus vite que le fond, `gust` est le coup de vent qui passe une fois tout posé.

**Rien n'est repris de Promethee, sauf le nom et le logo.** Ses conditions réservent ses images et ses dessins : les scènes sont les nôtres, pas de capture, pas de calque, pas de police copiée. Les cartes montrent deux noms, elles n'annoncent ni partenariat ni accord ; un essai le vérifie.

`VideoEncoder` existe depuis Safari 16.4 (macOS 13.3, [données MDN](https://github.com/mdn/browser-compat-data)). Avant, `MediaRecorder` enregistre le dessin en vrai temps ; sans lui, la fenêtre propose le GIF et l'image. WebKit annonce une vidéo en plage complète alors qu'elle est en plage vidéo : `mp4.js` écrit la bonne valeur, sinon les noirs sont gris. Aucun fichier ne porte de date, de nom ni de logiciel.

## Bilan de la semaine

Du lundi au dimanche, toujours la dernière semaine finie. Il ne s'ouvre jamais seul : il se signale. Quand la semaine a compté des tokens et que les journaux ont été relus depuis lundi minuit, une carte noire (`signal.js`) monte au bas de la colonne, à la place de l'entrée « semaine », et y reste jusqu'à ce qu'on l'ouvre. Son rang tourne puis revient à « ? » : à l'arrivée, à chaque retour de la fenêtre, et sous la souris ou le clavier, où c'est son seul effet. Il ne donne jamais la réponse, elle est dans le bilan. Sans abonnement, il promet le meilleur jour. Entre deux, rien ne bouge. Le lundi vu est retenu par le service (`semaineVue`), pas par la page. Une fois vu, le bilan reste au bas de la colonne, « semaine ». L'accueil tient lieu de premier bilan.

La page finit d'arriver, puis la fenêtre s'ouvre, puis le film part, de zéro : jamais les trois à la fois. L'image a un point pour un point de l'écran, et suit la largeur, la hauteur et l'écran. Une image en retard ralentit le film au lieu de le faire sauter, il attend si personne n'est devant, il se pose en ralentissant, et plus rien ne tourne ensuite. Le bouton, ou un clic sur l'image hors d'un jour, le met en pause ou le rejoue. La ligne de détail garde la place de son texte le plus long : au survol, rien ne bouge. Avec « Réduire les animations », l'image finale est là tout de suite, sans film ni bouton.

Son image est un des trois dessins de `BILANS`, et rien d'autre, toujours sur fond noir au départ. Ils tournent : un autre chaque semaine, et l'ordre part d'un endroit propre à chaque Mac (`ofWeek`, d'après la date du premier usage, qui ne sort pas de l'ordinateur). La même semaine montre toujours le même ; au partage, les trois sont proposés.

- `rang` : les carreaux des sept jours s'envolent, bâtissent la lettre du rang, qui prend feu.
- `ville` : une tour par jour, haute comme sa dépense, ses fenêtres allumées aux couleurs des outils. Le meilleur jour monte en dernier.
- `carte` : une carte à collectionner se retourne ; un pétale par jour. Le bord et la trame disent le rang.

Tous montrent la dépense, le meilleur jour et le multiple, et donnent par `zones(format, F)` l'endroit de chaque jour et du rang, pour le survol. Le rang ne dit qu'une chose, combien de fois les abonnements sont remboursés, tel que l'image l'affiche : S+ dès 10, S dès 5, A dès 3, B dès 1,5, C dès 1, D en dessous (`RANKS`). Sans abonnement, il n'y a pas de rang : le chiffre est le nombre de jours actifs. Un fil cloud daté à la semaine n'a pas de jour : il a sa boîte à part et ne fait jamais un meilleur jour. Un montant estimé le dit, dans la légende et par « ≈ ».

## Mises à jour

La tuile des réglages montre la version, la date des tarifs et la ligne d'installation à copier. Une nouvelle version ajoute une ligne au pied de la synthèse, rien de plus. `pricing.error` est une information, jamais une alerte : les tarifs déjà là continuent de servir.

## Langue

Le code et ses textes restent en français. Quand le réglage `language` vaut `en`, le service traduit les fichiers `.js` et `.html` au moment de les servir (`src/traduire.js`), avec le dictionnaire de `src/anglais.js`. La page se recharge après le choix, dans « Réglages », tuile « Langue » ; `<html lang>` dit la langue à `format.js` (`f.english`), qui écrit alors `$1,415`, `2.3B`, `×11` et `Dec 28`.

- **Un nouveau texte** : écris-le en français, puis ajoute sa version anglaise dans `src/anglais.js`. `test/anglais.test.js` échoue et le nomme s'il en manque une, si une traduction ne sert plus ou si une valeur `{0}` se perd.
- **Un mot court qui change de sens d'un écran à l'autre** : `EN.fichiers['js/views.js']`, ou `plural>jour` pour ce que reçoit `f.plural`.
- **Un message du service** : une clé par phrase dans `EN.service`. Le service garde tout en français, y compris dans la base ; seuls les champs de texte de ses réponses sont traduits. Un nom de projet ou de session n'est jamais touché.
- **Hors de la page** : `tr("français", "anglais")` dans `macos/main.swift`, `Words.Say` dans `windows/Maxxed.cs`, les deux phrases côte à côte dans `install.sh` et `install.ps1`. Les deux apps retiennent la langue pour leurs menus et leurs pannes. `windows/textes.mjs` remplace le Mac par le PC dans les deux langues.

## Jamais de flèche

Ni dans un bouton, ni après un lien, ni dans un guide : un lien se souligne et dit « S'ouvre dans ton navigateur » au survol, un jour se change avec « Avant » et « Après », le guide montre un rond. Le contour d'une tuile se devine au repos et se marque au survol ou au clavier.

## Dollars ajoutés

`public/js/gain.js` garde le dernier total mesuré, par fournisseur, et le compare à `GET /api/total` après une actualisation. Le « +23 $ » est donc un vrai écart, jamais une estimation du cloud ; s'il n'y a rien, l'en-tête dit « Rien de nouveau depuis… » sans animation. Des carreaux marqués de la devise, à la couleur de leur outil et selon sa part, tombent dans le total ; au premier qui touche, les chiffres roulent (`letters()` dans `gestes.js`) et une pastille citron compte ce qui arrive. Avec les animations réduites, seul le texte s'affiche.

## Widget de la barre des menus

`public/widget.html` est une page de 320 px servie comme le reste et affichée dans un petit panneau par `macos/main.swift`. Il s'ouvre en cliquant l'icône, avec ⌘3 dans l'app ou ⌃⌥T depuis n'importe où ; si l'icône est cachée, il s'accroche en haut à droite de l'écran. L'app appelle `window.ouvre()` à chaque ouverture ; la page répond par messages (`ouvrir`, `analyse`, `quitter`, `chiffres`, ou sa hauteur). Le jour et les sept colonnes ne comptent que ce Mac (`cloud=0`), le mois compte aussi le cloud daté.

## Barres

`climb()` (`public/js/gestes.js`) fait monter les colonnes cellule par cellule avec un léger rebond : depuis zéro à l'ouverture et au retour dans l'Aperçu, depuis la hauteur du moment quand la période ou un filtre change, même en plein mouvement. `grow()` fait la même chose pour les barres horizontales, quand elles arrivent à l'écran. Rien ne bouge si « Réduire les animations » est activé, et une mise à jour de fond ne relance pas l'entrée.

Changer de pas (jour, semaine, mois) empile les colonnes de départ dans celle qui les contient, ou les en fait ressortir (`pile()` dans `charts.js`). Les anciennes colonnes sont des copies `.passage`, retirées à la fin du mouvement.

`band()` (`js/bandes.js`) allume une rangée case par case à sa première apparition, puis se souvient de ce qui était allumé : un redessin ne rejoue rien, il ne bouge que ce qui change.

## Records

L'onglet montre tout l'historique, quels que soient la période et les filtres : c'est la même demande que « Tout ». `rythme.js` compte les jours, les suites et le meilleur jour, pour l'onglet comme pour le dessin « Jours » : **les deux ne peuvent pas se contredire**. Claude cloud, daté à la semaine près, ne fait donc jamais un jour actif ; s'il est presque tout l'usage, on compte en semaines. Une série vit encore tant que la journée n'est pas finie.

`paliers.js` range trois familles (`serie`, `jour`, `total`) en sept paliers (`STEPS`), aux mêmes noms partout (`AURAS`). Rien n'est enregistré : chaque date se recalcule depuis les jours. Le montant d'un jour se compare dans la devise affichée. Seul `aurasVues`, le plus haut palier déjà vu dans chaque famille, est gardé dans les réglages : un palier plus haut pose un point citron sur l'onglet, et éclate une fois à la visite suivante.

`aura.js` donne les carreaux d'une aura, une couronne par niveau, aux couleurs des outils qui l'ont fait tomber. L'onglet (SVG) et l'image à partager (canvas) dessinent les mêmes. Le citron ne marque que le dernier palier atteint. Avec les montants masqués, l'image du meilleur jour dit le niveau, jamais le seuil.

## Analyse et couverture

- **Cinq onglets, pas plus.** Records est une rubrique de l'onglet Analyse, et la couverture s'appelle « Sources » dans les Réglages. Ce sont des vues à part entière (`?vue=records`, `?vue=couverture`) : `HOME` dans `state.js` dit sous quel onglet elles se rangent, `rubrics()` dans `main.js` dessine la rangée. Le point citron d'un nouveau palier est sur Analyse, puis sur Records.
- **Analyse.** Un constat principal, puis six autres, chacun avec sa rangée de cases. « Ce qui bouge » est une seule liste autour d'un axe : les hausses à droite, les baisses à gauche. Un mois se choisit d'un clic, et un second clic revient à 30 jours.
- **Couverture.** La première tuile dit quelle part du montant est lue et quelle part est estimée ; elle n'affiche jamais 100 % s'il reste une estimation. Les sources se rangent en quatre groupes : mesuré, estimé, à ajouter (il y a un bouton pour le compter), non couvert.
- **Où partent tes tokens.** La part évitable, une astuce par cause, puis les cinq sessions les plus chères : en plein, ce que la raison principale a coûté. L'astuce de chaque session est au survol et dans sa fiche. Une recherche cache la tuile. Règles de calcul : « Raisons » dans `CONTRAT.md`. `outils/demo.mjs --longues` donne de quoi la voir.
- **Colonne de gauche.** Les cases du calendrier grandissent avec la hauteur libre, de 13 à 30 px. Quand la colonne déborde, son bas s'efface pour dire qu'elle continue. Le pied tient en une ligne (version, sources, Promethee, signalement) : `brief()` dans `dom.js` met le détail dans la bulle, au survol comme au clavier. Seule une nouvelle version y ajoute une ligne entière.

- **Carreaux.** Une ligne de carreaux (`bandes.js`) s'allume par un seul fondu posé sur la rangée, jamais carreau par carreau : avec des centaines de carreaux, chaque image de l'animation faisait recalculer toute la page.
- **Décor long à calculer.** Dans l'aperçu du partage, il se fait dans un worker (`partage/galerie-worker.js`) et `later` prévient quand il est prêt ; une fabrication l'attend avec `prepare`.
- **Écrans quittés.** Un écran suit un événement de la fenêtre (thème, profil, liaison Promethee) avec `follow` de `dom.js`, jamais avec une écoute à lui : elle garderait tout l'écran en mémoire. `node outils/parcours.mjs --seulement memoire` le vérifie.

## Clavier et lecteur d'écran

Les flèches, Début et Fin parcourent les onglets ; Échap ferme une bulle. `#dit` annonce le total une fois quand la période ou un filtre change ; un gain en direct n'est pas annoncé. Un élément qui reçoit le focus ne passe pas sous la barre collante (`scroll-padding`).

Quand le service ne répond plus, l'état passe à « Service injoignable », les chiffres pâlissent s'ils ne sont plus ceux de la sélection, et tout se recharge au retour du service.

## Logo

Un jeton rond découpé dans une grille d'égaliseur : cellules éteintes pour le disque, courbe d'usage blanche et orange, pic citron. Dans l'image à partager, il est en une seule encre, avec la colonne du sommet en lime. Sa grille y passe de 13 à 9 rangs, pour que les carreaux se comptent encore à vingt-cinq pixels (`CARREAUX` dans `public/js/logo.js`, `brand/maxxed-signature-*`). Dans la barre des menus, macOS le teint lui-même : il reste d'une seule couleur.

Le logo texte : « maxxed » en lettres dessinées pour l'app, pleines, fendues et arrondies, dont le haut monte comme une courbe d'usage. Une seule encre, sauf le bout du d, en citron. À l'ouverture, les lettres poussent l'une après l'autre ; à chaque gain, le d s'étire. L'en-tête reprend `maxxed-texte-petit-*`, et l'image à partager relit ce tracé dans la page.

Le citron (`--pic`) reste une touche, réservée à ce qui touche le plafond ou vient de tomber : le bout du d dans le nom, le sommet du jeton, l'étiquette du plus haut jour, la pastille « +X $ ». Pas ailleurs. Sources dans `brand/`, dessinées par `macos/icone.swift`.

## Quotas

La tuile « Quotas » montre la part déjà utilisée de chaque abonnement, sans lien avec la période choisie. ChatGPT : dernier `rate_limits` des journaux Codex, avec la remise à zéro, donc un rythme. Claude : la réponse d'usage que l'app Claude garde dans son cache web (`src/readers/claude-quota.js`), sur tout le compte, avec la remise à zéro ; son historique (`plan-usage-history.json`) prend le relais s'il est plus récent. Si la personne l'active, Maxxed demande aussi un relevé à la commande officielle, `codex` ou `claude`, quand le dernier connu a plus de 30 minutes (`src/readers/commande.js`) ; le plus récent l'emporte. Un relevé de plus de 15 minutes affiche son heure ; plus vieux que sa fenêtre, il n'est plus montré. Le trait vertical est le temps passé. « Plein dans… » suit le rythme des derniers jours quand le service le connaît (`full`), sinon la moyenne de la fenêtre : la tuile et l'alerte ne se contredisent pas.

Les alertes se règlent au même endroit, dans l'app seulement : une page ouverte dans un navigateur n'affiche pas de notification. macOS demande son autorisation à la première alerte, ou au clic sur « Autoriser les notifications » ; l'app répond à la page `alertes: 'oui' | 'non' | 'demande'`. Règles : « Alertes de quota » dans `CONTRAT.md`.

## Conseil

Sous les quotas, une phrase, puis une colonne par abonnement : un mot, une ligne, et les semaines de quota des trente derniers jours à leur place dans le temps. Dix carreaux par semaine, un pour dix pour cent ; le citron marque un quota plein, une teinte pâle une semaine relevée trop tôt. Le trait pointillé est le quota de la formule d'en dessous, tracé seulement quand le fournisseur publie l'écart. Prix, dates et réserves sont dans la bulle et l'`aria-label`. La période choisie n'y change rien. Règles : « Conseil d'abonnement » dans `CONTRAT.md`.

## Dollars en direct

Fenêtre ou widget à l'écran, le service lit les journaux toutes les 10 s (`/api/status?vue=1`), sans l'annoncer. Ce qui s'ajoute s'affiche en pastille ; sous un dollar, une seule pièce tombe et la pastille est petite et brève ; à partir d'un dollar, c'est l'averse. Une bulle du graphique ouverte retient le redessin.

## Guides animés

`guide(steps, { label, note })` pose les étapes à côté d'un schéma. Chaque étape a une `scene(r)` qui rend des dessins SVG dans leur état **final** ; `r` (un `reel()`) ajoute les mouvements qui y mènent. En animations réduites, il reste donc des dessins fixes et complets. Un guide joue une fois quand il arrive à l'écran, une étape après l'autre ; cliquer une étape ne rejoue qu'elle.

Ce sont des schémas, pas des captures : aucun faux écran de Claude ou de Promethee, et une note le dit sous le dessin. Quand Claude ou Promethee déplacent un réglage, corriger le texte et la scène dans `guides.js`.

## Focus, avec Promethee

Facultatif : sans liaison, l'onglet montre ce que ça donnera, avec des chiffres d'exemple, et la page ne redemande jamais l'état. « Ne plus proposer » retire l'onglet ; la liaison reste possible depuis les réglages. Ce qui est lu, écrit et gardé : `docs/PROMETHEE.md`.

- **Onglet.** Une colonne par jour, puis la journée choisie : les sessions à l'heure exacte, et les tokens de chaque heure dessous, sur la même ligne de temps. Le jour choisi est la seule touche de citron. La liaison et le bilan gardent leurs éléments d'un redessin à l'autre, pour ne pas effacer un message en cours de lecture.

- **Aperçu.** Le grand chiffre est le coût total divisé par les heures de la période, pas la moyenne des jours ; la ligne pointillée le reprend. Deux étages sur les mêmes jours : le coût d'une heure en points, les heures de focus en cases. Un jour sans focus garde sa colonne éteinte, et sa bulle dit ce qu'il a coûté. Sous cinq minutes, pas de coût par heure.
- **Sessions.** « Agents » et « Focus » sont deux listes du même onglet : une session de focus peut couvrir plusieurs fils. Un filtre porte sur le coût, jamais sur le temps de focus, que Promethee ne relie à aucun outil.
- **Encre seulement.** Le focus n'a pas de couleur à lui ; les pastilles restent celles des outils.
- **Liaison.** L'état est relu toutes les 2 s pendant l'attente et la première lecture, toutes les 30 s ensuite. Expirée, elle laisse affiché ce qui a déjà été lu. Aucun bouton n'est désactivé pendant une action : il perdrait le focus du clavier.
- **Mode anonyme.** Les titres des sessions de focus deviennent « Session 1 », « Session 2 », dans `js/anon.js` comme les projets.
