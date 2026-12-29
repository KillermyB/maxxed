import { readFileSync, writeFileSync } from 'node:fs';
export default async (a) => { await a.go(process.env.DEMO); await a.wait(3000);
  const o = await a.js(`(async()=>{const LIST=[['total','multiple'],['promethee','balance'],['total','ticket'],['outils','duel']];${readFileSync('outils/essai-son-page.js', 'utf8')}})()`); writeFileSync('son.json', o); console.log(JSON.parse(o).ua, JSON.parse(o).words); };
