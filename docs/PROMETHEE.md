# Promethee dans Maxxed

Facultatif. Chacun relie son propre compte dans l'onglet Promethee : ce que ça apporte, les trois étapes en images, ce qui est lu, puis la connexion dans le navigateur. L'aperçu, les réglages et le bas de la colonne de gauche y mènent. Tant que ce n'est pas fait, Maxxed n'envoie rien à Promethee et marche comme avant.

Une fois relié, Maxxed croise tes sessions de focus avec tes tokens, mesurés sur ce Mac et estimés pour tes projets Claude du cloud : ce que coûte une heure de focus, jour par jour et session par session.

## Ce que Maxxed lit et écrit

| | Quoi | Quand |
| --- | --- | --- |
| Lit | tes sessions de focus : titre, début, fin, durée sans les pauses | dès que tu es relié, puis toutes les 10 minutes si une fenêtre de Maxxed est ouverte, toutes les heures sinon, et quand tu cliques sur « Relire » |
| Lit | tes notes des trois derniers jours, pour ne pas écrire un bilan deux fois | seulement si le bilan est activé, juste avant de l'écrire. Rien n'en est gardé |
| Écrit | une ligne à la fin de la note d'hier | seulement si le bilan est activé, une fois par jour, à partir de 4 h |

La première lecture remonte jusqu'à ton premier usage connu sur ce Mac, dix ans au plus. Les suivantes ne relisent que les trois derniers jours.

Maxxed n'envoie à Promethee ni titre, ni conversation, ni nom de modèle, et aucun nom de projet sauf si tu le demandes. Sans le bilan, il n'envoie que des dates de début et de fin de lecture. Le bilan contient un temps et des montants :

> Maxxed : 3 h 10 de focus, 142 $ de tokens pendant ce temps (45 $/h), 180 $ sur la journée.

Si tu actives aussi « Avec le nom des projets », coupé au départ, la ligne finit par ceux du jour, sous les noms affichés dans Maxxed : cinq au plus, du plus cher au moins cher, puis le nombre des autres.

> … 180 $ sur la journée. Projets : Site, Application et 2 autres.

Ces montants sont ceux mesurés sur ce Mac, sans le cloud. Il ajoute toujours, il ne remplace jamais ta note. Il commence le jour où tu l'actives, sans rattraper les jours d'avant, et n'écrit rien un jour sans focus. Si la réponse de Promethee se perd en route, Maxxed ne renvoie pas le bilan : il peut en manquer un, il n'y en aura pas deux.

## Où c'est gardé

Dans le dossier de données de Maxxed, sur ce Mac :

- `promethee.json` : la connexion. Lisible par ta session seulement. Ce fichier n'est ni affiché, ni recopié dans la base ou un journal ;
- `data.db` : les sessions lues et la date des bilans écrits. Le titre d'une session ne sort pas de là : il n'est pas dans l'image à partager.

## Couper

- **Le bilan** : coupe « Ajouter un bilan à ma note du jour » dans les réglages. Plus rien n'est écrit.
- **Tout** : « Délier » dans l'onglet Promethee. La connexion, les sessions et les titres sont effacés du disque tout de suite. Les lignes déjà ajoutées à tes notes restent chez Promethee. Cas rare : si Maxxed a dû réparer sa base, l'ancienne (`data.db.abimee-…`, dans son dossier de données) peut encore contenir des titres ; tu peux la jeter.

Promethee n'annonce pas d'adresse pour rendre une connexion : Maxxed oublie la sienne, mais ne peut pas la faire annuler là-bas.

Relier un autre compte efface les sessions du précédent.

## Comment c'est compté

- Sur ce Mac, chaque appel a son heure : le montant est mesuré. Les conversations importées ne comptent pas.
- Dans le cloud, le rapport d'usage donne un cumul par fil, sans heure : le montant est estimé et toujours donné à part. Chaque fil est réparti à parts égales entre son début et sa fin, et la part qui tombe pendant une session de focus compte. Si seule sa semaine de création est connue, il est réparti sur cette semaine, jour et nuit, et ne compte qu'à partir de sept jours affichés. Un fil sans date suit la période de son projet ; si rien n'est daté dans le projet, il ne compte pas.
- Le coût d'une session de focus reste celui mesuré sur ce Mac : réparti sur des heures, un fil cloud ne dit pas ce qui est parti pendant telle session.
- Un appel compte pour la session pendant laquelle il part. Si deux sessions se chevauchent, il va à celle commencée en dernier, et le temps commun n'est compté qu'une fois.
- Les pauses ne comptent pas dans la durée. Promethee ne dit pas quand elles ont eu lieu : elles sont étalées sur la session, et un appel fait pendant une pause compte.
- Une session qui passe minuit est partagée entre les deux jours.
- Sous cinq minutes de focus, pas de coût par heure.
- Un filtre (outil, projet, modèle) réduit le coût, pas le temps : Promethee ne sait pas quel outil a servi.

## Pour qui touche au code

`public/js/promethee.js` (l'onglet), `public/js/liaison.js` (état, bilan, invitation), `public/js/focus.js` (aperçu et sessions), `public/js/partage/focus.js` (l'image à partager), `src/promethee/auth.js` (connexion et jeton), `src/promethee/mcp.js` (appels), `src/promethee/focus.js` (calcul), `src/promethee.js` (lectures, bilan, effacement).

- **Adresses** : `https://mcp.promethee.io/mcp`, et pour la connexion `https://qnnqnfitlaffcadtunuk.supabase.co` ou `https://auth.promethee.io`. Elles sont dans le code. Si Promethee en annonce d'autres, ou répond par une redirection, Maxxed s'arrête sans rien envoyer.
- **Connexion** : OAuth 2.1 avec PKCE et `state`, dans le navigateur. Seul droit de profil demandé : `offline_access`, ni e-mail ni profil.
- **Limites** : 15 secondes et 4 Mo par réponse, 100 pages de 100 sessions par tranche de 92 jours. Un échec attend le tour suivant, sans insister.
- **Essayer sans compte** : `node outils/faux-promethee.mjs`, puis le service avec `TMT_PROMETHEE=http://127.0.0.1:4766`. Cette variable n'accepte qu'une adresse de ce Mac. `node outils/demo.mjs --promethee` fait les deux.
