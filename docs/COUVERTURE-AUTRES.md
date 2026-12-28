# Les autres agents : ce qui est mesuré, ce qui manque

Formats établis d'après le code publié par chaque outil, relu en entier le 28 décembre 2026, et testés sur des journaux inventés. Droid et Antigravity ne publient pas le leur : ils ont été comparés à d'autres outils de suivi. **Aucun n'a encore été comparé à de vrais journaux.** Si un total semble faux, compare-le à la commande d'usage de l'outil (`/stats` dans Gemini CLI et Qwen Code, `opencode stats` pour OpenCode 1).

| Outil | Source | Où il écrit | Pour changer ce dossier |
|---|---|---|---|
| Gemini CLI | `gemini-cli` | `~/.gemini/tmp/<projet>/chats/` | `GEMINI_CLI_HOME` |
| OpenCode | `opencode` | `~/.local/share/opencode/opencode.db`, avant 2026 `storage/message/<session>/*.json` | `XDG_DATA_HOME` |
| Qwen Code | `qwen-code` | `~/.qwen/projects/<projet>/chats/` et `subagents/` | `QWEN_RUNTIME_DIR`, `QWEN_HOME` |
| Pi | `pi` | `~/.pi/agent/sessions/` | `PI_CODING_AGENT_DIR` |
| Oh My Pi | `oh-my-pi` | `~/.omp/agent/sessions/` et `~/.omp/profiles/*/agent/sessions/` | |
| Antigravity | `antigravity` | `~/.gemini/antigravity*/`, une base par conversation | `GEMINI_CLI_HOME` |
| Copilot CLI | `copilot-cli` | `~/.copilot/session-state/<session>/events.jsonl` | `COPILOT_HOME` |
| Cline | `cline` | extension de VS Code, `tasks/<tâche>/ui_messages.json`, puis `~/.cline/data/sessions/` | `CLINE_DATA_DIR`, `CLINE_DIR` |
| Roo Code, Kilo Code | `roo-code`, `kilo-code` | extension de VS Code, `tasks/<tâche>/ui_messages.json` | |
| Kilo CLI | `kilo` | `~/.local/share/kilo/kilo.db` | `XDG_DATA_HOME` |
| Goose | `goose` | `sessions/sessions.db` dans `~/.local/share/goose` ou `~/Library/Application Support/Block/goose` | `GOOSE_PATH_ROOT` |
| Kimi | `kimi` | `~/.kimi/sessions/` (Kimi CLI) et `~/.kimi-code/sessions/` (Kimi Code) | `KIMI_SHARE_DIR`, `KIMI_CODE_HOME` |
| OpenClaw | `openclaw` | `~/.openclaw/agents/<agent>/agent/openclaw-agent.sqlite`, avant `sessions/*.jsonl` ; archives dans `sessions/cold/` | `OPENCLAW_STATE_DIR` |
| Droid | `droid` | `~/.factory/sessions/**/*.settings.json` | |
| Mistral Vibe | `mistral-vibe` | `~/.vibe/logs/session/` | `VIBE_HOME` |
| Zed | `zed` | `~/Library/Application Support/Zed/threads/threads.db` | `XDG_DATA_HOME` (Linux) |
| Hermes | `hermes` | `~/.hermes/state.db` et `~/.hermes/profiles/*/state.db` | `HERMES_HOME` |

Les extensions sont cherchées dans VS Code, VS Code Insiders, VSCodium, Cursor, Windsurf, Trae, Kiro et Antigravity.

Tout est lu sans rien modifier. Une session effacée ou réécrite par l'outil reste comptée : les appels ont eu lieu. Ce sont les identifiants stables qui évitent les doublons.

Quand une correction change ce qu'un lecteur compte, son numéro de `version` augmente : ses journaux sont relus en entier et leurs anciens événements remplacés.

Les variables de la dernière colonne, définies dans le shell, ne sont pas vues par l'app ouverte depuis le Finder. Un dossier ou un journal illisible est sauté, signalé dans la couverture et réessayé à chaque passage.

Sauf Gemini CLI et Antigravity, ces outils acceptent plusieurs fournisseurs, souvent avec une clé API. Leur usage entre dans les totaux, jamais dans la comparaison avec un abonnement. Celui qui fait tourner Claude Code ou Codex à travers un autre outil n'est compté qu'une fois, dans Claude Code ou Codex.

## Ramener les compteurs à la même forme

Dans l'app, l'entrée exclut le cache et la sortie comprend la réflexion.

| Outil | Cache lu | Réflexion |
|---|---|---|
| Gemini CLI | compris dans `input` : retiré | à part (`thoughts`) : ajoutée. Le retour des outils (`tool`) est ajouté à l'entrée |
| Qwen Code | compris dans `promptTokenCount` : retiré | selon le fournisseur : la sortie vaut `totalTokenCount - promptTokenCount` |
| Pi | à part | comprise dans `output`. `cacheWrite1h` est une part de `cacheWrite` |
| Copilot CLI, Goose, Cline au nouveau moteur | compris dans l'entrée, comme le cache écrit : retirés | comprise dans la sortie |
| Cline | à part | comprise dans la sortie |
| Roo Code, Kilo Code | compris dans l'entrée depuis le 2 novembre 2025 (Roo Code 3.29.5) : retiré. Avant, à part, sauf pour les API d'OpenAI | comprise dans la sortie |
| Kimi, OpenClaw, Oh My Pi, Droid, Zed, Hermes | à part | comprise dans la sortie |
| Mistral Vibe | compris dans l'entrée : retiré | comprise dans la sortie |
| OpenCode, Kilo CLI | à part depuis la 1.0.62 d'OpenCode. Avant : compris, sauf pour Anthropic et Bedrock | à part depuis la 1.3.16. Avant : comprise, sauf chez Google. `total`, noté depuis la 1.1.57, tranche |

## Gemini CLI

- Un journal `.jsonl` par session (`.json` avant 2026). Un message est réécrit avec le même `id` quand ses outils ont répondu : compté une fois. Un message retiré par un retour en arrière reste compté.
- Sous-agents : `chats/<session parente>/<id>.jsonl`, rattachés à la session de départ.
- Projet : `.project_root`, sinon `projects.json`. Les anciens dossiers portent l'empreinte SHA-256 du chemin.

Ce qui manque :

- Choix automatique du modèle, compression, résumés, recherche web et tentatives échouées : aucun décompte écrit.
- Le modèle noté peut être celui demandé, pas celui qui a répondu.
- Gemini CLI efface ses sessions après 30 jours par défaut. L'app garde ce qu'elle a déjà lu, pas ce qui avait disparu avant.

**Abonnements** : depuis le 18 juin 2026, Google AI Pro et Ultra ne donnent plus accès à Gemini CLI, remplacé par Antigravity CLI. Restent Gemini Code Assist Standard et Enterprise, et les clés API payantes ([annonce](https://developers.googleblog.com/an-important-update-transitioning-gemini-cli-to-antigravity-cli/), [détail](https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals)).

## OpenCode

- Base SQLite `opencode.db`, ou `opencode-<canal>.db`. Tables `message` et `session` en version 1, `session_message` et `session_v2` en version 2. La version 2 garde les anciennes tables et reprend leurs messages avec les mêmes identifiants : chacun est compté une fois.
- Quand OpenCode est fermé, la base est ouverte comme un fichier figé (`immutable=1`) : sinon SQLite laisserait un `-wal` et un `-shm` à côté. Quand il écrit, elle est ouverte en lecture seule normale, qui ne le bloque pas.
- Un fork recopie les messages sous de nouveaux identifiants, mais garde leur date. Ceux qui précèdent la création de la session sont donc ignorés.
- Fournisseur et modèle viennent du message. `claude-agent` est ignoré : il fait tourner Claude Code, qui tient ses propres journaux.
- Les noms des passerelles (`anthropic/claude-…`, `us.anthropic.…-v1:0`) sont ramenés à ceux du fabricant pour trouver leur tarif.

Ce qui manque :

- Titres écrits par un modèle.
- Avant la 0.15, un message pouvait regrouper plusieurs appels, et seul le dernier est noté.
- Un fork dont la session d'origine a été effacée avant la première lecture perd les appels recopiés.
- Une session commencée avant la 1.0.62 et continuée après garde sa première version : son entrée peut être sous-estimée.

## Qwen Code

- Un journal par session, déplacé dans `chats/archive/` à l'archivage. Sous-agents dans `subagents/<session>/agent-*.jsonl`.
- Une branche recopie les messages avec le même `uuid` et un champ `forkedFrom` : comptés dans la session d'origine.
- Appels annexes (titres, résumés) : visibles seulement dans des lignes de télémétrie, non comptés.

## Pi

- Format [documenté par Pi](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/session-format.md). Compactions, résumés de branche et appels faits par des outils sont comptés. Ces derniers ne nomment pas leur modèle, donc restent sans tarif.
- Un fork recopie les messages tels quels : ceux qui précèdent sa création sont ignorés si la session d'origine est là.
- L'identifiant d'un appel vient de son heure, de son modèle et de ses compteurs : ceux de Pi sont retirés au sort quand une ancienne session est convertie.

## Antigravity

- App et CLI gardent une base SQLite par conversation, où chaque réponse est un message protobuf. Le format n'est pas publié : les numéros de champs viennent de [tokscale](https://github.com/junhoyeo/tokscale) et de [CodexBar](https://github.com/steipete/CodexBar). Une réponse dont les compteurs ne se recoupent pas est ignorée.
- `gemini-default` est une étiquette d'aiguillage, pas un modèle : le nom vient alors du libellé affiché, sinon il est inconnu.
- Tout ce qui passe par Antigravity est payé par Google AI Pro ou Ultra, même quand le modèle est Claude ou GPT.
- **Quota** : désactivé au départ. Si la personne l'active dans Réglages, « Quotas », Maxxed lance `agy usage --json`, la commande de Google, toutes les dix minutes au plus. C'est elle qui se connecte ; Maxxed ne lit aucun jeton. Il faut `agy` 1.5.22 ou plus récent. Pas encore proposé sous Windows.

## Copilot CLI

- Un relevé par appel (`session.usage_record`). Les versions d'avant n'écrivaient qu'un cumul à chaque fermeture (`session.shutdown`) : seule sa hausse est comptée, à la date de la fermeture.
- L'usage est payé par l'abonnement GitHub, que Maxxed ne suit pas : il reste dans les totaux au tarif API.
- Copilot dans VS Code n'est pas lu, voir plus bas.

## Cline, Roo Code et Kilo Code

- Un dossier par tâche. Le modèle de chaque appel vient de la ligne elle-même, sinon de `task_metadata.json`, sinon de la conversation. À défaut il est inconnu, donc sans tarif.
- Les appels effacés d'une tâche avant la première lecture (`deleted_api_reqs`) ne sont pas comptés.
- Le fournisseur « Claude Code » est ignoré : Claude Code tient ses propres journaux. Roo Code et Kilo Code ne notent pas toujours le fournisseur : d'anciens appels passés par Claude Code peuvent alors compter deux fois.
- Roo Code : une compression de contexte ne note que son coût, pas ses tokens. Avec la passerelle de Vercel et Claude, il surestime l'entrée.
- Cline, nouveau moteur : une ancienne tâche reprise porte son cumul sur sa dernière réponse, et une session importée d'un autre outil garde les compteurs de celui-ci. Les deux sont ignorés. Une branche, une relance ou un retour en arrière recopie les messages avec leur identifiant : comptés une fois. Une compaction efface le décompte des messages qu'elle remplace : ce qui n'avait pas encore été lu est perdu.
- Kilo Code, depuis son passage au moteur de Kilo CLI, écrit dans `kilo.db` : ses nouvelles tâches apparaissent sous Kilo CLI. Les anciennes y sont reprises sans tokens, donc comptées une fois.

## Kilo CLI

La base d'OpenCode, sous un autre nom : même lecteur, mêmes limites.

## Goose

- Une ligne par appel dans `usage_ledger`. Les sessions d'avant cette table n'ont qu'un total, sans date : elles ne sont pas comptées.
- Les fournisseurs qui pilotent un autre agent (`claude-code`, `codex`, `gemini-cli`, `cursor-agent`, `*-acp`) sont ignorés.

## Kimi

- Kimi CLI : le relevé d'une réponse grossit sous le même `message_id`, seul le dernier compte. Sans identifiant, chez certains fournisseurs, l'heure et les compteurs en tiennent lieu. Le modèle n'est écrit que dans un fichier de réglages qui contient aussi des clés, que Maxxed ne lit pas : tokens comptés, sans tarif. Les compactions n'y sont pas notées.
- Kimi Code : une ligne `usage.record` par appel. `usageScope` dit seulement d'où il vient : un tour, la session (compaction, titre) ou une suggestion. Toutes comptent.

## OpenClaw

- Le passage des anciens journaux à la base, un fork et une remise à zéro recopient les appels, et une conversation réécrite les ajoute de nouveau sous un autre identifiant : l'heure, le modèle et les compteurs les reconnaissent.
- Quand OpenClaw pilote Codex, ses réponses ne sont comptées que si le fil n'est pas déjà dans `~/.codex/sessions` ou `archived_sessions`. Quand il pilote Claude Code, Gemini CLI ou une autre commande (`api: "cli"`), elles sont ignorées : la commande tient ses propres journaux.
- Après 30 jours sans activité, une conversation quitte la base pour `sessions/cold/<empreinte>.jsonl.zst` : ces archives sont lues. Les conversations privées, dans une base à part, ne le sont pas.
- Pas de projet : OpenClaw n'en note pas.

## Oh My Pi

Le format de Pi. Les sous-agents sont dans un dossier au nom de leur session. Les sessions compressées par `omp gc` (`.jsonl.gz`) sont lues.

- Une session importée de Claude Code ou d'Antigravity recopie leurs compteurs : ce qui précède la marque d'import est ignoré.
- Le fournisseur `antigravity-cli` est ignoré : il lance `agy`, dont les conversations sont lues avec Antigravity.
- Ce qu'OpenAI facture pour ses agents internes (`orchestration`) est noté à part : ajouté.
- Avec `PI_CODING_AGENT_DIR`, que Pi et Oh My Pi partagent, les sessions apparaissent sous Pi. Les dossiers `XDG_DATA_HOME` ne sont pas lus.

## Droid, Mistral Vibe, Zed et Hermes

Ces outils ne gardent qu'un total par session (par fil chez Zed, par session et par modèle chez Hermes). Le total est juste, sa date l'est moins :

- la première lecture place tout au dernier moment où la session a été écrite ;
- ensuite, seule la hausse est comptée, à la date de la nouvelle écriture. Tant que Maxxed tourne, l'écart est de quelques minutes ;
- un total qui baisse, après une remise à zéro, ne retire rien.

Particularités :

- **Droid** : un seul modèle par session, celui choisi en dernier. En mode automatique, le dernier pris par le routeur. La réflexion (`thinkingTokens`) est supposée comprise dans la sortie ; tokscale et ccusage l'ajoutent. Sans code public, rien ne tranche : si elle ne l'est pas, la sortie est sous-estimée.
- **Mistral Vibe** : les versions récentes gardent un journal dont les vieux morceaux s'effacent. Le plus grand du journal et du cumul de la session compte. Une session dérivée d'une autre pourrait reprendre son cumul : non vérifié.
- **Zed** : les fils importés sont ignorés. Les agents externes (Claude Code, Codex…) lancés dans Zed ont leurs propres journaux.
- **Hermes** : pas de projet. Réglé pour passer par Codex (`openai_runtime: codex_app_server`, désactivé par défaut), il compte des tours que Codex note aussi dans `~/.codex/sessions` : ils peuvent compter deux fois. Rien de sûr dans sa base ne les distingue.

## Agents laissés de côté

Mieux vaut un agent absent qu'un total faux. État relevé en décembre 2026 dans le code des outils, de [tokscale](https://github.com/junhoyeo/tokscale) et de [ccusage](https://github.com/ccusage/ccusage).

| Agent | Raison |
|---|---|
| Grok | Plusieurs journaux qui se recoupent en partie, aucun complet : compter l'un oublie des appels, les additionner en compte deux fois |
| Crush | Le coût est noté, pas le détail des tokens |
| Copilot dans VS Code | Un décompte par question, sans la part de cache, et rien ne dit si les appels intermédiaires d'un agent y sont |
| Cursor, Amp, Warp, Trae, Devin | Le décompte est sur leur serveur. Le lire demanderait le jeton de connexion de la personne |

## Sources

- Gemini CLI : [enregistrement des sessions](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/services/chatRecordingService.ts), [doc des sessions](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/session-management.md), [sens des compteurs de l'API](https://ai.google.dev/api/generate-content)
- OpenCode : [dépôt](https://github.com/anomalyco/opencode), fonction `getUsage` comparée d'une version à l'autre
- Qwen Code : [enregistrement des sessions](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/services/chatRecordingService.ts), [calcul de la sortie](https://github.com/QwenLM/qwen-code/blob/main/packages/cli/src/commands/review/cost-ledger.ts)
- Pi : [types des compteurs](https://github.com/earendil-works/pi/blob/main/packages/ai/src/types.ts), [gestion des sessions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts)
- Cline : [calcul des compteurs](https://github.com/cline/cline/blob/main/apps/vscode/src/shared/getApiMetrics.ts), [messages du nouveau moteur](https://github.com/cline/cline/blob/main/sdk/packages/shared/src/llms/messages.ts)
- Goose : [gestion des sessions](https://github.com/block/goose/blob/main/crates/goose/src/session/session_manager.rs)
- Copilot CLI, Kimi, OpenClaw, Oh My Pi, Kilo CLI, Droid, Mistral Vibe, Zed, Hermes : [lecteurs de tokscale](https://github.com/junhoyeo/tokscale/tree/main/crates/tokscale-core/src/sessions) (MIT), comparés au code de chaque outil quand il est public
