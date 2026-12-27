// Un faux Prométhée sur ce Mac, pour les tests et la démo : connexion, jetons qui expirent et tournent, outils MCP, sessions inventées.
//   node outils/faux-promethee.mjs [--port 4766] [--graine mot] [--jours 120] [--fin 2026-12-27T17:40] [--duree 3600]
//                                  [--epoque double|ancienne|moderne] [--fenetre jours] [--sans-notes]
// Puis Maxxed avec TMT_PROMETHEE=http://127.0.0.1:4766. Même graine, mêmes sessions : le tirage d'un jour ne dépend que d'elle et de sa date.
// Les erreurs et la rotation des jetons suivent le code public de Supabase Auth (internal/api/oauthserver, internal/tokens).
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createServer, request } from 'node:http';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const MIN = 60_000, DAY = 864e5, MODERN = '2026-07-28', LEGACY = ['2025-11-25', '2025-06-18', '2025-03-26'];
const TASKS = [['Écrire la page d’accueil', 5], ['Corriger les retours', 6], ['Préparer la démo', 3], ['Lire la documentation', 3], ['Maquette du tableau de bord', 4],
  ['Revue de code', 4], ['Ranger le dépôt', 2], ['Tests de la carte', 4], ['Plan de la semaine', 1]];
const pad = (n) => String(n).padStart(2, '0');
const dayOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hash = (s) => createHash('sha256').update(s).digest('base64url');

/** Des journées de travail plausibles, sans chevauchement, du plus récent au plus ancien. Seules les sessions terminées avant `end`. */
export function inventSessions({ seed = 'maxxed', days = 120, end = Date.now() } = {}) {
  const out = [], today = new Date(end);
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    let a = createHash('sha1').update(`${seed}/focus/${dayOf(day)}`).digest().readUInt32LE(0);
    const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; };
    const int = (x, y) => x + Math.floor(next() * (y - x + 1));
    const task = () => { let x = next() * TASKS.reduce((s, [, w]) => s + w, 0); return TASKS.find(([, w]) => (x -= w) < 0)?.[0] ?? TASKS[0][0]; };
    const weekend = [0, 6].includes(day.getDay());
    if (next() < (weekend ? 0.55 : 0.06)) continue;
    for (const [from, to, chance] of [[510, 750, 0.85], [810, 1110, 0.9], [1230, 1470, 0.25]]) { // minutes depuis minuit ; le soir peut passer minuit
      if (next() > (weekend ? chance / 2 : chance)) continue;
      for (let at = from + int(0, 40); at < to - 25;) {
        const minutes = Math.min(int(25, 100), to - at), start = new Date(day).setHours(0, at, int(0, 59)), stop = start + minutes * MIN;
        const pause = next() < 0.25 ? int(3, 12) * 60 : 0;
        const id = createHash('sha1').update(`${seed}/${start}`).digest('hex');
        if (stop <= end) out.push({ id: `${id.slice(0, 8)}-${id.slice(8, 12)}-4${id.slice(13, 16)}-8${id.slice(17, 20)}-${id.slice(20, 32)}`,
          task: task(), started_at_ms: start, ended_at_ms: stop, duration_seconds: minutes * 60 - pause });
        at += minutes + int(8, 45);
      }
    }
  }
  return out.reverse();
}

/**
 * Lance le faux service. `state` se modifie à chaud : sessions, notes, droits, compte, et `state.hook(req, res, path, body)` qui rend true
 * s'il a répondu lui-même (pannes, métadonnées trafiquées). `state.calls` garde les outils appelés, `state.requests` toutes les adresses demandées.
 */
export async function fakePromethee({ port = 0, seed, days, end, sessions, lifetime = 3600, era = 'double', sse = false, structured = true, windowDays = null,
  rights = { readNotes: true, writeNotes: true } } = {}) {
  const state = { sessions: sessions ?? inventSessions({ seed, days, end }), notes: new Map(), account: 'compte-de-demo', lifetime, era, sse, structured, windowDays, rights,
    clients: new Map(), asked: new Map(), codes: new Map(), access: new Map(), refresh: new Map(), live: new Set(), calls: [], requests: [], renewals: 0, hook: null };
  let base;

  const json = (res, code, body, headers = {}) => { res.writeHead(code, { 'Content-Type': 'application/json', ...headers }); res.end(JSON.stringify(body)); };
  const oauthError = (res, error, text, code = 400) => json(res, code, { error, error_description: text });
  const authError = (res, error_code, msg) => json(res, 400, { code: 400, error_code, msg });

  function issue(res, { client, family, account, parent = null }) {
    const claims = Buffer.from(JSON.stringify({ iss: `${base}/auth/v1`, sub: account, client_id: client, exp: Math.floor(Date.now() / 1000) + state.lifetime })).toString('base64url');
    const access_token = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${claims}.${randomBytes(24).toString('base64url')}`, refresh_token = randomBytes(9).toString('base64url');
    state.access.set(access_token, { client, family, exp: Date.now() + state.lifetime * 1000 });
    state.refresh.set(refresh_token, { client, family, account, parent, used: false });
    json(res, 200, { access_token, token_type: 'bearer', expires_in: state.lifetime, refresh_token });
  }

  function token(res, form) {
    const client = state.clients.get(form.get('client_id'));
    if (!client) return oauthError(res, 'invalid_client', 'Client authentication required', 401);
    if (form.get('grant_type') === 'authorization_code') {
      const asked = state.codes.get(form.get('code'));
      state.codes.delete(form.get('code'));
      if (!asked || asked.until < Date.now()) return oauthError(res, 'invalid_grant', 'Invalid authorization code');
      if (asked.client_id !== form.get('client_id')) return oauthError(res, 'invalid_grant', 'Authorization code was not issued for this client');
      if (asked.redirect_uri !== form.get('redirect_uri')) return oauthError(res, 'invalid_grant', 'Invalid redirect_uri');
      if (hash(form.get('code_verifier') ?? '') !== asked.code_challenge) return oauthError(res, 'invalid_grant', 'PKCE verification failed');
      const family = randomUUID();
      state.live.add(family);
      return issue(res, { client: asked.client_id, family, account: asked.account });
    }
    if (form.get('grant_type') !== 'refresh_token') return oauthError(res, 'unsupported_grant_type', 'Unsupported grant type');
    state.renewals++;
    const old = state.refresh.get(form.get('refresh_token'));
    if (!old) return authError(res, 'refresh_token_not_found', 'Invalid Refresh Token: Refresh Token Not Found');
    if (!state.live.has(old.family)) return authError(res, 'session_not_found', 'Invalid Refresh Token: No Valid Session Found');
    if (old.client !== form.get('client_id')) return oauthError(res, 'invalid_client', 'Client does not match the session’s OAuth client');
    if (old.used) {
      // Le parent du jeton en cours est encore accepté : la réponse précédente a pu se perdre. Plus ancien : toute la famille tombe.
      const current = [...state.refresh.values()].find((t) => t.family === old.family && !t.used);
      if (current?.parent !== form.get('refresh_token')) { state.live.delete(old.family); return authError(res, 'refresh_token_already_used', 'Invalid Refresh Token: Already Used'); }
      for (const [k, t] of state.refresh) if (t === current) state.refresh.delete(k);
    }
    old.used = true;
    issue(res, { client: old.client, family: old.family, account: old.account, parent: form.get('refresh_token') });
  }

  function authorize(res, q) {
    const client = state.clients.get(q.get('client_id'));
    if (!client) return authError(res, 'oauth_client_not_found', 'invalid client_id');
    // Comparaison exacte, port compris, et pas de renvoi vers une adresse inconnue.
    if (!client.redirect_uris.includes(q.get('redirect_uri'))) return authError(res, 'validation_failed', 'invalid redirect_uri');
    const scope = q.get('scope') || 'email';
    if (q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !q.get('code_challenge') || !scope.split(' ').every((s) => ['openid', 'profile', 'email', 'phone', 'offline_access'].includes(s)))
      return back(res, q.get('redirect_uri'), { error: 'invalid_request', state: q.get('state') });
    const id = randomBytes(12).toString('hex');
    state.asked.set(id, { ...Object.fromEntries(q), scope });
    res.writeHead(302, { Location: `${base}/accord?authorization_id=${id}` }).end();
  }
  function back(res, to, params) {
    const url = new URL(to);
    for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, v);
    res.writeHead(303, { Location: url.href }).end();
  }
  function consent(res, id) {
    if (!state.asked.has(id)) return json(res, 404, { error: 'Demande inconnue.' });
    const droits = ['Voir tes sessions de focus', state.rights.readNotes && 'Lire tes notes', state.rights.writeNotes && 'Ajouter à tes notes'].filter(Boolean);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Faux Prométhée</title>
<style>body{font:16px/1.5 system-ui;max-width:26rem;margin:15vh auto;padding:0 1.5rem;color-scheme:light dark}button{font:inherit;padding:.6rem 1.2rem;margin-right:.5rem}small{opacity:.6}</style>
<h1>Relier Maxxed ?</h1><p>Maxxed pourra :</p><ul>${droits.map((d) => `<li>${d}</li>`).join('')}</ul>
<form method="post" action="/accord"><input type="hidden" name="authorization_id" value="${id}"><button name="choix" value="oui">Autoriser</button><button name="choix" value="non">Refuser</button></form>
<p><small>Faux Prométhée, sur ce Mac, pour les essais. Aucun mot de passe à donner.</small></p></html>`);
  }
  function decide(res, form) {
    const asked = state.asked.get(form.get('authorization_id'));
    state.asked.delete(form.get('authorization_id'));
    if (!asked) return json(res, 404, { error: 'Demande inconnue.' });
    if (form.get('choix') !== 'oui') return back(res, asked.redirect_uri, { error: 'access_denied', error_description: 'User denied the request', state: asked.state });
    const code = randomUUID();
    state.codes.set(code, { ...asked, account: state.account, until: Date.now() + 10 * MIN });
    back(res, asked.redirect_uri, { code, state: asked.state });
  }

  const tools = {
    me: () => ({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, current_session: null }),
    list_sessions({ from_ms, to_ms, limit = 50, cursor }) {
      if (!(to_ms > from_ms) || to_ms - from_ms > 92 * DAY) throw new Error('The range can cover at most 92 days.');
      if (!(limit >= 1 && limit <= 100)) throw new Error('limit must be between 1 and 100.');
      const opens = state.windowDays == null ? from_ms : Math.max(from_ms, (end ?? Date.now()) - state.windowDays * DAY);
      const within = (list, from) => list.filter((s) => s.ended_at_ms > from && s.started_at_ms < to_ms);
      const list = within(state.sessions, opens).sort((a, b) => b.started_at_ms - a.started_at_ms || (a.id < b.id ? 1 : -1));
      const at = cursor ? Number(Buffer.from(cursor, 'base64url').toString()) : 0, page = list.slice(at, at + limit);
      return { sessions: page.map((s) => ({ xp_earned: Math.round(s.duration_seconds / 60), end_reason: 'completed', source: 'mac', share_to_feed: false,
        in_range_seconds: Math.round((Math.min(s.ended_at_ms, to_ms) - Math.max(s.started_at_ms, opens)) / 1000), ...s })),
      next_cursor: at + limit < list.length ? Buffer.from(String(at + limit)).toString('base64url') : null,
      window_start_ms: opens, locked_before_window: opens > from_ms && within(state.sessions, from_ms).length > list.length };
    },
    get_report({ from_ms, to_ms }) {
      const list = state.sessions.filter((s) => s.started_at_ms >= from_ms && s.started_at_ms < to_ms);
      return { total_seconds: list.reduce((n, s) => n + s.duration_seconds, 0), sessions: list.length };
    },
    add_daily_note({ date, mode, text }) {
      if (!state.rights.writeNotes) throw new Error('This app was not given permission to write notes.');
      if (mode !== 'append' || !/^\d{4}-\d\d-\d\d$/.test(date) || typeof text !== 'string' || text.length > 4000) throw new Error('Invalid note.');
      state.notes.set(date, state.notes.has(date) ? `${state.notes.get(date)}\n${text}` : text);
      return { date, text: state.notes.get(date) };
    },
    list_notes({ from_ms, to_ms }) {
      if (!state.rights.readNotes) throw new Error('This app was not given permission to read notes.');
      return { notes: [...state.notes].filter(([d]) => d >= dayOf(new Date(from_ms)) && d <= dayOf(new Date(to_ms))).map(([date, text]) => ({ date, text })) };
    },
  };

  async function mcp(req, res, text) {
    if (req.method !== 'POST') return res.writeHead(405).end();
    const bearer = state.access.get(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1]);
    if (!bearer || bearer.exp < Date.now() || !state.live.has(bearer.family))
      return json(res, 401, { error: 'invalid_token' }, { 'WWW-Authenticate': `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource"` });
    let m; try { m = JSON.parse(text); } catch { return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); }
    const rpc = (code, body, headers) => {
      const full = { jsonrpc: '2.0', id: m.id ?? null, ...body };
      if (code !== 200 || !state.sse) return json(res, code, full, headers);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', ...headers });
      res.end(`: bonjour\r\n\r\nevent: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/message', params: { level: 'info', data: 'au travail' } })}\n\nevent: message\nid: 1\ndata: ${JSON.stringify(full)}\n\n`);
    };
    const version = req.headers['mcp-protocol-version'], asked = m.params?._meta?.['io.modelcontextprotocol/protocolVersion'];
    const modern = asked !== undefined && state.era !== 'ancienne';
    if (modern) {
      if (asked !== MODERN) return rpc(400, { error: { code: -32022, message: 'Unsupported protocol version', data: { supported: [MODERN], requested: asked } } });
      if (version !== asked || req.headers['mcp-method'] !== m.method || (m.method === 'tools/call' && req.headers['mcp-name'] !== m.params.name) || !m.params._meta['io.modelcontextprotocol/clientCapabilities'])
        return rpc(400, { error: { code: -32020, message: 'Header mismatch' } });
      if (m.method === 'server/discover') return rpc(200, { result: { resultType: 'complete', supportedVersions: [MODERN], capabilities: { tools: {} } } });
    } else {
      if (state.era === 'moderne') return rpc(400, { error: { code: -32022, message: 'Unsupported protocol version', data: { supported: [MODERN], requested: version ?? null } } });
      if (version && !LEGACY.includes(version)) return json(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32000, message: `Bad Request: Unsupported protocol version: ${version}` } });
      if (m.method === 'initialize') {
        const id = randomUUID();
        (state.mcpSessions ??= new Set()).add(id);
        return rpc(200, { result: { protocolVersion: LEGACY.includes(m.params.protocolVersion) ? m.params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: { name: 'faux-promethee', version: '1' } } }, { 'Mcp-Session-Id': id });
      }
      if (!req.headers['mcp-session-id']) return rpc(400, { error: { code: -32000, message: 'Bad Request: Mcp-Session-Id header is required' } });
      if (!state.mcpSessions?.has(req.headers['mcp-session-id'])) return rpc(404, { error: { code: -32001, message: 'Session not found' } });
      if (m.method === 'notifications/initialized') return res.writeHead(202).end();
    }
    if (m.method !== 'tools/call') return rpc(modern ? 404 : 200, { error: { code: -32601, message: 'Method not found' } });
    const { name, arguments: args = {} } = m.params;
    if (!Object.hasOwn(tools, name)) return rpc(200, { error: { code: -32602, message: `Unknown tool: ${name}` } });
    state.calls.push({ name, args });
    try {
      const data = tools[name](args);
      rpc(200, { result: { ...(modern && { resultType: 'complete' }), content: [{ type: 'text', text: JSON.stringify(data) }], ...(state.structured && { structuredContent: data }) } });
    } catch (e) { rpc(200, { result: { ...(modern && { resultType: 'complete' }), content: [{ type: 'text', text: e.message }], isError: true } }); }
  }

  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url, base), path = url.pathname;
      let text = '';
      for await (const c of req.setEncoding('utf8')) if ((text += c).length > 1e5) return req.destroy();
      state.requests.push(`${req.method} ${path}`);
      if (await state.hook?.(req, res, path, text)) return;
      if (path === '/mcp') return await mcp(req, res, text);
      if (path === '/.well-known/oauth-protected-resource') return json(res, 200, { resource: `${base}/mcp`, authorization_servers: [`${base}/auth/v1`], bearer_methods_supported: ['header'], resource_name: 'Faux Prométhée' });
      if (path === '/.well-known/oauth-authorization-server/auth/v1') return json(res, 200, { issuer: `${base}/auth/v1`, authorization_endpoint: `${base}/auth/v1/oauth/authorize`,
        token_endpoint: `${base}/auth/v1/oauth/token`, registration_endpoint: `${base}/auth/v1/oauth/clients/register`, scopes_supported: ['openid', 'profile', 'email', 'phone', 'offline_access'],
        response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], token_endpoint_auth_methods_supported: ['client_secret_basic', 'client_secret_post', 'none'], code_challenge_methods_supported: ['S256', 'plain'] });
      if (path === '/auth/v1/oauth/clients/register' && req.method === 'POST') {
        const c = JSON.parse(text);
        const fine = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(x.hostname)); } catch { return false; } };
        if (!Array.isArray(c.redirect_uris) || !c.redirect_uris.length || !c.redirect_uris.every(fine)) return authError(res, 'validation_failed', 'redirect_uris is required');
        const client_id = randomUUID();
        state.clients.set(client_id, c);
        return json(res, 201, { client_id, client_type: 'public', redirect_uris: c.redirect_uris, token_endpoint_auth_method: 'none', grant_types: c.grant_types, response_types: ['code'], client_name: c.client_name });
      }
      if (path === '/auth/v1/oauth/authorize') return authorize(res, url.searchParams);
      if (path === '/auth/v1/oauth/token' && req.method === 'POST') return token(res, new URLSearchParams(text));
      if (path === '/accord') return req.method === 'POST' ? decide(res, new URLSearchParams(text)) : consent(res, url.searchParams.get('authorization_id'));
      json(res, 404, { error: 'Adresse inconnue.' });
    } catch (e) { console.error(e); if (!res.headersSent) json(res, 500, { error: 'Erreur du faux service.' }); }
  });
  await new Promise((ok, no) => server.on('error', no).listen(port, '127.0.0.1', ok));
  base = `http://127.0.0.1:${server.address().port}`;
  return { url: base, state, close: () => new Promise((ok) => { server.close(ok); server.closeAllConnections(); }) };
}

/** Va sur une page comme un navigateur (`fetch` s'annonce comme un script, que Maxxed refuse à l'adresse de retour). Rend { status, text, location }. */
export const browse = (url, { method = 'GET', body, headers = {} } = {}) => new Promise((ok, no) => {
  const r = request(url, { method, headers: { 'Sec-Fetch-Mode': 'navigate', 'Sec-Fetch-Dest': 'document', 'Sec-Fetch-Site': 'cross-site', ...(body && { 'Content-Type': 'application/x-www-form-urlencoded' }), ...headers } }, async (res) => {
    let text = '';
    for await (const c of res.setEncoding('utf8')) text += c;
    ok({ status: res.statusCode, text, location: res.headers.location ?? null });
  });
  r.on('error', no).end(body);
});
/** Répond à la page d'accord à la place de la personne et rend l'adresse de retour. L'ouvrir avec `browse` finit la connexion. */
export async function approve(page, yes = true) {
  const { location } = await browse(page), id = new URL(location).searchParams.get('authorization_id');
  return (await browse(new URL('/accord', location), { method: 'POST', body: `authorization_id=${id}&choix=${yes ? 'oui' : 'non'}` })).location;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: o } = parseArgs({ options: { port: { type: 'string', default: '4766' }, graine: { type: 'string', default: 'maxxed' }, jours: { type: 'string', default: '120' },
    fin: { type: 'string' }, duree: { type: 'string', default: '3600' }, epoque: { type: 'string', default: 'double' }, fenetre: { type: 'string' }, 'sans-notes': { type: 'boolean' } } });
  const end = o.fin ? Date.parse(o.fin) : undefined;
  if (end !== undefined && !Number.isFinite(end)) throw new Error('--fin attend une date comme 2026-12-27T17:40.');
  const { url, state } = await fakePromethee({ port: Number(o.port), seed: o.graine, days: Number(o.jours), end, lifetime: Number(o.duree), era: o.epoque,
    windowDays: o.fenetre ? Number(o.fenetre) : null, rights: { readNotes: !o['sans-notes'], writeNotes: !o['sans-notes'] } });
  console.log(`Faux Prométhée : ${state.sessions.length} sessions inventées. Lance Maxxed avec TMT_PROMETHEE=${url}`);
}
