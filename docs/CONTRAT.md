# Contrat entre modules

Node >= 24, ESM, **zéro dépendance npm** (`node:sqlite`, `node:http`, `node:test`). Interface en français. Les journaux des agents sont ouverts en lecture seule.
Les seules requêtes vers Internet sont décrites dans « Requêtes vers Internet ».

## Dossier de données

`~/Library/Application Support/Maxxed`. Si `…/TrackMyToken` existe (ancien nom de l'app), c'est lui qui sert, tel quel. `TMT_DATA_DIR` remplace les deux.

| Fichier | Contenu |
| --- | --- |
| `data.db` | appels, résumé par jour, réglages, rapports cloud |
| `data.db.secours` | copie de `data.db`, refaite une fois par jour au plus, sans rien de Promethee |
| `data.db.abimee-<date>-<heure>` | base abîmée mise de côté, avec ses `-wal` et `-shm`. Maxxed ne l'efface jamais |
| `avatar` | photo de profil choisie, sans extension : son type se lit dans ses octets |
| `portrait/` | portrait animé, facultatif : `avatar-{clair,sombre}.png`, `{endort,dort,reveille}-{clair,sombre}.webp`. Il ne compte que complet |
| `pricing.json` | tarifs reçus du dépôt, après contrôle |
| `promethee.json` | connexion à Promethee, si la personne l'a reliée : jetons compris, droits 0600, jamais recopiée ailleurs |
| `import-*/` | copie de travail pendant un import, effacée à la fin, ou au lancement si elle a plus d'un jour |

### Quand la base va mal (`src/rescue.js`)

- **Abîmée** : contrôlée à chaque ouverture (`PRAGMA quick_check`, environ 50 ms pour 50 Mo). Au-delà de 50 Mo, une base copiée depuis moins de 7 jours s'ouvre d'abord et se contrôle juste après, à part ; un défaut vu à ce moment-là, ou plus tard en marche, laisse le fichier `data.db.a-verifier`, et l'ouverture suivante contrôle et répare avant tout. Seuls les codes SQLite 11 et 26 comptent. Une base neuve est écrite à côté : la copie de secours si elle est saine, plus tout ce que la base abîmée laisse encore lire (réglages, rapports cloud, titres, appels). Puis les deux sont échangées et les journaux relus. Promethee n'est pas repris : ses sessions se relisent chez lui, mais le bilan du jour est à réactiver.
- **Occupée** par un autre programme : attente de dix secondes, puis nouvel essai à l'analyse suivante. **Droits refusés** : le service s'arrête avec une phrase. Dans ces deux cas, rien n'est renommé.
- **Disque plein** : les chiffres déjà enregistrés restent lisibles et rien d'autre n'est écrit. App ouverte, le suivi reprend seul quand la place revient. Au lancement, la base est ouverte en verrou exclusif, sans fichier de travail : il faut relancer l'app une fois la place libérée.
- La copie de secours est faite à part (`src/copy-worker.js`) : l'app répond pendant ce temps. La base est contrôlée en entier juste avant (`PRAGMA integrity_check`), et aucune copie n'est faite tant que `data.db.a-verifier` est là : une base abîmée ne remplace jamais la bonne copie. Elle n'est pas faite s'il reste moins de trois fois la taille de la base plus 500 Mo.
- « Délier » Promethee ne nettoie pas les bases `data.db.abimee-…` : elles peuvent contenir des titres de sessions jusqu'à ce que la personne les jette.

## Lecteur (`src/readers/<id>.js`)

`src/readers/index.js` exporte `readers`, la liste des lecteurs dans l'ordre d'affichage. Ajouter un agent, c'est écrire son module et l'inscrire là ; son libellé et son fournisseur suivent partout. S'il est payé par un abonnement, l'ajouter aussi à `COVERED` dans `src/queries.js`.

Le plus court est de partir de `src/readers/lecteur.js` : il suffit de dire où sont les journaux et ce qu'une ligne, une base ou un cumul contient. `src/readers/copilot-cli.js`, `goose.js` et `cumuls.js` en sont des exemples. Un agent absent vaut mieux qu'un total faux : chaque compteur (entrée, cache lu, cache écrit, sortie) ne doit être compté qu'une fois.

```js
export const id = 'claude-code';
export const agent = { label: 'Claude Code', provider: 'anthropic', url: 'https://…' }; // url : où l'obtenir
// Rapide, sans lire les journaux. Rien d'installé : { found: false, sessions: 0, lastUsed: null }, sans erreur.
export async function detect({ roots } = {}) -> { found, sessions, lastUsed /* ms ou null */ }
// files: Map<path, {size, mtimeMs, offset, carry}> : état de la dernière lecture. À copier avant de le changer : il resservira tel quel au passage suivant
// roots: surcharge des dossiers pour les tests
export async function* scan({ files, roots, onProgress, onSkip }) {
  // onProgress({done, total}) en octets
  // onSkip() : un appel par journal présent mais illisible. Il est sauté, réessayé à l'analyse suivante, et n'arrête pas les autres.
  // Un journal disparu entre-temps ne compte pas.
  yield {
    file: { path, size, mtimeMs, offset, carry }, // carry : objet JSON libre pour reprendre à offset
    reset: false,       // true : le magasin efface d'abord les events de ce fichier (fichier tronqué/réécrit)
    events: [Event],
  };
}
// facultatif : constats de couverture propres à la source (rapides, sans relire tous les journaux)
// skipped : nombre de journaux sautés à la dernière analyse, compté par onSkip. Par défaut skippedBy(id), de commun.js.
// Avec les dossiers illisibles, il finit la phrase de `detail` : « Il manque 2 journaux illisibles et 1 dossier illisible. »
export async function coverage({ roots, skipped }) -> [CoverageItem]
// facultatif : derniers relevés de quota, au format de GET /api/limits
// settings : les réglages, pour une source qui ne se lit qu'avec l'accord de la personne (quotaAntigravity, quotaChatgpt, quotaClaude). coverage les reçoit aussi.
export async function limits({ roots, settings }) -> [Limit]
// facultatif : les relevés de quota passés encore sur l'ordinateur, du dernier compte ou de la dernière formule seulement, au même format. since : ms, rien de plus ancien n'est utile.
export async function history({ roots, since }) -> [Limit]
```
Lecture en flux et incrémentale (reprise à `offset`, dernière ligne incomplète laissée pour plus tard). Un fichier inchangé ne produit rien. Une ligne illisible est ignorée. Un gros fichier peut être rendu en plusieurs lots.

Un appel présent dans deux journaux (session reprise ou copiée) appartient au premier lu : il reste si le second est réécrit sans lui. Limite : si c'est le premier qui est réécrit sans lui, l'appel disparaît, même si le second le contient encore.

## Event : un appel au modèle

```js
{
  id,            // stable et unique ; le magasin fait un upsert et garde la version au plus grand `output`
  ts,            // ms epoch. Avant 2020 : refusé. Après demain : gardé, mais absent de tous les chiffres tant que ce jour n'est pas venu
  source,        // id du lecteur ('claude-code', 'codex', 'gemini-cli', 'opencode'…), ou 'chatgpt' | 'claude-ai' pour un import
  provider,      // 'anthropic' | 'openai' | 'google' | 'autre'
  surface,       // app d'origine : 'Claude Desktop', 'Codex Desktop', 'CLI'...
  model,         // id brut
  project,       // nom lisible (worktrees rattachés au dépôt parent)
  projectPath,   // dossier ou null
  sessionId, sessionTitle, // titre ou null
  kind,          // 'main' | 'subagent' | 'review'
  input,         // tokens d'entrée HORS cache
  cacheRead, cacheWrite5m, cacheWrite1h,
  output,        // sortie totale, raisonnement compris
  reasoning,     // part de output
  webSearches,   // nombre
  speed,         // 'standard' | 'fast' (ou autre palier observé)
  quality,       // 'measured' | 'estimated'
}
```
Le jour et l'heure d'un appel sont calculés quand il est lu, dans le fuseau du Mac à ce moment, puis figés. Après un voyage, les appels déjà lus gardent l'ancien fuseau et les nouveaux prennent le nouveau : autour de minuit, une même soirée peut se partager entre deux jours. Relire un journal entier remet ses appels au fuseau actuel.

## CoverageItem
```js
{ id, label, provider, status /* 'measured'|'estimated'|'uncovered' */, detail /* phrase courte, factuelle */, action /* null | {label, url?|kind} | {label, kind: 'reglage', patch} : le bouton enregistre ce réglage puis relance l'analyse */ }
```

## `data/pricing.json`
```js
{ checkedAt: 'AAAA-MM-JJ', currency: 'USD', unit: 'per_million_tokens',
  models: [{ id, label, provider, aliases: [], // correspondance exacte, puis préfixe le plus long
    source: 'https://…', note: null,
    approx: false, // true si le modèle n'a pas de tarif API publié et qu'on utilise un voisin
    periods: [{ from: null /* ou date ISO */, input, cacheRead, cacheWrite5m, cacheWrite1h, output,
      longContext: null /* ou { above: 272000, input, cacheRead, cacheWrite5m, cacheWrite1h, output } : seuil sur l'entrée totale d'UN appel, cache compris */,
      fast: null /* ou { input, cacheRead, cacheWrite5m, cacheWrite1h, output }, avec son propre longContext s'il existe ; `ultrafast` de même */ }] }],
  webSearch: { anthropic: 0, openai: 0 }, // USD par recherche
  plans: [{ id, provider, label, monthlyUsd, source, // abonnements publiés, proposés dans les réglages
    week, session, fable }], // facultatifs, publiés par le fournisseur : quota par semaine et par 5 heures en multiples de la plus petite formule (session: 0 = sans limite), part de la semaine ouverte à Fable (0 = non inclus)
  promos: [{ provider, from, to, factor, source }] // facultatif : quotas élargis pour un temps ; factor 2 : l'usage y compte pour moitié
}
```

`loadPricing()` rend les tarifs livrés avec l'app, ou ceux reçus du dépôt si leur `checkedAt` est plus récent. **Une correction n'arrive donc chez les gens que si `checkedAt` avance** par rapport à la version de l'app qu'ils ont.

Un fichier reçu est contrôlé par `checkPricing()` (`src/pricing.js`), qui n'en garde que les champs connus. Il est refusé en entier si : une unité, un fournisseur ou une date n'est pas reconnu, `checkedAt` est à plus de deux jours dans le futur, un prix n'est pas un nombre fini supérieur à zéro (plafond : 10 000 $ par million), un nom de modèle ou un alias est en double, les périodes ne commencent pas par `null` ou ne se suivent pas, une source n'est pas en `https://`, un texte ou une liste dépasse sa taille, ou plus d'un quart des modèles en service a disparu.

## Requêtes vers Internet

Chez GitHub, chez Promethee si la personne y relie son compte, et sur le site de Maxxed si elle écrit un message. Nulle part ailleurs.

### GitHub

Deux lectures (`GET`), faites par `src/updates.js` si `package.json` a un champ `repository` :

1. `https://raw.githubusercontent.com/<compte>/<nom>/main/data/pricing.json` : les tarifs ;
2. `https://api.github.com/repos/<compte>/<nom>/releases/latest` : le numéro de la dernière version. Rien n'est téléchargé ni installé tant que personne ne clique sur « Installer ».

- **Quand** : toutes seules si le réglage `updates` est activé (il l'est au départ), au lancement puis une fois par jour, une heure après un échec. Et quand on clique sur « Vérifier » (`POST /api/updates`).
- **Ce qui part** : l'adresse, un `User-Agent: Maxxed` identique pour tout le monde, et ce que toute requête montre à GitHub (l'adresse IP). Ni usage, ni nom, ni identifiant, ni version de l'app, ni cookie.
- **Limites** : dix secondes et 1 Mo par réponse. Un tarif refusé, une panne ou l'absence de réseau laissent les tarifs en place. Un 404 (dépôt privé, aucune version publiée) n'est pas une erreur.
- **Couper** : le réglage `updates: false`. Plus aucune requête ne part sans un clic ; les tarifs déjà reçus restent.
- **Installer** : dans l'app Mac, le bouton lance `install.sh`, livré dans l'app, le même que la commande du Terminal. Il lit `SHA256SUMS` et l'archive sur GitHub, vérifie la somme et la signature, ferme l'app, l'échange et la rouvre ; en cas d'échec, l'ancienne revient. Le journal est dans le dossier temporaire du Mac (`maxxed-maj.log`), effacé ensuite. L'app Mac répond à la page par `webkit.messageHandlers.mac` (`public/js/mac.js`), seulement à la page de son propre service. Sans `MAXXED_DEST`, il met à jour la copie ouverte, sinon la dernière ouverte (réglage `emplacement`, écrit par l'app), sinon celle de `/Applications`, et signale une deuxième copie restée là.
- **Tests et démos** : `TMT_UPDATE_BASE` remplace les deux hôtes et celui du site, `TMT_UPDATE_TIMEOUT` le délai en ms. `TMT_UPDATE_BASE=http://127.0.0.1:9` lance l'app comme hors ligne. `TMT_WSL` remplace `\\wsl$` par un dossier, ou coupe la lecture de WSL s'il est vide.

De nouveaux tarifs sont écrits d'un coup dans le dossier de données, puis l'analyse suivante recalcule les coûts qui changent, sans relancer l'app.

### Site de Maxxed

`GET /api/retour` → `{ version, system }`, ce qui accompagnera le message ; rien ne part. `POST /api/retour` avec `{ kind /* probleme, idee ou autre */, message /* 10 à 3000 caractères */, email /* facultatif */, lang }` → `{ ok: true }`, 400 si un champ est faux, 502 si l'envoi a échoué (`src/retour.js`).

- **Quand** : seulement au clic sur « Envoyer », dans la fenêtre ouverte par l'insecte au bas de la colonne.
- **Ce qui part** : le message, l'e-mail s'il est rempli, la langue, la version de Maxxed et celle du système, affichées dans la fenêtre avant l'envoi. Aucun chiffre, projet ni journal. `site/api/retour.mjs` en fait un mail et ne garde rien.

### Promethee

Rien tant que la personne n'a pas cliqué sur « Relier » : aucune requête. Ensuite, `src/promethee.js` et `src/promethee/` parlent à `https://mcp.promethee.io` et au serveur de connexion de Promethee (`https://qnnqnfitlaffcadtunuk.supabase.co` ou `https://auth.promethee.io`). Ces adresses sont fixées dans le code ; une autre, ou une redirection, arrête tout.

- **Quand** : à la connexion, puis toutes les 10 min si une fenêtre est à l'écran, toutes les heures sinon, et à la demande (`POST /api/promethee/sync`). Une lecture de plus si le premier usage connu recule.
- **Ce qui part** : le jeton de la personne, `User-Agent: Maxxed`, les dates à lire. Si elle active le bilan, une ligne par jour avec un temps et des montants, ajoutée à la note de la veille. Ni titre, ni modèle ; le nom des projets du jour seulement si elle l'active aussi.
- **Limites** : 15 s et 4 Mo par réponse. Un jeton refusé est renouvelé une fois ; s'il l'est encore, la connexion est à refaire.
- **Couper** : `DELETE /api/promethee` efface la connexion et tout ce qui a été lu.
- **Tests et démos** : `TMT_PROMETHEE` remplace le service, par une adresse de ce Mac seulement (`outils/faux-promethee.mjs`) ; `TMT_PROMETHEE_TIMEOUT` change le délai, en ms.

Détail : [PROMETHEE.md](PROMETHEE.md).

### Quotas, par les commandes officielles

Rien tant que la personne ne l'a pas activé dans Réglages, « Quotas ». Maxxed n'interroge alors ni OpenAI, ni Anthropic, ni Google : il lance `codex app-server`, `claude --print /usage` ou `agy usage --json`, et c'est l'outil qui pose la question avec sa propre connexion.

- **Quand** : toutes les 30 min au plus pour Codex et Claude, et seulement si aucun relevé plus récent n'est déjà sur l'ordinateur ; toutes les 10 min au plus pour Antigravity.
- **Ce qui part** : la question de l'outil sur le quota. Ni projet, ni titre, ni conversation. Maxxed n'ouvre ni jeton, ni cookie, ni trousseau, et retire de l'environnement des commandes les clés et jetons qui y seraient.
- **Où** : un dossier à part, `<données>/commandes`, où aucune page de connexion ne peut s'ouvrir. Une erreur est dite avec les mots de Maxxed : la sortie d'une commande peut nommer le compte.
- **Couper** : le même interrupteur. Le relevé demandé est oublié.

## Sécurité

Le service écoute sur 127.0.0.1 et refuse (403) toute requête dont l'hôte, l'origine ou `Sec-Fetch-Site` n'est pas le sien : un site ouvert dans le navigateur ne peut ni lire ni modifier les données.
Une seule adresse échappe aux contrôles d'origine et de `Sec-Fetch-Site`, car on y arrive depuis la page de Promethee : `GET /promethee/retour`. L'hôte y est contrôlé comme ailleurs, il faut une vraie navigation (ni image, ni cadre, ni script), et rien ne se passe sans le `state` à usage unique de la demande en cours, valable 10 minutes. La page rendue ne reprend aucun texte de l'adresse.
Les jetons de Promethee ne sont jamais rendus par l'API, ni écrits dans la base ou un journal. Le titre d'une session est du texte libre : à afficher comme texte, jamais comme HTML.
Toute adresse sous `/api/` demande aussi la clé du service (`Maxxed-Cle` en en-tête, ou le cookie de la page), car 127.0.0.1 est ouvert aux autres comptes et aux autres apps de l'ordinateur. L'app tire une clé neuve à chaque ouverture et la donne dans `TMT_CLE`, que le service retire aussitôt de son environnement. La page s'ouvre avec `?cle=` : le service répond par un cookie `HttpOnly`, `SameSite=Strict`, au nom du port, et renvoie vers la même adresse sans la clé. Lancé à la main (`npm start`), le service tire sa clé lui-même et écrit l'adresse complète dans le terminal.
Ce que la clé n'arrête pas : un programme lancé par la même personne, qui peut de toute façon lire ses fichiers.
Les fichiers écrits par le service ne sont lisibles que par la personne (`umask` 077).
Les corps sont bornés. Une image n'est acceptée et servie que d'après ses octets (PNG, JPEG, WebP ; jamais de SVG), et les fichiers du portrait viennent d'une liste fermée.

## API HTTP (127.0.0.1 seulement)

Une erreur vaut `{ error: 'phrase à afficher' }`, avec un code 4xx ou 500. Une panne de la base ou du disque dit sa cause : 507 (disque plein), 503 (occupée, abîmée, droits refusés).

`GET /api/overview?from=AAAA-MM-JJ&to=AAAA-MM-JJ&source=&project=&model=` (dates locales incluses ; filtres facultatifs ; sans dates : 30 derniers jours)
```js
{ range: {from, to, days},
  totals: T, previous: T,                 // previous : période de même durée juste avant
  daily: [{ date, bySource: { 'claude-code': {cost, tokens}, codex: {...} }, cost, tokens }], // tous les jours, zéros compris
  bySource: [{ key, label, ...T }], byModel: [{ key, label, provider, approx, unpriced, ...T }],
  byProject: [{ key, label, sources: [], ...T }], byKind: [{ key, label, ...T }],
  heatmap: [[weekday 0=lundi, hour, cost]],
  subscriptions: [{ provider, label, monthlyUsd /* null si non réglé */, days /* jours comptés, depuis le premier usage couvert */, periodUsd, apiCost, ratio, saved, readable /* absent, ou false : service payé dont l'usage n'est pas lisible ici */ }],
  filters: { sources: [{key,label}], projects: [{key,label}], models: [{key,label}] } }
T = { cost, input, cacheRead, cacheWrite, output, reasoning, tokens, calls, sessions,
      costParts: { input, cacheRead, cacheWrite, output, other }, cacheSavings, estimatedCost /* imports seulement ; tarif approché : byModel[].approx */, unpricedTokens }
```
`subscriptions` ne compte que les outils payés par l'abonnement (`COVERED` dans `src/queries.js`) : Claude Code, claude.ai et le cloud de Claude ; Codex et ChatGPT ; Gemini CLI. Une source à clé API ou à plusieurs fournisseurs (`opencode`…) reste dans les totaux et les graphiques, jamais dans le ratio. Les autres abonnements (`settings.others`) suivent, avec `provider: 'autre'` : leur prix compte toujours, leur multiple seulement si l'outil tient un journal lisible (`OTHERS`).

`GET /api/sessions?…mêmes filtres&limit=50&offset=0&sort=cost|recent&q=` → `{ total, items: [{ id, title, source, project, models: [], start, end, ...T }] }`
`GET /api/raisons?…mêmes filtres&limit=5` → voir « Raisons » :
```js
{ cost /* des sessions dont les appels se lisent un par un */, aside /* le reste : cloud, imports, outils à cumul */, spared /* évitable, tout corrigé à la fois */,
  causes: [{ id: 'contexte'|'cache'|'rapide'|'modele', usd, sessions, pause? }], // recalculées chacune seule : elles se recoupent. `modele` n'est jamais dans spared
  items: [{ ...session, why: W }] } // les plus chères d'abord
W = { main /* une cause, ou null : rien à redire */, saved /* USD, pour main */, spared, causes: { contexte, cache, rapide }, alt /* null | { model, id, label, kind: 'recent'|'cran', usd, cost } */,
  calls, over /* appels au-delà de 150 k */, back /* reprises après une pause */, swap /* changements de modèle */, pause /* la pause pèse plus que les changements */, fast, context /* moyen */, peak }
```
Avec `session=<id>&de=<source>` : le `W` de cette session, ou `null`.
`GET /api/coverage` → `{ items: [CoverageItem], imported, firstEvent, lastEvent }`. L'inventaire est refait en tâche de fond après chaque analyse, la requête rend le dernier connu.
`GET /api/limits` → `[{ provider, minutes, used: 0..100, resetsAt: ms | null, at: ms, model?, label?, full? }]` (`model` : quota propre à un modèle ; `label` : nom à afficher à la place de celui du fournisseur), dernier relevé de quota de chaque abonnement. `full`, pour une semaine : l'heure où le quota sera plein au rythme des derniers jours, `null` s'il ne le sera pas, absent quand les relevés ne permettent pas de le dire.
`GET /api/conseil` → ce que valent les formules payées, au vu des quotas relevés. Voir « Conseil d'abonnement ».
```js
{ lead: { kind: 'grand'|'petit'|'cher'|'garder'|'attente'|'aucun', provider /* l'abonnement dont on parle, ou null */ },
  plans: [{ provider, plan: { label, monthlyUsd }, verdict: 'grand'|'petit'|'plein'|'bon'|'marge'|'cher'|'attente'|'vide'|'libre', why /* 'deborde'|'fable'|'juste'|'session', ou absent */,
    weeks: [{ from, to, used, full, current, partial /* relevée trop tôt : elle vaut au moins ça */ }], top, full /* semaines pleines */, known, needed,
    other /* la formule comparée */, line: { label, share } /* le quota de la formule d'en dessous, en % de celui-ci, ou null */ }] }
```
`GET /api/alertes` → `[{ id, title, text }]`, ce que l'app doit annoncer maintenant, dans la langue réglée ; vide si `quotaAlerts` est coupé. `POST /api/alertes` : `{ id }` → `{ ok }`, une fois la notification partie : elle ne revient plus. Voir « Alertes de quota ».
`GET /api/pricing` → les tarifs en service, au format de `pricing.json`
`GET /api/agents` → `[{ id, label, provider, url, found, sessions, lastUsed }]`, dans l'ordre de `readers`. Un lecteur en panne donne `found: false`.
`GET /api/settings`, `PUT /api/settings` →
```js
{ subscriptions: [{ provider, label, monthlyUsd }], // toujours anthropic, openai et google
  others: [{ id /* celui de pricing.services, ou null */, label, monthlyUsd }], // la liste envoyée remplace l'ancienne, 30 au plus
  displayCurrency: 'USD'|'CHF'|'EUR', fxRate: 1,    // unités affichées pour 1 USD, saisi à la main
  welcomed: false, // accueil terminé ; vrai d'office si un abonnement était réglé avant que l'accueil existe
  updates: true,   // voir « Requêtes vers Internet »
  language: 'fr'|'en', // 'fr' au départ, ou la langue de l'ordinateur sur une installation neuve (`TMT_LANGUE`, donné par les apps) ; en anglais, la page et les textes des réponses sont traduits (docs/INTERFACE.md, « Langue »)
  menuBar: 'cout'|'tokens'|'quota'|'icone', // ce que montre la barre des menus
  focusInvite: true, // proposer de relier Promethee dans l'aperçu ; false après « Ne plus proposer »
  quotaAntigravity: false, // true : la personne accepte que l'app lance « agy usage », qui interroge Google avec sa propre connexion
  quotaChatgpt: false,     // true : même accord pour « codex app-server », qui interroge OpenAI
  quotaClaude: false,      // true : même accord pour « claude --print /usage », qui interroge Anthropic
  quotaAlerts: true,       // prévenir à 80 % et 95 % de la semaine, et si l'on va tomber à court
  semaineVue: null, // lundi de la dernière semaine dont le bilan s'est présenté, 'AAAA-MM-JJ'
  aurasVues: null, // { serie, jour, total } : le plus haut palier déjà vu dans chaque famille, de 0 à 7 ; une valeur plus basse ne le fait pas redescendre
  profile: { name /* 40 caractères au plus, '' possible */, avatar /* 'photo' | 'jeton:0'…'jeton:7' | 'carreaux:…' | 'portrait' | null */, own /* le dernier avatar composé, ou null */,
    stamp /* change avec la photo, null sans photo */, portrait /* portrait animé présent sur ce Mac */ } }
```
`PUT` accepte un objet partiel, `profile` compris : une clé absente garde sa valeur, un fournisseur absent de `subscriptions` aussi. `stamp` et `portrait` sont ignorés à l'écriture. Une valeur fausse est refusée (400) sans rien changer. Tant que rien n'est choisi, `avatar` vaut `'portrait'` si le portrait est là, sinon `null`. Un avatar composé s'écrit `carreaux:<91 chiffres>:<yeux 0 à 5>` : une case par chiffre (0 vide, 1 encre, 2 vert, 3 corail, 4 citron), colonne après colonne, de bas en haut.
`GET /api/avatar` → la photo, ou 404. `PUT /api/avatar` : l'image brute (PNG, JPEG ou WebP, 2 Mo au plus ; 413 ou 415 sinon), choisie aussitôt comme avatar → réglages. `DELETE /api/avatar` l'efface du disque → réglages.
`GET /api/portrait/<fichier>` → un des huit fichiers du portrait, ou 404.
`GET /api/updates`, `POST /api/updates` (vérifie tout de suite) →
```js
{ enabled, repo /* 'compte/nom' ou null */, version /* de package.json */, latest /* dernière version publiée ou null */, newer: false,
  url /* page des versions */, command /* curl … install.sh | bash */, // null sans dépôt
  error /* pourquoi la dernière version n'a pas pu être lue, ou null */,
  pricing: { checkedAt, bundled /* tarifs livrés avec l'app */, lastCheck /* dernier essai, ms ou null */, error /* phrase courte ou null */ } }
```
`latest` ignore les brouillons, les préversions et les étiquettes qui ne sont pas un numéro (`v1.10.0`). `pricing.error` ne parle que des tarifs et sert à informer dans les réglages, pas à alerter.
`GET /api/status` (`?vue=1` : une fenêtre est à l'écran, le service lit les journaux toutes les 10 s au lieu d'une fois par minute) → `{ scanning, quiet, progress: 0..1, lastScan: ms, error, version, firstEvent, firstDay, cloud }` (`error` : phrase à afficher ou null, qui sert aussi à dire une fois qu'une base abîmée a été réparée, pendant dix minutes à partir du premier `?vue=1` ; `quiet` : lecture automatique, à ne pas signaler ; `firstEvent` : le premier appel lu ; `firstDay` : le premier jour compté, fils cloud datés compris, où commence « Tout » ; `version` ne change que si les données ont changé, et jamais pendant une analyse : la page ne se redessine pas sinon) ; `POST /api/rescan`
`GET /api/cloud` → `{ reports: [{ project, ts, threads, onMac, partial, tokens, cost, costLow, undated /* part sans aucune date */, start /* jour donné par la personne, ou null */ }] }`
`POST /api/cloud` : `{ text }`, un ou plusieurs rapports d'usage de projets Claude collés tels quels → `{ imported: [...] }`. Le plus récent de chaque projet remplace l'ancien.
`DELETE /api/cloud?project=` → `{ reports }`
`PUT /api/cloud/dates` : `{ dates: { projet: [{ name, from, to }] } }` → `{ reports }`. Remplace les dates connues par fil, gardées dans la base et jamais dans le dépôt. `from` et `to` sont deux jours (`2026-12-20`), ou deux heures avec leur fuseau (`2026-12-20T14:03:00Z`), jamais un mélange. Le coût d'un fil est réparti à parts égales entre ses deux jours, ou entre ses deux heures sans dépasser celle du rapport. Les titres sont comparés aux espaces près.
`PUT /api/cloud/start` : `{ project, from }` → `{ reports }`. Le jour où un projet sans aucune date a commencé (`from` vide pour l'oublier) : ses fils sont répartis de ce jour à celui du rapport. Une date de fil connue l'emporte.
`GET /api/total` → `{ openai, anthropic, google, autre, at, tarifs }`, coût mesuré depuis le début, sans rien d'estimé. `tarifs` : empreinte des prix appliqués ; deux totaux aux empreintes différentes ne se comparent pas.

`GET /api/groups` → `{ groups: [{ from, to }] }` : projets rangés sous un autre nom, à la lecture seulement.
`POST /api/groups` : `{ from, to }` ; `DELETE /api/groups?from=` les sépare.

Ces rapports n'ont pas de date. Un fil sans date connue est réparti sur la période de son projet, du premier fil daté à la dernière activité connue ; `sessions[]` le marque `loose: true`. Si rien n'est daté dans le projet, ses fils (source `claude-cloud`, modèle `cloud:<famille>`) n'entrent dans `overview` et `sessions` qu'avec `cloud=1`, que l'interface ajoute pour « Tout ». `overview.cloud` vaut `{ included, projects, cost, costLow }` et `subscriptions[].undatedCost` donne leur part.
Les fils datés entrent dans les jours. Datés au jour, ils ne valent qu'à la semaine près : ils sont écartés des périodes de moins de sept jours (`cloud.skipped`). Datés à l'heure, ils comptent dans toutes les périodes, et `sessions[]` les marque `exact: true`, avec `start` et `end` pour leurs deux heures dans la période. Aucun n'entre dans `heatmap`, sauf ceux datés à l'heure quand la période est une seule journée. `cloud.weekly`, `cloud.timed` et `cloud.loose` donnent le coût affiché de chaque sorte, `cloud.undated` celui des projets sans aucune date ; `cloud=0` écarte tout le cloud.

`POST /api/import` : `{ path }`, un `conversations.json` déjà décompressé (export ChatGPT ou claude.ai) → `{ imported, source }`. 500 Mo au plus par fichier ; un export coupé, trop gros, protégé par un mot de passe ou d'un autre format reçoit un 400 qui le dit

`GET /api/promethee`, `PUT /api/promethee` (`{ note: true|false }`), `DELETE /api/promethee` (se déconnecter et tout effacer), `POST /api/promethee/sync` (lit maintenant, répond à la fin) →
```js
{ status: 'off'|'attente'|'on'|'expire', since /* ms ou null */, lastSync /* ms ou null */, sessions /* gardées sur ce Mac */,
  error /* phrase courte ou null */, note: false, apercu /* bilan d'aujourd'hui si la journée s'arrêtait là, ou null */, lastNote /* 'AAAA-MM-JJ' du dernier bilan écrit, ou null */ }
```
`POST /api/promethee/connect` → `{ url }`, la page de Promethee à ouvrir dans le navigateur, valable 10 minutes. Sans connexion, `sync` et `note: true` répondent 409.
`GET /api/focus?…mêmes filtres que overview` →
```js
{ linked, range: {from, to, days}, totals: F, daily: [{ date, ...F, bySource: { [source]: cost } }], // tous les jours, zéros compris ; bySource : le coût pendant le focus
  sessions: [{ id, task, start, end, sources: [{ key, label, cost }], projects: [{ label, cost }], ...F }] } // 200 au plus, les plus récentes d'abord ; les plus chères avec `sort=cost`
F = { seconds /* focus sans les pauses */, cost, tokens /* pendant le focus */, estimated /* la part de cost estimée pour le cloud */, perHour /* null sous 5 min */, dayCost /* tout le coût de la période, fils cloud datés compris */, sessions }
```
Mesuré, plus la part des fils cloud datés qui tombe pendant le focus (`cloud=0` les écarte) ; jamais d'import. `sessions[]` et le bilan restent mesurés : `estimated` y vaut 0. Les filtres portent sur le coût, jamais sur le temps. `sessions[]` ne compte que la part de chaque session comprise dans la période. Règles de calcul : [PROMETHEE.md](PROMETHEE.md).

## Alertes de quota

`src/alertes.js` décide, l'app Mac ou Windows affiche. Rien de plus n'est lu ni demandé : tout vient des relevés de `limits`, notés dans la base sous la clé `alertes`.

- **Quoi** : les quotas de la semaine (`minutes: 10080`), celui d'un modèle compris. 80 %, 95 %, et la prévision. Chacun une fois par quota et par semaine ; un premier relevé à 97 % ne donne qu'une alerte.
- **Semaine** : reconnue à sa remise à zéro, à deux heures près. Deux comptes lus tour à tour gardent chacun ce qui leur a été dit, et une remise à zéro qui glisse n'en fait pas une nouvelle.
- **Relevé périmé** : muet après une heure, après 15 minutes si la remise à zéro est inconnue, et dès que la remise à zéro est passée.
- **Prévision** : la hausse des deux derniers jours, ou du dernier, donc des jours entiers, nuit comprise. Elle se tait s'il manque un relevé près du début de ces jours, sans remise à zéro connue, ou avant un jour de recul. Seule, elle n'est dite qu'à partir de 50 % et si le quota finit au moins six heures trop tôt ; sinon elle complète l'alerte des 80 %.
- **App** : elle demande `GET /api/alertes` chaque minute, affiche, puis confirme. Sans autorisation de macOS, rien n'est confirmé : l'alerte attend, puis se périme. Sous Windows, une bulle envoyée en « Ne pas déranger » est perdue, centre de notifications compris, et rien ne le signale à l'app.

## Raisons

`src/raisons.js` dit pourquoi une session a coûté cher. Il relit ses appels un par un dans la base, et chaque économie est le même appel repassé dans `costOf` sans le défaut. Rien n'est supposé sur le travail fait.

- **Contexte trop long** : au-delà de 150 000 tokens, la relecture en trop, tarif « contexte long » compris. L'estimation est prudente : un fil relancé repart de bien plus bas que ce plafond, ce qui compense son redémarrage.
- **Cache perdu** : le fil continue (contexte à 80 % au moins du précédent), mais 20 % ou plus de ce qui était en cache est payé de nouveau. Compté après une pause plus longue que la durée du cache, ou après un changement de modèle. Durée : 1 h ou 5 min pour Claude, selon le cache réellement écrit, 30 min pour OpenAI, 1 h ailleurs ([Claude Code](https://code.claude.com/docs/en/prompt-caching), [OpenAI](https://developers.openai.com/api/docs/guides/prompt-caching)). Une perte sans pause vient du fournisseur : elle n'est pas comptée.
- **Mode rapide** : l'écart avec le tarif normal.
- **Modèle** : les mêmes tokens avec le plus récent de la famille s'il coûte moins, sinon un cran en dessous (Opus vers Sonnet, Astra vers Sol), jamais vers un petit modèle. C'est un choix, pas un gaspillage : toujours à part. **Dans `pricing.json`, le modèle le plus récent d'une famille vient en premier.**
- **Raison principale** : la plus grosse économie, si elle dépasse 10 % du coût. Un cran en dessous ne passe devant que si rien d'autre n'atteint ces 10 %. Sous 3 %, rien à redire.
- **Sans raison** : le cloud, les imports, et les outils qui ne notent qu'un cumul (`SUMMED` dans `src/queries.js`). Les événements `cc-hidden:*` ne sont pas jugés.
- **Coût du calcul** : aucun tant que la vue Sessions ou une fiche n'est pas ouverte. Ensuite, dans un fil à part (`src/raisons-worker.js`), et seulement pour les sessions qui ont bougé. Environ une seconde pour 130 000 appels la première fois, quelques millisecondes après. Rien n'est écrit dans la base.

## Conseil d'abonnement

`src/conseil.js` juge, la page écrit les phrases. Un coût au tarif API ne dit pas si une formule plus petite aurait suffi : le conseil part des **quotas relevés**, et se tait quand ils manquent.

- **Relevés** : ceux de `limits`, gardés 40 jours dans la base (clé `releves`), avec la formule du moment. La première fois, `history` rend ceux du dernier mois encore sur l'ordinateur. Rien de plus n'est demandé à personne. Changer de formule repart de zéro, sauf dans la journée : c'est alors une correction.
- **Semaine connue** : son dernier relevé est à moins d'un jour de la fin. L'usage lu ensuite est ajouté, au rythme du reste de la semaine. Une semaine relevée trop tôt vaut « au moins ».
- **« Trop grand »** : trois semaines connues au moins, sur vingt jours, sans trou. Rapportée aux multiples publiés, la plus grosse doit tenir dans 90 % de la formule plus petite. Une promotion est défaite, deux morceaux de semaine séparés par une remise à zéro offerte s'ajoutent, et l'usage de Fable doit tenir dans la part que la formule lui ouvre.
- **Limite par 5 heures** : les relevés ne la montrent pas en entier. Un dépassement vu écarte la formule ; sinon la page dit que la semaine tient, et que cette limite reste à vérifier.
- **« Trop petit », « Bien rempli »** : quota plein deux semaines sur les trente derniers jours, dont une récente.
- **Sans multiple publié** (OpenAI, Google) : jamais « trop grand ». « De la marge » sous la moitié du quota, et « Peu rempli » si l'usage lu vaut en plus moins que le prix.
- **La phrase du haut** : une économie d'abord, puis un quota trop petit, puis un abonnement peu rempli. « Tu gagnes à garder les deux » demande que chacun vaille plus que son prix au tarif API.

## Résumé par jour

La table `summary` garde une ligne par jour, heure, modèle, projet et session. Chaque écriture note les jours touchés dans `stale_days`, dans la même transaction ; `store.refresh()` ne recalcule que ceux-là et leur donne un nouveau numéro dans `revisions` (les titres de sessions ont le leur, `titres`). `src/queries.js` garde le résumé en mémoire et ne relit que les jours dont le numéro a changé : un appel de plus ne coûte pas la relecture de tout l'historique. Pendant une analyse, le service met `refresh` en pause ; c'est elle qui résume, à la fin. Quand les tarifs changent, seuls les appels dont le coût change sont réécrits, par paquets, pour que l'app réponde pendant ce temps. Les réponses de `overview` sont gardées en mémoire jusqu'au prochain changement de données.
