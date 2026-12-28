// Les agents lus sur ce Mac, dans l'ordre d'affichage. Contrat d'un lecteur : docs/CONTRAT.md.
import * as claudeCode from './claude-code.js';
import * as codex from './codex.js';
import * as geminiCli from './gemini-cli.js';
import * as antigravity from './antigravity.js';
import * as opencode from './opencode.js';
import * as qwenCode from './qwen-code.js';
import * as pi from './pi.js';

export const readers = [claudeCode, codex, geminiCli, antigravity, opencode, qwenCode, pi];
