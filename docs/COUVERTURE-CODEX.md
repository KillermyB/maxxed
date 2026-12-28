# Ce que l'app voit de Codex et de ChatGPT

Formats relevés en décembre 2026 avec ChatGPT.app 26 (l'app réunit ChatGPT, Work et Codex).

## Où sont les données

- `~/.codex/sessions/AAAA/MM/JJ/rollout-*.jsonl` et `~/.codex/archived_sessions/` : un journal par session, sous-agent ou revue. Codex compresse les anciens en `.jsonl.zst`.
- `~/.codex/state_5.sqlite`, table `threads` : titres, et `tokens_used` comme contrôle. `session_index.jsonl` : noms des sessions. Quand Codex est fermé, sa base est ouverte comme un fichier figé : rien n'est créé à côté.
- `~/.codex/sqlite/codex.db`, table `local_thread_catalog` : liste des conversations ChatGPT, titres et dates seulement.
- Sous Windows, le `.codex` de chaque distribution WSL en marche est lu aussi : voir [COUVERTURE-CLAUDE.md](COUVERTURE-CLAUDE.md#claude-code-et-codex-dans-wsl).

## Comment un appel est compté

1. `token_usage_record` (depuis septembre 2026) : une ligne par réponse, avec un `response_id` unique, compactions comprises.
2. Sinon `token_count`, champ `last_token_usage`. Les compactions n'y figurent pas.
3. `raw_response_completed` dans une session parente : réponses de la revue automatique. Même identifiant que dans le journal de la revue, donc un seul comptage.

`input_tokens` comprend le cache lu et le cache écrit (`cache_write_input_tokens`) ; `output_tokens` comprend le raisonnement, avec ou sans `last_usage_includes_reasoning`.

Le modèle vient de l'enregistrement, sinon du dernier `turn_context`. Le palier vient de `thread_settings_applied` : `priority` devient `fast`. Sous-agents et revues sont rattachés à la session qui les a lancés.

## Pièges

| Piège | Traitement |
|---|---|
| `token_count` réémis, total inchangé | ignoré |
| `info` nulle | ignoré |
| Historique du parent recopié (fork, sous-agent, revue) | ignoré : écrit à la création du fichier, dans un tour antérieur à la session |
| Journal réécrit d'un bloc, toutes les heures identiques | gardé, daté par l'UUIDv7 de chaque tour |
| Total remis à zéro | sans effet : on additionne les appels, pas les totaux |
| Session dans `sessions` et `archived_sessions` | identifiants indépendants du chemin |
| Dossier fermé, journal fermé ou `.zst` tronqué | sauté, signalé dans la couverture, réessayé à chaque passage |
| `.jsonl` devenu `.jsonl.zst` | relu, mêmes identifiants, donc ni perte ni doublon |

## Payé ou non par l'abonnement

`model_provider` dans `session_meta`, puis `model_provider_id` dans `thread_settings_applied`. Un autre fournisseur que `openai` (Azure, OpenRouter, Bedrock, modèle local) donne `autre` : l'appel reste dans les totaux et sort du ratio. Codex n'écrit pas s'il utilise une clé API d'OpenAI : ces appels-là restent comptés avec l'abonnement.

## Contrôle avec `tokens_used`

La plupart des sessions tombent juste. Les écarts ont des causes connues :

- Codex recompte ce qu'une session hérite de sa session parente, même sur un fork ouvert sans aucun appel ;
- il oublie ce qui précède une remise à zéro de ses totaux ;
- son total ne contient ni les compactions, ni les revues notées chez le parent.

## Ce qui manque

- **Compactions anciennes** : avant `token_usage_record`, elles n'ont pas d'usage enregistré. Léger manque.
- **Vrai modèle des revues** : Codex écrit `codex-auto-review`. `gpt-reserve` est aussi un nom interne.
- **Codex cloud** : aucune tâche ni aucun token en local.
- **Conversations ChatGPT** : l'app en garde la liste, sans aucun token. Une session passée de ChatGPT à Codex (`chatgpt_handoff`) est mesurée, mais seulement pour la partie Codex.
- **Images, voix, dictée** : aucun décompte de tokens local.
- **`CODEX_HOME` défini dans le shell** : l'app ouverte depuis le Finder ne le voit pas et lit `~/.codex`.
- Le catalogue ne garde qu'un titre : l'app ne lit ni cookies ni stockage du navigateur intégré.

## Voies officielles

- [Page d'usage](https://chatgpt.com/codex/settings/usage) et Réglages > Usage : quota restant et remise à zéro. Dans l'app, [l'onglet Analytics](https://help.openai.com/en/articles/20001478-reviewing-work-and-codex-usage-and-using-personal-analytics-in-chatgpt-desktop) montre 7 ou 30 jours pour Work et Codex, par modèle et vitesse, et sépare entrée, cache et sortie. Les chats ordinaires peuvent en être absents. Aucun export n'est mentionné.
- [Export des données](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data) : Réglages > Data controls > Export. Jusqu'à 7 jours d'attente, lien valable 24 h. Il contient les conversations en JSON ; la page ne mentionne aucun token.
- [Quota partagé](https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits) : les chats Instant sont hors quota, ceux qui raisonnent partagent celui de Codex.

`src/readers/chatgpt-export.js` estime les tokens d'un export ; ses limites sont décrites en tête du fichier. Le format n'est pas documenté par OpenAI et n'a pas été essayé sur un vrai export.

## Relevé demandé à Codex

Désactivé au départ, il s'active dans Réglages, « Quotas ». Maxxed lance alors `codex app-server`, lui envoie `initialize` puis `account/rateLimits/read`, et le referme. C'est Codex qui interroge OpenAI avec sa propre connexion : Maxxed n'ouvre pas `auth.json`, et rien d'une conversation n'est envoyé. La question n'est posée que si le dernier relevé des journaux a plus de 30 minutes. Une clé API n'a pas de quota. Essayé avec codex-cli 0.163.0 et un vrai compte ChatGPT : réponse en moins d'une seconde.
