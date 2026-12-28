// Les agents lus sur ce Mac, dans l'ordre d'affichage. Contrat d'un lecteur : docs/CONTRAT.md.
import * as claudeCode from './claude-code.js';
import * as codex from './codex.js';
import * as geminiCli from './gemini-cli.js';
import * as antigravity from './antigravity.js';
import { kilo, opencode } from './opencode.js';
import * as qwenCode from './qwen-code.js';
import { ohMyPi, pi } from './pi.js';
import { cline, kiloCode, rooCode } from './taches.js';
import { copilotCli } from './copilot-cli.js';
import { goose } from './goose.js';
import { kimi } from './kimi.js';
import { openclaw } from './openclaw.js';
import { droid, hermes, vibe, zed } from './cumuls.js';

export const readers = [claudeCode, codex, geminiCli, antigravity, opencode, qwenCode, pi,
  copilotCli, cline, rooCode, kiloCode, kilo, goose, kimi, openclaw, ohMyPi, droid, vibe, zed, hermes];
