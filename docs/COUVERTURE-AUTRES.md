# Gemini CLI, OpenCode, Qwen Code et Pi : ce qui est mesuré, ce qui manque

Formats établis en décembre 2026 d'après le code publié par chaque outil, et testés sur des journaux inventés. **Aucun n'a encore été comparé à de vrais journaux.** Si un total semble faux, compare-le à la commande d'usage de l'outil (`/stats` dans Gemini CLI et Qwen Code, `opencode stats` pour OpenCode 1).

| Outil | Source | Où il écrit | Pour changer ce dossier |
|---|---|---|---|
| Gemini CLI | `gemini-cli` | `~/.gemini/tmp/<projet>/chats/` | `GEMINI_CLI_HOME` |
| OpenCode | `opencode` | `~/.local/share/opencode/opencode.db`, avant 2026 `storage/message/<session>/*.json` | `XDG_DATA_HOME` |
| Qwen Code | `qwen-code` | `~/.qwen/projects/<projet>/chats/` et `subagents/` | `QWEN_RUNTIME_DIR`, `QWEN_HOME` |
| Pi | `pi` | `~/.pi/agent/sessions/` | `PI_CODING_AGENT_DIR` |

Tout est lu sans rien modifier. Une session effacée ou réécrite par l'outil reste comptée : les appels ont eu lieu. Ce sont les identifiants stables qui évitent les doublons.

Les variables de la dernière colonne, définies dans le shell, ne sont pas vues par l'app ouverte depuis le Finder. Un dossier ou un journal illisible est sauté, signalé dans la couverture et réessayé à chaque passage.

OpenCode, Qwen Code et Pi acceptent plusieurs fournisseurs, souvent avec une clé API. Leur usage entre dans les totaux, jamais dans la comparaison avec un abonnement.

## Ramener les compteurs à la même forme

Dans l'app, l'entrée exclut le cache et la sortie comprend la réflexion.

| Outil | Cache lu | Réflexion |
|---|---|---|
| Gemini CLI | compris dans `input` : retiré | à part (`thoughts`) : ajoutée. Le retour des outils (`tool`) est ajouté à l'entrée |
| Qwen Code | compris dans `promptTokenCount` : retiré | selon le fournisseur : la sortie vaut `totalTokenCount - promptTokenCount` |
| Pi | à part | comprise dans `output`. `cacheWrite1h` est une part de `cacheWrite` |
| OpenCode | à part depuis la 1.0.62. Avant : compris, sauf pour Anthropic et Bedrock | à part depuis la 1.3.16. Avant : comprise, sauf chez Google. `total`, noté depuis la 1.1.57, tranche |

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
- Pas de tarif pour les modèles Qwen : les tokens sont comptés, le coût est marqué sans tarif.

## Pi

- Format [documenté par Pi](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/docs/session-format.md). Compactions, résumés de branche et appels faits par des outils sont comptés. Ces derniers ne nomment pas leur modèle, donc restent sans tarif.
- Un fork recopie les messages tels quels : ceux qui précèdent sa création sont ignorés si la session d'origine est là.
- L'identifiant d'un appel vient de son heure, de son modèle et de ses compteurs : ceux de Pi sont retirés au sort quand une ancienne session est convertie.

## Agents laissés de côté

Mieux vaut un agent absent qu'un total faux. État relevé dans les [lecteurs de ccusage](https://github.com/ccusage/ccusage).

| Agent | Raison |
|---|---|
| Antigravity CLI | Format fermé, connu seulement par rétro-ingénierie. C'est le manque le plus gênant : il remplace Gemini CLI pour Google AI Pro et Ultra |
| Kimi | Relevés sans identifiant, recopiés par les forks, portée ambiguë (appel, tour ou session) |
| Copilot CLI | Trois décomptes à concilier : reçus, cumul de fin de session, télémétrie |
| Grok | Une ligne par tour terminé, qui regroupe plusieurs appels. Tours interrompus absents |
| Droid, Goose | Cumul par session, sans le détail des appels |
| Amp | Copie partielle de fils gardés sur un serveur, format changeant |
| Kilo | Dérivé d'OpenCode, pas encore vérifié |
| Cursor, Devin | Aucun décompte de tokens sur l'ordinateur |

## Sources

- Gemini CLI : [enregistrement des sessions](https://github.com/google-gemini/gemini-cli/blob/main/packages/core/src/services/chatRecordingService.ts), [doc des sessions](https://github.com/google-gemini/gemini-cli/blob/main/docs/cli/session-management.md), [sens des compteurs de l'API](https://ai.google.dev/api/generate-content)
- OpenCode : [dépôt](https://github.com/anomalyco/opencode), fonction `getUsage` comparée d'une version à l'autre
- Qwen Code : [enregistrement des sessions](https://github.com/QwenLM/qwen-code/blob/main/packages/core/src/services/chatRecordingService.ts), [calcul de la sortie](https://github.com/QwenLM/qwen-code/blob/main/packages/cli/src/commands/review/cost-ledger.ts)
- Pi : [types des compteurs](https://github.com/earendil-works/pi/blob/main/packages/ai/src/types.ts), [gestion des sessions](https://github.com/earendil-works/pi/blob/main/packages/coding-agent/src/core/session-manager.ts)
