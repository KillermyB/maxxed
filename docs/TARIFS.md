# Tarifs : sources, dates et choix

Relevé du 27 décembre 2026, et du 28 pour les autres fabricants, en USD par million de tokens. Données : `data/pricing.json`. Calcul : `src/pricing.js`.
Les prix actuels ont été comparés un à un aux tableaux publiés par Anthropic, OpenAI et Google.

## Sources

| Quoi | Page |
| --- | --- |
| Modèles Claude, mode rapide, contexte long, recherche web | https://platform.claude.com/docs/en/about-claude/pricing |
| Changements de prix Claude | https://platform.claude.com/docs/en/release-notes/overview |
| Lecture de cache d'Opus 5.5 dès le lancement | https://www.anthropic.com/claude-opus-5-5 |
| Claude Sonnet 3.7, Sonnet 3.5 et Haiku 3.5 | https://www.anthropic.com/news/claude-3-7-sonnet, https://www.anthropic.com/news/claude-3-5-sonnet et https://www.anthropic.com/news/3-5-models-and-computer-use |
| Modèles OpenAI, Fast, Ultrafast, contexte long, recherche web | https://developers.openai.com/api/docs/pricing |
| Changements de prix OpenAI | https://developers.openai.com/api/docs/changelog |
| Anciens modèles OpenAI (GPT-5, Codex, o3, o4-mini) | une page par modèle, comme https://developers.openai.com/api/docs/models/gpt-5-codex |
| Écritures de cache OpenAI | https://developers.openai.com/api/docs/guides/prompt-caching |
| Modèles Gemini, contexte long, cache, recherche Google | https://ai.google.dev/gemini-api/docs/pricing |
| Gemini 2.5 Pro, 2.5 Flash et 3.5 Flash, retirés du tableau de l'API | https://cloud.google.com/vertex-ai/generative-ai/pricing |
| Changements de prix et redirections Gemini | https://ai.google.dev/gemini-api/docs/changelog |
| Gemini Code Assist | https://cloud.google.com/products/gemini/pricing |
| Kimi | https://platform.kimi.ai/docs/pricing/chat, et https://www.kimi.com/code/docs/en/kimi-code/models.html pour les noms de Kimi Code |
| Qwen (région internationale, Singapour) | https://www.alibabacloud.com/help/en/model-studio/model-pricing et https://www.alibabacloud.com/help/en/model-studio/context-cache |
| GLM | https://docs.z.ai/guides/overview/pricing |
| DeepSeek | https://api-docs.deepseek.com/quick_start/pricing |
| Grok | https://docs.x.ai/docs/models |
| MiniMax | https://platform.minimax.io/docs/pricing/overview |
| Mistral | une page par modèle, comme https://docs.mistral.ai/models/mistral-large-4-0 |
| Abonnements Claude | https://claude.com/pricing |
| Abonnements ChatGPT | https://learn.chatgpt.com/docs/pricing et https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers |
| Auto-review gratuit avec un compte ChatGPT | https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business |
| Luna Reserve | https://help.openai.com/en/articles/20001499-luna-reserve-in-codex-and-chatgpt |

## Changements de prix entre juillet et décembre 2026

| Modèle | Date | Avant | Après | Origine |
| --- | --- | --- | --- | --- |
| GPT-5.6 Terra | 30 juillet | 2,50 / 15 | 2 / 12 | Changelog : baisse de 20 %. Ancien prix déduit du pourcentage |
| GPT-5.6 Luna | 30 juillet | 1 / 6 | 0,20 / 1,20 | Changelog : baisse de 80 %. Ancien prix déduit du pourcentage |
| GPT-5.6 Sol | 21 août | 5 / 30 | 4 / 20 | Changelog (promotion) |
| GPT-5.6 Sol | 30 novembre | 4 / 20 | 5 / 30 | Fin de promotion confirmée par OpenAI, date non confirmée (voir plus bas) |
| Claude Sonnet 5.5, lecture de cache | 7 octobre | 0,20 | 0,10 | Notes de version |
| Gemini Carbon | 1er décembre | 2 / 10 | 4 / 20 | Changelog : fin du prix de lancement |
| Gemini 2.5 Pro | 1er décembre | 1,25 / 10 | 0,75 / 3,75 | Changelog : redirigé vers Gemini 3.8 Flash et facturé à son prix |

Déjà annoncés, déjà dans `pricing.json` :

| Modèle | Date | Avant | Après |
| --- | --- | --- | --- |
| Gemini 3.6 Flash, 3.7 Flash et 3.8 Flash, et 2.5 Pro par redirection | 1er janvier 2027 | 0,75 / 3,75 | 1,50 / 7,50 |
| Gemini 4 et Helium, écriture de cache | 12 janvier 2027 | sans supplément | 1,25x l'entrée |

Les périodes commencent à minuit UTC. L'heure exacte des changements n'est pas publiée.

## Choix de calcul

- **Écritures de cache OpenAI** : facturées depuis GPT-5.6, avec des durées de 30 minutes (1,25x l'entrée) et 12 heures (2,5x). Elles occupent les champs `cacheWrite5m` et `cacheWrite1h`. Avant GPT-5.6, pas de supplément : le prix d'écriture vaut le prix d'entrée.
- **Contexte long** : seuil sur l'entrée totale d'un appel, cache compris. OpenAI : au-dessus de 272 000, tout l'appel passe au tarif long (2x l'entrée et le cache, 1,5x la sortie). Claude : seul Haiku 5.5 en a un, au-dessus de 100 000. Gemini : 3.1 Pro et 2.5 Pro, au-dessus de 200 000.
- **Mode rapide** : `fast` et `priority` (ancien nom chez OpenAI). `ultrafast` est un champ facultatif ajouté aux périodes, comme `longContext` à l'intérieur de `fast` et `ultrafast`.
- **Palier sans prix publié** (par exemple Opus 4.8 rapide, retiré le 30 novembre) : prix standard, résultat marqué `approx`.
- **Recherche web** : 10 USD pour 1 000 recherches chez Anthropic et OpenAI. Google en offre 5 000 par mois, puis demande 14 USD pour 1 000. Gemini CLI ne les note pas : elles ne sont pas comptées.
- **Cache Gemini** : lecture à 10 % de l'entrée, 5 % pour Gemini 4 et Helium. Le stockage d'un cache créé à la main se paie à l'heure et n'est pas compté.
- **Entrée audio Gemini** : plus chère sur certains modèles, comptée ici au prix du texte.
- **Id inconnu** : après l'id exact et les alias, le préfixe n'est accepté que si le reste est une version (`-20251001`, `-2024-07-18`, `-latest`, `[1m]`). Sinon `gpt-5.4-pro` serait compté au prix de `gpt-5.4`. Un id inconnu donne `priced: false`.
- **Non pris en compte** : Batch, Flex, résidence des données (+10 %), remises négociées, taxes.

## Contrôle avec les journaux Claude Code

Le champ `costUSD` des journaux Claude Code permet de recalculer les prix qu'il applique : pour Opus 5.5 et 5.6, 4 (entrée), 0,20 (lecture de cache), 5 (écriture 5 min), 8 (écriture 1 h) et 20 (sortie), comme la page officielle, qui reste la source.

## Modèles approximatifs

- **`codex-auto-review`** : GPT-5.6 Luna depuis le 30 juillet 2026, GPT-5.4 avant. OpenAI ne publie pas de tarif pour cet id. Le passage de GPT-5.4 à Luna vient d'une [annonce relayée sur le forum OpenAI](https://community.openai.com/t/announcing-a-major-price-drop-for-5-6-terra-and-luna-and-fast-mode-for-5-6-sol/1388484). Le [code public de Codex](https://github.com/openai/codex/blob/main/codex-rs/model-provider/src/provider.rs) utilise aussi `gpt-5.6-luna` pour cette revue avec une clé API. Avec un compte ChatGPT, ces vérifications sont gratuites et hors quota.
- **`gpt-reserve`** : GPT-5.6 Luna. OpenAI décrit Luna Reserve comme un usage supplémentaire de ce modèle, sans donner de prix pour l'id.
- **`gemini-3.5-flash`** : prix de Google Cloud. L'API Gemini redirige ce modèle vers 3.6 Flash depuis octobre 2026, sans préciser le prix facturé.

Les alias suivent les redirections de Google : `gemini-3-pro-preview` vers 3.1 Pro (9 mars 2026), `gemini-3.7-flash` vers 3.8 Flash, `gemini-4-argon` vers Carbon. Gemma 4 n'a qu'un niveau gratuit : sans tarif.

Antigravity donne ses propres noms aux modèles : `gemini-3-flash-agent` (3.5 Flash), `gemini-pro-orchestrator` (Carbon), `gemini-flash-worker-agy` (Hydrogen), `claude-opus-4-6-thinking`… Google n'en publie pas la liste : ces alias viennent de [tokscale](https://github.com/junhoyeo/tokscale).

## Kimi, Qwen, GLM, DeepSeek, Grok, MiniMax et Mistral

Seuls les prix du 28 décembre 2026 sont connus : un usage plus ancien est compté au même prix. Le cache écrit vaut l'entrée quand le fabricant n'annonce pas de supplément.

- **Kimi Code** : `kimi-for-coding` désigne K2.8 Preview, sans tarif publié. Il est compté au prix de K2.7 Code, qui portait ce nom avant, et marqué approximatif.
- **Qwen** : prix affichés, sans les remises temporaires. Cache lu à 10 % de l'entrée et écrit à 125 %, ce que demande Qwen Code. Un cache automatique coûte 20 %. Pour Qwen4 Max, Qwen3.8 Max et Qwen3.8 Flash, Alibaba ne montre le prix du cache que dans sa console : il vient des prix d'Alibaba chez [OpenRouter](https://openrouter.ai/qwen/qwen4-max), et ces modèles sont marqués approximatifs. Qwen3.7 Flash a trois paliers, dont deux sont suivis.
- **DeepSeek** : prix des heures creuses, marqué approximatif. Il double de 1 h à 4 h et de 6 h à 10 h UTC en semaine.
- **Grok** : tarif long dès 200 000 tokens. **MiniMax M3** : au-dessus de 512 000.
- **Mistral Medium 3.5** : retiré de la page des modèles. Le prix est celui que Mistral a inscrit dans [Mistral Vibe](https://github.com/mistralai/mistral-vibe/blob/main/vibe/core/config/_migration.py), sans remise de cache.
- **Mistral Small 4** : la page ne donne pas le prix du cache, repris d'OpenRouter.
- **Sans tarif, faute de prix officiel** : Mistral 5 Flash, Devstral 2, les anciens Kimi K2, MiniMax M2, Qwen3 Coder, GPT-OSS, et les modèles gratuits.

## Modèles de 2025

- **OpenAI** : dernier prix affiché sur la page de chaque modèle, même arrêté. Celui d'o3 a baissé le 10 juin 2025 ; le changelog ne donne pas l'ancien, donc un usage d'avant est sous-estimé.
- **Claude Sonnet 3.7, Sonnet 3.5 et Haiku 3.5** : retirés du tableau. Entrée et sortie viennent de leurs annonces, le cache des multiples publiés par Anthropic (lecture 0,1x, écriture 1,25x et 2x l'entrée).
- **Sans tarif, faute de page officielle** : `gpt-5-codex-mini` et `gpt-5.3-codex-spark`. Leurs tokens sont comptés, pas leur coût.

## Non vérifié

- **Fin de la promotion GPT-5.6 Sol** : OpenAI garantissait le prix jusqu'au 21 novembre et indique aujourd'hui que la promotion est finie. Le 30 novembre vient d'un [message d'utilisateur du forum](https://community.openai.com/t/20-price-reduction-for-gpt-5-6-sol-api-codex-credits-and-chatgpt-work/1391726) qui cite un e-mail d'OpenAI.
- **Mode rapide de GPT-5.6 avant le 30 juillet** (Priority) : prix non retrouvé, supposé à 2x comme ensuite.
- **Autres changements non annoncés** : les pages ne montrent que les prix du jour. L'historique repose sur les changelogs.

## Abonnements

Prix mensuels en USD, hors taxes, sans remise annuelle (Claude Pro revient à 17 USD par mois payé à l'année). Les pages officielles peuvent afficher un prix local différent. Le montant réellement payé se règle dans l'app.

**Google** : seul Gemini Code Assist inclut encore Gemini CLI. Google le facture à l'heure ; le prix mensuel vaut 730 heures, avec engagement au mois : 0,031232877 USD, soit 22,80 par mois (Standard), et 0,073972603 USD, soit 54 par mois (Enterprise). Engagé un an, c'est environ 19 et 45 USD. Google AI Pro et Ultra n'y donnent plus accès depuis le 18 juin 2026, voir [COUVERTURE-AUTRES.md](COUVERTURE-AUTRES.md) : ils ne sont donc pas proposés.

### Quotas comparés

Vérifiés le 28 décembre 2026, pour le conseil d'abonnement.

| Formule | Par semaine | Par 5 heures | Fable |
| --- | --- | --- | --- |
| Claude Pro | 1 | 1 | non inclus |
| Claude Max | 5 | 5 | moitié de la semaine |
| Claude Ultra (ex-Max 20x) | 10 | sans limite | moitié de la semaine |

- **Claude** : https://claude.com/pricing et le centre d'aide, https://support.claude.com/en/articles/11049741, 11145838, 11647753 et 17728952. Ultra n'a pas de limite par 5 heures pour un compte vérifié.
- **Promotion de fin d'année** : du 21 décembre 2026, 11 h, au 3 janvier 2027, 16 h (heure du Pacifique), l'usage de Claude compte pour moitié. https://support.claude.com/en/articles/19096155
- **ChatGPT et Google** : les pages ne donnent aucun écart chiffré utilisable entre leurs formules (https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers, https://antigravity.google/docs/plans). Aucun multiple n'est donc inscrit, et Maxxed ne dit pas qu'une plus petite suffirait.
