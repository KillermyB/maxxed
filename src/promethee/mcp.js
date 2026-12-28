// Client MCP réduit à l'appel d'outils, en HTTP « streamable ». La version 2026-07-28 n'a plus d'ouverture de session ; les précédentes commencent par
// `initialize`. On demande d'abord avec la récente, comme le prévoit la spécification (basic/versioning), et on garde ce qui a marché.
import { ask, fail } from './auth.js';

const MODERN = '2026-07-28', LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const clientInfo = { name: 'Maxxed', version: '1' };
const odd = () => fail(502, 'Réponse inattendue de Promethee.');
const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };
const isStream = (r) => /^text\/event-stream/i.test(r.headers.get('content-type') ?? '');

/** Lit un flux d'événements au fil de l'eau et rend le message qui répond à la demande `id`. */
function events(id) {
  let at = 0, found = null;
  return (text) => {
    for (let m; !found && (m = /\r\n\r\n|\n\n|\r\r/.exec(text.slice(at))); at += m.index + m[0].length) {
      const data = text.slice(at, at + m.index).split(/\r\n|\n|\r/).filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('\n'), msg = parse(data);
      if (msg?.id === id && (msg.result || msg.error)) found = msg;
    }
    return found;
  };
}

export function openMcp({ mcp, token, refuse }) {
  let ids = 0, server = null; // server : { modern: true } ou { version, session }

  async function send(method, params, { modern, version, session } = {}) {
    const id = method.startsWith('notifications/') ? undefined : ++ids;
    const body = JSON.stringify({ jsonrpc: '2.0', id, method, params: modern ? { ...params, _meta: { 'io.modelcontextprotocol/protocolVersion': MODERN,
      'io.modelcontextprotocol/clientInfo': clientInfo, 'io.modelcontextprotocol/clientCapabilities': {} } } : params });
    const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', ...(modern && { 'MCP-Protocol-Version': MODERN, 'Mcp-Method': method }),
      ...(modern && params.name && { 'Mcp-Name': params.name }), ...(version && { 'MCP-Protocol-Version': version }), ...(session && { 'Mcp-Session-Id': session }) };
    const post = async (bearer) => {
      const listen = events(id);
      const r = await ask(mcp, { method: 'POST', max: 4e6, headers: { ...headers, Authorization: `Bearer ${bearer}` }, body, stop: (res, text) => isStream(res) && listen(text) });
      return { ...r, bearer, message: isStream(r) ? listen(r.text) : parse(r.text) };
    };
    let r = await post(await token());
    if (r.status === 401) r = await post(await token(r.bearer)); // une seule fois : si le jeton neuf est refusé aussi, la connexion est à refaire
    if (r.status === 401) refuse(r.bearer);
    if (r.status === 403) throw fail(502, 'Promethee refuse l’accès à Maxxed.', { refused: true });
    if (r.status === 429 || r.status >= 500) throw fail(502, 'Promethee est momentanément indisponible.');
    return r;
  }

  async function greet() {
    const { message } = await send('server/discover', {}, { modern: true });
    const said = message?.result?.supportedVersions ?? (message?.error?.code === -32022 ? message.error.data?.supported : null), known = Array.isArray(said) ? said : null;
    if (known?.includes(MODERN)) return { modern: true };
    if (known && !known.some((v) => LEGACY.includes(v))) throw fail(502, 'Promethee a changé de version. Mets Maxxed à jour.');
    const r = await send('initialize', { protocolVersion: LEGACY[0], capabilities: {}, clientInfo }), version = r.message?.result?.protocolVersion;
    if (!LEGACY.includes(version)) throw odd();
    const open = { version, session: r.headers.get('mcp-session-id') };
    await send('notifications/initialized', undefined, open);
    return open;
  }

  /** Les données rendues par un outil. `refused` sur l'erreur : Promethee a dit non, donc rien n'a été fait. */
  return async function call(name, args) {
    const go = async () => send('tools/call', { name, arguments: args }, server ??= await greet());
    let r = await go();
    if (r.status === 404 && server?.session) { server = null; r = await go(); } // session MCP oubliée par le serveur, demande non traitée
    const { result, error } = r.message ?? {};
    if (error || result?.isError) throw fail(502, 'Promethee a refusé cette demande.', { refused: true });
    if (r.status !== 200 || !result || (result.resultType ?? 'complete') !== 'complete') { server = null; throw odd(); }
    const data = result.structuredContent ?? parse((Array.isArray(result.content) ? result.content : []).find((c) => c?.type === 'text')?.text);
    if (data === null || typeof data !== 'object') throw odd();
    return data;
  };
}
