// Connexion à Promethee : OAuth 2.1, client public, PKCE. Règles : spécification MCP 2026-07-28 (basic/authorization) et serveur OAuth de Supabase.
// Le jeton ne sort de ce fichier que vers les adresses ci-dessous. Il n'est ni journalisé, ni mis dans la base, ni rendu par l'API.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { dataDir } from '../store.js';

const REAL = { mcp: 'https://mcp.promethee.io/mcp', origins: ['https://qnnqnfitlaffcadtunuk.supabase.co', 'https://auth.promethee.io'] };
const WAIT = 10 * 60_000;

export const fail = (status, message, more) => Object.assign(new Error(message), { status, ...more });
const expired = () => fail(409, 'La connexion à Promethee a expiré. Relie-la de nouveau.', { expired: true });

/** Le vrai service, ou un faux sur ce Mac pour les tests et la démo. Jamais une autre adresse : le jeton y partirait. */
export function place(test = process.env.TMT_PROMETHEE) {
  if (!test) return REAL;
  const { protocol, hostname, origin } = new URL(test);
  if (protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(hostname)) throw new Error('TMT_PROMETHEE attend une adresse de ce Mac, comme http://127.0.0.1:4766.');
  return { mcp: `${origin}/mcp`, origins: [origin] };
}

/** Une requête, durée et taille bornées. Une redirection est une erreur : la suivre enverrait un jeton ailleurs. `stop` peut finir la lecture plus tôt. */
export async function ask(url, { max = 1e6, stop, ...init } = {}) {
  const decoder = new TextDecoder();
  let size = 0, text = '';
  try {
    const res = await fetch(url, { ...init, headers: { 'User-Agent': 'Maxxed', ...init.headers }, redirect: 'error', signal: AbortSignal.timeout(Number(process.env.TMT_PROMETHEE_TIMEOUT) || 15_000) });
    for await (const c of res.body ?? []) {
      if ((size += c.length) > max) throw new Error('trop gros');
      text += decoder.decode(c, { stream: true });
      if (stop?.(res, text)) break;
    }
    return { status: res.status, headers: res.headers, text };
  } catch { throw fail(502, 'Promethee ne répond pas. Vérifie ta connexion internet.'); }
}
const json = (text) => { try { return JSON.parse(text); } catch { return null; } };
const secret = () => randomBytes(32).toString('base64url');
const digest = (s) => createHash('sha256').update(String(s)).digest();
const isToken = (s) => typeof s === 'string' && /^[\x21-\x7e]{1,16000}$/.test(s);
/** Une empreinte du compte, lue dans le jeton : sert seulement à ne pas mélanger les sessions de deux comptes. */
const accountOf = (jwt) => { const sub = json(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString())?.sub; return typeof sub === 'string' && sub ? digest(sub).toString('hex').slice(0, 16) : null; };

export function openAuth({ onNewAccount, where = place() }) {
  const file = () => join(dataDir(), 'promethee.json'), draft = () => `${file()}.neuf`;
  const allowed = (u) => { try { const { origin, username, hash } = new URL(u); return where.origins.includes(origin) && !username && !hash; } catch { return false; } };

  /** La connexion gardée. Celle d'un autre service (démo, tests) ou dont l'adresse a été changée ne compte pas. */
  function link() {
    let c; try { c = json(readFileSync(file(), 'utf8')); } catch { return null; }
    return c?.resource === where.mcp && allowed(c.token) ? c : null;
  }
  // Écrit d'un coup, sans attente : une déconnexion ne peut pas passer entre le brouillon et le fichier.
  function save(c) {
    rmSync(draft(), { force: true });
    writeFileSync(draft(), JSON.stringify(c), { mode: 0o600, flag: 'wx' });
    renameSync(draft(), file());
  }

  async function discover() {
    const odd = () => fail(502, 'Promethee annonce une page de connexion inattendue. Rien n’a été envoyé.');
    const read = async (url) => { const r = await ask(url, { max: 1e5 }); if (r.status !== 200) throw fail(502, 'Promethee est momentanément indisponible.'); return json(r.text) ?? {}; };
    const { resource, authorization_servers: servers } = await read(new URL('/.well-known/oauth-protected-resource', where.mcp)), issuer = servers?.[0];
    if (resource !== where.mcp || !allowed(issuer)) throw odd();
    const at = new URL(issuer), meta = await read(`${at.origin}/.well-known/oauth-authorization-server${at.pathname.replace(/\/$/, '')}`);
    if (meta.issuer !== issuer || ![meta.authorization_endpoint, meta.token_endpoint, meta.registration_endpoint].every(allowed) || !meta.code_challenge_methods_supported?.includes('S256')) throw odd();
    return meta;
  }

  async function register(meta, redirect) {
    // Supabase compare l'adresse de retour au caractère près, port compris : un autre port demande un autre enregistrement.
    const r = await ask(meta.registration_endpoint, { method: 'POST', max: 1e5, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ client_name: 'Maxxed',
      application_type: 'native', redirect_uris: [redirect], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] }) });
    const id = json(r.text)?.client_id;
    if (![200, 201].includes(r.status) || !isToken(id)) throw fail(502, 'Promethee a refusé d’enregistrer Maxxed. Réessaie plus tard.');
    return { id, issuer: meta.issuer, redirect };
  }

  // Une seule demande à la fois, gardée en mémoire. Un second clic pendant la préparation rend la même adresse.
  let asked = null, starting = null, tries = 0;
  async function begin(port) {
    const redirect = `http://127.0.0.1:${port}/promethee/retour`, meta = await discover(), known = link()?.client;
    // Un enregistrement gardé ne ressert qu'une fois sans succès : Promethee a pu l'oublier, et sa page d'erreur ne nous revient pas.
    const client = !tries++ && known?.issuer === meta.issuer && known.redirect === redirect ? known : await register(meta, redirect);
    asked = { state: secret(), verifier: secret(), client, token: meta.token_endpoint, named: meta.authorization_response_iss_parameter_supported === true, until: Date.now() + WAIT };
    const url = new URL(meta.authorization_endpoint);
    // offline_access seul : ni e-mail ni profil. Sans scope, Supabase donnerait l'e-mail. Les droits sur les sessions et les notes se choisissent sur la page de Promethee.
    const scope = meta.scopes_supported?.includes('offline_access') ? { scope: 'offline_access' } : {};
    for (const [k, v] of Object.entries({ response_type: 'code', client_id: client.id, redirect_uri: redirect, code_challenge: digest(asked.verifier).toString('base64url'),
      code_challenge_method: 'S256', state: asked.state, resource: where.mcp, ...scope })) url.searchParams.set(k, v);
    return url.href;
  }

  async function grant(endpoint, params) {
    const r = await ask(endpoint, { method: 'POST', max: 1e5, headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams({ ...params, resource: where.mcp }).toString() });
    const t = json(r.text);
    if (r.status === 200 && isToken(t?.access_token) && /^bearer$/i.test(t.token_type))
      return { access: t.access_token, refresh: isToken(t.refresh_token) ? t.refresh_token : null, expires: Date.now() + (Number(t.expires_in) || 3600) * 1000 };
    // Un vrai refus vient de Promethee, en JSON. Tout le reste (panne, portail d'un hôtel) ne fait pas perdre la connexion.
    if ([400, 401, 403].includes(r.status) && (t?.error || t?.error_code)) return null;
    throw fail(502, 'Promethee est momentanément indisponible.');
  }

  async function finish(q) {
    const it = asked, iss = q.get('iss');
    // Un faux retour ne touche pas à la demande en cours. Le bon ne sert qu'une fois, même s'il échoue.
    if (!it || it.until < Date.now() || !timingSafeEqual(digest(q.get('state')), digest(it.state))) throw fail(400, 'Cette demande n’est plus valable.');
    asked = null;
    if (iss === null ? it.named : iss !== it.client.issuer) throw fail(400, 'Cette réponse ne vient pas de Promethee.');
    if (!q.get('code')) throw fail(403, 'L’accès n’a pas été autorisé.');
    const t = await grant(it.token, { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: it.client.redirect, client_id: it.client.id, code_verifier: it.verifier });
    if (!t) throw fail(502, 'Promethee a refusé la connexion.');
    const account = accountOf(t.access);
    if (!account || account !== link()?.account) onNewAccount();
    tries = 0;
    save({ resource: where.mcp, token: it.token, client: it.client, account, since: Date.now(), ...t });
  }

  const drop = (c) => { if (link()?.access === c.access) save({ ...c, access: null, refresh: null }); };
  async function renew(c) {
    const t = c.refresh && await grant(c.token, { grant_type: 'refresh_token', refresh_token: c.refresh, client_id: c.client.id });
    if (!t) { drop(c); throw expired(); }
    // Déconnecté ou relié à un autre compte pendant l'attente : ce jeton n'a plus à être gardé.
    if (link()?.refresh !== c.refresh) throw expired();
    save({ ...c, ...t, refresh: t.refresh ?? c.refresh });
    return t.access;
  }
  let renewing = null;
  return {
    mcp: where.mcp, link, finish,
    connect: (port) => (starting ??= begin(port).finally(() => { starting = null; })),
    waiting: () => Boolean(asked && asked.until > Date.now()),
    /** Un jeton valable. `refused` : celui que le serveur vient de refuser. Le renouvellement est partagé, car un jeton de renouvellement ne sert qu'une fois. */
    async token(refused) {
      const c = link();
      if (!c?.access) throw expired();
      if (c.access !== refused && c.expires - Date.now() > 60_000) return c.access;
      return renewing ??= renew(c).finally(() => { renewing = null; });
    },
    refuse(token) { const c = link(); if (c?.access === token) drop(c); throw expired(); },
    forget() { asked = null; tries = 0; for (const f of [draft(), file()]) rmSync(f, { force: true }); },
  };
}
