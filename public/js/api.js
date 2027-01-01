import { watched } from './dom.js';
import * as anon from './anon.js';

async function call(path, options) {
  let res;
  try { res = await fetch('/api/' + path, options); }
  catch { throw Object.assign(new Error('Le service local ne répond pas. Vérifie que Maxxed est bien lancé.'), { offline: true }); }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error || `Le service local a renvoyé une erreur ${res.status}. Réessaie, puis relance Maxxed si elle revient.`);
  return body;
}

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '')).toString();
const out = (o) => (o.project ? { ...o, project: anon.real(o.project) } : o);
const cache = new Map();
export const clearCache = () => cache.clear();
const keep = (key, p) => { cache.set(key, p); if (cache.size > 40) cache.delete(cache.keys().next().value); };

export function overview(params) {
  const key = qs(params);
  if (!cache.has(key)) {
    const p = call('overview?' + qs(out(params))).then(anon.mask.overview);
    p.catch(() => cache.delete(key));
    keep(key, p);
  }
  return cache.get(key);
}
export function focus(params) {
  const key = 'focus?' + qs(params);
  if (!cache.has(key)) {
    const p = call('focus?' + qs(out(params))).then(anon.mask.focus);
    p.catch(() => cache.delete(key));
    keep(key, p);
  }
  return cache.get(key);
}
export const sessions = (params) => call('sessions?' + qs(out(params))).then(anon.mask.sessions);
/** Où partent les tokens : les causes de la période et ses sessions les plus chères, ou la raison d'une seule session. */
export const reasons = (params) => call('raisons?' + qs(out(params))).then(anon.mask.sessions);
export const reasonOf = (s, params) => call('raisons?' + qs(out({ ...params, session: s.ref, de: s.source })));
export const coverage = () => call('coverage');
export const pricing = () => call('pricing');
export const settings = async () => {
  const s = await call('settings');
  // La langue a changé dans une autre fenêtre : celle-ci se recharge, une seule fois.
  try {
    if (!s.language || s.language === document.documentElement.lang) sessionStorage.removeItem('tmt.langue');
    else if (sessionStorage.getItem('tmt.langue') !== s.language) { sessionStorage.setItem('tmt.langue', s.language); location.reload(); }
  } catch { /* stockage indisponible : la langue suivra à la prochaine ouverture */ }
  return s;
};
export const reportInfo = () => call('retour');
export const sendReport = (o) => call('retour', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) });
/** Les lectures automatiques ne se signalent pas. vue=1 : quelqu'un regarde, le service lit plus souvent. */
export const status = () => call('status' + (watched() ? '?vue=1' : '')).then((s) => (s.quiet ? { ...s, scanning: false } : s));
export const agents = () => call('agents');
export const rescan = () => call('rescan', { method: 'POST' });
export const saveSettings = (s) => call('settings', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(s) });
export const putAvatar = (blob) => call('avatar', { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob });
export const deleteAvatar = () => call('avatar', { method: 'DELETE' });
export const updates = () => call('updates');
export const checkUpdates = () => call('updates', { method: 'POST' });
export const groups = () => call('groups').then(anon.mask.groups);
export const addGroup = (from, to) => call('groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: anon.real(from), to: anon.real(to) }) }).then(anon.mask.groups);
export const removeGroup = (from) => call('groups?' + qs({ from: anon.real(from) }), { method: 'DELETE' }).then(anon.mask.groups);
export const cloud = () => call('cloud').then(anon.mask.cloud);
export const importCloud = (text) => call('cloud', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) }).then(anon.mask.cloud);
export const startCloud = (project, from) => call('cloud/start', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project: anon.real(project), from }) }).then(anon.mask.cloud);
export const deleteCloud = (project) => call('cloud?' + qs({ project: anon.real(project) }), { method: 'DELETE' }).then(anon.mask.cloud);
export const importFile = (file) => call('import', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
export const promethee = () => call('promethee');
export const connectPromethee = () => call('promethee/connect', { method: 'POST' });
export const syncPromethee = () => call('promethee/sync', { method: 'POST' });
export const saveNote = (note) => call('promethee', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note }) });
export const saveNoteProjects = (noteProjects) => call('promethee', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ noteProjects }) });
export const unlinkPromethee = () => call('promethee', { method: 'DELETE' });
export const total = () => call('total');
export const limits = () => call('limits');
export const conseil = () => call('conseil');
