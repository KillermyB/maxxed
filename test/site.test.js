// Les pages du site n'exécutent que leurs propres scripts : l'en-tête CSP doit connaître chaque script écrit dans une page.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const SITE = new URL('../site/', import.meta.url);
const read = (name) => readFileSync(new URL(name, SITE), 'utf8');
const pages = readdirSync(SITE).filter((name) => name.endsWith('.html'));
const all = JSON.parse(read('vercel.json')).headers.find((h) => h.source === '/(.*)').headers;
const csp = all.find((h) => h.key === 'Content-Security-Policy').value;

test('site : chaque script écrit dans une page est connu de la CSP', () => {
  assert.ok(pages.length >= 4);
  const seen = new Set();
  for (const page of pages) {
    for (const [, attrs, code] of read(page).matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (!code.trim() || attrs.includes('application/ld+json')) continue;
      const hash = `'sha256-${createHash('sha256').update(code).digest('base64')}'`;
      assert.ok(csp.includes(hash), `${page} : ajoute ${hash} à script-src dans site/vercel.json`);
      seen.add(hash);
    }
  }
  assert.equal((csp.match(/'sha256-/g) ?? []).length, seen.size, 'une empreinte de la CSP ne sert plus');
});

test('site : aucun script, style ou gestionnaire venu d’ailleurs', () => {
  for (const page of pages) {
    const html = read(page);
    assert.doesNotMatch(html, /<script[^>]+src="(?:https?:)?\/\//, page);
    assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"[^>]+href="(?:https?:)?\/\//, page);
    assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+=/i, page);
  }
  assert.match(csp, /default-src 'none'/);
  assert.doesNotMatch(csp, /script-src[^;]*unsafe/);
});
