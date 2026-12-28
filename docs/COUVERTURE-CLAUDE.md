# Couverture Claude : ce qui est mesuré, ce qui manque

Formats relevés en décembre 2026 avec l'app Claude Desktop et Claude Code 2.1.

| Usage | Statut | Source |
|---|---|---|
| Sessions Claude Code locales, y compris les fils de projet exécutés sur ce Mac | mesuré | `~/.claude/projects/**/*.jsonl` |
| Sous-agents locaux | mesuré | `<session>/subagents/*.jsonl` |
| Appels annexes locaux (titres, compaction, recherche web…) | mesuré, par différence | lignes `cost-state` |
| Fils de projet dans le cloud, conversation du projet | **estimé** si le rapport d'usage est collé, sinon non couvert | réglages du projet, onglet Usage |
| Autres sessions dans le cloud | **non couvert** | rien en local |
| Conversations claude.ai | **non couvert**, estimable par import | export `conversations.json` |

## Claude Code et Codex dans WSL

Sous Windows, Maxxed lit aussi `.claude`, `.config/claude` et `.codex` dans `/home/*` et `/root` de chaque distribution WSL, par `\\wsl$`. Rien à régler, et rien n'y est écrit.

- **Distributions démarrées seulement** : ouvrir `\\wsl$\<nom>` démarrerait les autres. La liste vient de `wsl.exe --list --running --quiet`, redemandée à chaque passage. Une distribution arrêtée garde ses chiffres déjà lus, et sera relue quand elle tournera ; d'ici là, l'inventaire et le quota lu dans les journaux de Codex restent ceux de la dernière lecture (`whileAsleep`). Une distribution supprimée sort de l'inventaire, ses chiffres restent.
- **Une fois par minute au plus** : une lecture toutes les 10 s, comme pour le reste quand la fenêtre est ouverte, empêcherait WSL de s'endormir.
- **Sans WSL, rien n'est lancé** : Windows a un `wsl.exe` même alors, qui proposerait de l'installer. Maxxed cherche d'abord WSL lui-même, et le lance par son chemin complet.
- **Dossiers fermés** : `/root` ou le dossier d'une autre personne, s'il refuse la lecture, est laissé de côté sans compter comme illisible.
- **Projets** : cherchés dans WSL, un sous-dossier est rattaché à sa racine git comme ailleurs.
- **`CODEX_HOME`** remplace seulement le `.codex` de Windows.
- **Base de Codex** : lue comme un fichier figé, même si Codex tourne. Ouverte pour de bon par `\\wsl$`, SQLite la dit verrouillée. Un titre tout récent peut donc manquer.
- **Pas fait** : les autres agents ne sont pas lus dans WSL.

## Lire les journaux sans se tromper

- Une réponse occupe une ligne par bloc de contenu, avec le même `usage` : on compte par `message.id`. Une session forkée est dédoublonnée par l'identifiant `cc:<message.id>`.
- `usage.iterations` répète `usage` : ne pas l'additionner.
- `<synthetic>` : message d'erreur de l'app, pas un appel.
- `api-request` décrit la requête, sans tokens. `api-request-route` ne donne que le fournisseur et le type d'accès. Inutiles pour compter.
- `cost-state` est le compteur cumulé de la session par modèle, sous-agents compris. Il inclut des appels qui n'ont aucune ligne `assistant`. L'écart devient des événements `cc-hidden:*`, datés du dernier appel journalisé. Un tel événement regroupe plusieurs appels : le nombre d'appels est donc un minimum.
- Certaines versions de `cost-state` ne séparent pas les écritures de cache 5 min et 1 h : on reprend alors la répartition des journaux.
- Un journal copié ou renommé garde le `sessionId` écrit dans ses lignes : c'est lui qui identifie le compteur `cost-state`, pas le nom du fichier. Une copie n'ajoute donc rien.
- Un sous-agent illisible reste compté dans l'écart de sa session. Lu plus tard, il en sort.
- Après le dernier `cost-state` (session en cours), les appels annexes ne sont pas encore connus.
- Projet : worktree → dépôt parent, sous-dossier → racine git, sinon premier dossier sous `~/Documents`. Une session ouverte dans `~/Documents` prend le projet où elle se déplace ensuite.

## Payé ou non par l'abonnement

Un appel facturé ailleurs prend le fournisseur `autre` : il reste dans les totaux et sort du ratio. Il faut une preuve écrite dans le journal :

- `api-request-route` : `provider` différent de `anthropic`, ou `credential` qui parle d'une clé. Le format n'est pas documenté ; seules les valeurs `anthropic` et `login` ont été vues. Cette ligne vaut pour les appels qui suivent, sous-agents compris.
- Identifiant de réponse `msg_bdrk_…` (Bedrock) ou `msg_vrtx_…` (Vertex).
- Modèle nommé comme sur Bedrock, Vertex ou une passerelle, ou d'une autre marque que Claude.

Sans preuve, l'appel reste à l'abonnement. Une clé API utilisée avec une version de Claude Code qui n'écrit pas la route n'est donc pas repérée.

## Ce qui n'est pas lu

- Un dossier ou un journal illisible est sauté, les autres sont lus, et la couverture l'indique : « Il manque 1 dossier illisible. » Ce qui était déjà en base reste. Il est réessayé à chaque passage.
- `CLAUDE_CONFIG_DIR` défini dans le shell n'est pas vu par l'app ouverte depuis le Finder : elle ne lit alors que `~/.claude` et `~/.config/claude`. Si l'un est un lien vers l'autre, il n'est lu qu'une fois.

Pour contrôler une lecture, comparer par session le compteur `cost-state` à la somme des journaux. Il est égal ou supérieur, et l'écart est ajouté. S'il a un appel de retard sur le journal, le journal fait foi.

## Pourquoi un projet peut sembler incomplet

D'après la [doc des projets](https://code.claude.com/docs/en/claude-projects), chaque fil est une session cloud, sauf si on demande qu'il tourne sur l'ordinateur. La conversation du projet consomme aussi le forfait.

- `remote-session-spaces.json` liste des sessions distantes : identifiant et dossiers associés, aucun token. Cette liste n'est peut-être pas complète.
- Les lignes `bridge-session` relient une session locale à son identifiant distant ; elles ne contiennent aucun usage.
- `transcripts/`, `history.jsonl` et `sessions/` ne donnent aucun usage non plus.

### Signal du quota

`plan-usage-history.json` donne le pourcentage hebdomadaire du compte (`sd`). S'il monte dans un intervalle **sans aucun appel Claude Code local**, l'usage a eu lieu ailleurs : cloud, claude.ai ou autre appareil, sans pouvoir les départager.

C'est un minimum : les intervalles mixtes sont exclus, les relevés sont espacés (jusqu'à plusieurs jours), le compteur plafonne à 100 et une remise à zéro masque ce qui précède. On n'en tire pas de tokens ni de dollars : la formule du quota n'est pas publiée. `coverage()` affiche donc le pourcentage, jamais un montant.

## Récupérer le reste légitimement

1. **Réglages du projet > Usage** sur claude.ai/code : tokens par fil et pour la conversation du projet. C'est la source officielle la plus directe, à consulter à la main ; aucun export documenté n'a été trouvé. ([doc](https://code.claude.com/docs/en/claude-projects))
2. **OpenTelemetry** : variables à définir dans l'environnement cloud ; `claude_code.token.usage` est alors envoyé avec `ccr.session.id`. Il faut un collecteur joignable depuis Internet et autorisé par l'environnement. Ne vaut que pour les futures sessions. ([doc](https://code.claude.com/docs/en/monitoring-usage#telemetry-from-cloud-sessions-and-claude-tag))
3. **`claude --teleport <session>`** charge une conversation cloud dans le terminal, session par session, depuis un clone propre du même dépôt. La doc ne dit pas que le décompte de tokens passé est conservé : non testé. ([doc](https://code.claude.com/docs/en/claude-code-on-the-web#from-cloud-to-terminal))

`/usage` ne comble pas le trou : sa répartition est calculée depuis l'historique local de la machine. ([doc](https://code.claude.com/docs/en/costs#plan-usage-breakdown))

## Import claude.ai

Anthropic ne publie pas le format de `conversations.json`. Les champs viennent d'un [lecteur tiers](https://docs.rs/pond-db/0.3.2/src/pond/adapter/claude_ai_export.rs.html) ; aucun vrai export n'a été testé.

- 3,5 caractères par token, historique renvoyé à chaque réponse. Prompt système, images et outils ne sont pas comptés ; le cache est inconnu, donc tout l'historique est compté en entrée normale.
- Le modèle n'est pas lu par ce lecteur tiers. S'il est absent, l'événement porte `claude-ai-inconnu` et reste sans prix.

## Rapports d'usage collés

Où le trouver : le projet, sa roue dentée, puis Usage ([aide officielle](https://code.claude.com/docs/en/claude-projects#project-settings-reference)). L'app guide pas à pas (`public/js/nuage.js`).

Le rapport d'un projet donne, par fil, les tokens d'entrée, de sortie, de cache lu et de cache écrit, arrondis, avec la seule famille du modèle. C'est un cumul à une date.

- **Prix** : version actuelle de chaque famille. Cache écrit au tarif 1 h, celui des conversations principales de Claude Code ; au tarif 5 min, on obtient la borne basse affichée.
- **Doublons** : un fil lancé sur ce Mac figure aussi dans le rapport. Il est retiré si son titre et son volume, à la date du rapport, correspondent à une session locale, ou si ses trois compteurs sont égaux à 0,6 % près.
- **Limites** : pas de date par fil dans le rapport. Quand ses heures de début et de fin sont connues par ailleurs, le fil est réparti entre elles ; à défaut, sur sa semaine de création ; à défaut encore, sur la période connue de son projet, ou depuis le jour donné par la personne dans les réglages. Si rien n'est daté dans le projet, il ne compte que dans « Tout ». Au jour près, rien sous sept jours. Le rapport ne se met pas à jour seul, il faut en recoller un.

## Relevé demandé à Claude Code

Désactivé au départ, il s'active dans Réglages, « Quotas ». Maxxed lance alors `claude auth status`, puis `claude --print --no-session-persistence --strict-mcp-config /usage`, sans conversation, sans serveur MCP et sans les crochets de la personne (`disableAllHooks`), depuis un dossier à part. C'est Claude Code qui interroge Anthropic avec sa propre connexion. La question n'est posée que si l'app Claude n'a rien donné depuis 30 minutes. Sous Windows, où le cache de l'app Claude ne se lit pas, c'est la seule source qui donne la remise à zéro.

Maxxed ne lit jamais le jeton de Claude dans le trousseau ou dans un fichier : [les conditions d'Anthropic](https://code.claude.com/docs/en/legal-and-compliance) n'autorisent pas une autre app à recueillir ces identifiants. Le format de la réponse vient des essais de [Codenotch](https://github.com/vinzdg/codenotch) ; il n'est pas documenté et n'a pas été comparé à un vrai compte depuis Maxxed.
