// Vérifie que l'arbre se range à côté de la page, sans la gêner :
//   node maquettes/verifier-rangement.mjs
// D'abord rangement.js tout seul, sur une famille inventée. Puis, si Chrome est là et que donnees/famille.json existe, la vraie page.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
let checks = 0; const ok = (cond, msg) => { assert.ok(cond, msg); checks++; }, attendre = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- rangement.js seul ---------- */

const page = vm.createContext({ console, performance }); vm.runInContext(['var self = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('monde.js')].join('\n;\n'), page);
const personnes = [], unions = [], naitre = (sexe, ne) => { const id = `p${personnes.length}`; personnes.push({ id, prenom: `Prénom${personnes.length}`, nom: `Nom${personnes.length % 9}`, sexe, naissance: ne % 7 ? { date: String(ne) } : null }); return id; }; // quelques-uns sans date
const unir = (pere, mere, enfants) => unions.push({ id: `u${unions.length}`, pere, mere, enfants });
const descendre = (id, ne, reste, autant) => { if (!reste) return; const enfants = Array.from({ length: autant }, (_, i) => naitre(i % 2 ? 'F' : 'M', ne + 26 + 2 * i)); unir(id, naitre('F', ne + 1), enfants); for (const e of enfants) descendre(e, ne + 28, reste - 1, 2); };
const remonter = (id, ne, reste) => { if (!reste) return; const pere = naitre('M', ne - 30), mere = naitre('F', ne - 28), freres = [1, 2].map((i) => naitre('M', ne + i)); unir(pere, mere, [id, ...freres]); if (reste > 1) descendre(freres[0], ne, 2, 3); remonter(pere, ne - 30, reste - 1); remonter(mere, ne - 28, reste - 1); };
const moi = naitre('M', 1990); remonter(moi, 1990, 5); { const a = personnes.find((p) => p.sexe === 'M' && +p.naissance?.date < 1900).id, b = naitre('F', 1990); unir(a, b, [naitre('M', 2010)]); } // et un remariage qui fait se croiser des fils
page.brut = { personnes, unions }; page.moi = moi; vm.runInContext('({ P, F } = construireDonneesFamille(brut)); var chemins = calculerChemins(moi).chemins;', page);

const recus = [], ouvrir = () => { const o = vm.createContext({ console, performance, setTimeout, postMessage: (m) => recus.push(structuredClone(m)) }); o.self = o; o.importScripts = (...l) => { for (const f of l) vm.runInContext(lire(f.slice(1)), o); }; vm.runInContext(lire('rangement.js'), o); return o; };
let ouvrier = ouvrir();
const S = [...vm.runInContext('gensDepuis(moi, 0)', page)], gens = structuredClone(vm.runInContext('plierGens()', page)), num = new Map(gens.ids.map((x, i) => [x, i])), options = { mode: 'tout', forme: 0.6 };
const demander = async (m) => { recus.length = 0; ouvrier.onmessage({ data: { cle: 1, n: 1, moi, centre: moi, S: Int32Array.from(S, (x) => num.get(x)), options, ecart: 'normal', niveau: 2, ...m } }); for (const t = Date.now(); !recus.some((r) => r.fini); await attendre(5)) assert.ok(Date.now() - t < 60000, 'il finit'); return recus.filter((r) => r.recette).at(-1); };
ok(!JSON.stringify(gens).includes('Nom'), 'les noms restent dans la page'); ouvrier.onmessage({ data: { gens } });
page.S = new Set(S); page.options = options;
const places = (code) => JSON.stringify(vm.runInContext(`(() => { const d = ${code}; return [d.note, d.croisements, d.x0, d.x1, d.y1, [...d.pos].map(([i, g]) => [i, g.x, g.y]), d.liens.map((l) => [l.u.id, l.sx, l.sy, l.by, l.ponts, l.es.map((e) => [e.id, e.x, e.y])]), d.renvois.map((x) => x.id), d.noces.map((x) => x.id)]; })()`, page));
for (const [ecart, niveau] of [['normal', 2], ['large', 2], ['tres', 3], ['serre', 1]]) {
  const r = await demander({ cle: 1, ecart, niveau, n: 2 }); page.r = r.recette; page.e = ecart; page.k = niveau;
  const direct = places(`espacer(self.d0 ||= disposer(moi, S, options), S, options, ECARTS[e], brancheDe(chemins, k))`), rejoue = places(`disposerUne(moi, S, { ...options, ...r, ecarts: ECARTS[e], branche: brancheDe(chemins, k) })`);
  ok(rejoue === direct, `${ecart} : la page pose chacun où la recherche l'a mis`);
  const su = await demander({ cle: 9, ecart, niveau, n: 3, su: r.normal.essai, fini: true }); page.r = su.recette;
  ok(recus.length === 1 && places(`disposerUne(moi, S, { ...options, ...r, ecarts: ECARTS[e], branche: brancheDe(chemins, k) })`) === direct, `${ecart} : l'ordre déjà connu ne se cherche plus`);
}
const ancien = ouvrier; for (const k of [0, 1, 2, 3, 4, 5]) { // un enfant change de parents : les mêmes gens, d'autres liens. Rien ne doit rester des anciens
  const larges = unions.filter((u) => u.enfants.length > 2), de = larges[(k * 3) % larges.length], vers = unions[(k * 5 + 2) % unions.length], e = de.enfants.at(-1); if (de === vers || e === moi) continue; de.enfants.pop(); vers.enfants.push(e);
  vm.runInContext('({ P, F } = construireDonneesFamille(brut)); calculerChemins.dernier = null;', page); const change = structuredClone(vm.runInContext('plierGens()', page)), rendu = [];
  for (const o of [ancien, ouvrir()]) { ouvrier = o; o.onmessage({ data: { gens: change } }); rendu.push(JSON.stringify([...(await demander({ cle: 20 + k, ecart: 'large', n: 10 + k })).recette.glisses])); }
  ok(rendu[0] === rendu[1], `lien changé (${k}) : comme s'il découvrait la famille`);
}
ouvrier = ancien; await attendre(150); recus.length = 0; await attendre(150); ok(!recus.length, 'une fois rangé, plus rien ne tourne');
console.log(`OK — ${checks} vérifications réussies sur le rangement à côté de la page`);

/* ---------- La vraie page ---------- */

const chrome = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => fs.existsSync(f));
if (!chrome || !fs.existsSync(path.join(ici, '../donnees/famille.json')) || typeof WebSocket === 'undefined') { console.log('La page elle-même n’est pas vérifiée : il faut Chrome et donnees/famille.json'); process.exit(0); }
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'genealogie-')), enfants = [], lancer = (cmd, args, motif, env = {}) => new Promise((oui, non) => { const p = spawn(cmd, args, { env: { ...process.env, ...env } }); enfants.push(p); let s = ''; for (const f of [p.stdout, p.stderr]) f.on('data', (x) => { s += x; const m = motif.exec(s); if (m) oui(m[1]); }); p.on('exit', () => non(new Error(`${path.basename(cmd)} s’est arrêté : ${s.slice(-300)}`))); });
async function essayer() { // ouvrir Ancêtres, laisser l'arbre se préparer, puis l'ouvrir
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }), dire = (m, p) => cdp(m, p, sessionId);
  const js = async (expression) => { const r = await dire('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'erreur dans la page'); return r.result.value; };
  await dire('Page.enable'); await dire('Performance.enable'); await dire('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await dire('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.clear(); localStorage.setItem('genealogie-moi', '""'); window.__longues = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __longues.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); document.addEventListener('genealogie:pret', () => requestAnimationFrame(() => requestAnimationFrame(() => { window.__la = performance.now(); })));` });
  await dire('Page.navigate', { url: `http://127.0.0.1:${port}/ancetres` });
  const jusqua = async (quoi, code, ms = 60000) => { for (const t = Date.now(); !(await js(code).catch(() => false)); await attendre(50)) assert.ok(Date.now() - t < ms, quoi); };
  await jusqua('la page s’affiche', 'Boolean(window.__la)'); const pret = 'planCourant && !planCourant.recherche && !Rangement.demande && !monde.attente && planCourant.prets.size > 0';
  await jusqua('l’arbre finit de se ranger pendant qu’on regarde Ancêtres', pret); assert.equal(await js('etat.vue'), 'stats', 'on est resté sur Ancêtres');
  const longues = await js('__longues.filter(([t]) => t > __la)');
  await attendre(400); const temps = async () => (await dire('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value, t0 = await temps(); await attendre(1500); const repos = Math.round(1000 * (await temps() - t0));
  await js(`window.__calculs = 0; for (const f of ['disposerUne', 'espacer', 'marquesDe']) { const g = window[f]; window[f] = (...a) => { __calculs++; return g(...a); }; } { const g = Rangement.demander; Rangement.demander = function (...a) { __calculs++; return g.apply(this, a); }; } document.querySelector('#b-arbre').click()`);
  await jusqua('l’arbre s’ouvre', `etat.vue === 'arbre' && !document.querySelector('.vole') && !Ancetres.V.vol`, 8000); await attendre(300);
  const r = { longues, repos, calculs: await js('__calculs'), pret: await js(pret), dessine: await js(`(() => { const t = document.querySelector('#toile'), d = t.getContext('2d').getImageData(0, 0, t.width, t.height).data, s = new Set(); for (let i = 0; i < d.length; i += 4 * 97) s.add(d[i] << 16 | d[i + 1] << 8 | d[i + 2]); return s.size; })()`) };
  await cdp('Target.closeTarget', { targetId }); return r;
}
let port, cdp;
try {
  port = await lancer('python3', [path.join(ici, 'serveur.py'), '0'], /127\.0\.0\.1:(\d+)/, { GENEALOGIE_MODIFS: 'aucune', PYTHONUNBUFFERED: '1' });
  const ws = new WebSocket(await lancer(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dossier}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], /DevTools listening on (ws:\S+)/)); await new Promise((r, n) => { ws.onopen = r; ws.onerror = n; });
  let k = 0; const suites = new Map(); ws.onmessage = ({ data }) => { const m = JSON.parse(data), s = suites.get(m.id); if (s) { suites.delete(m.id); if (m.error) s[1](new Error(m.error.message)); else s[0](m.result); } };
  cdp = (method, params = {}, sessionId) => new Promise((oui, non) => { suites.set(++k, [oui, non]); ws.send(JSON.stringify({ id: k, method, params, sessionId })); });
  let r; for (let essai = 0; essai < 3; essai++) { r = await essayer(); if (r.longues.every(([, d]) => d <= 50) && r.repos < 60) break; } // l'ordinateur peut être occupé ailleurs : le meilleur de trois
  assert.deepEqual(r.longues.filter(([, d]) => d > 50), [], 'aucune tâche de plus de 50 ms pendant que l’arbre se range');
  assert.ok(r.repos < 60, `une fois l’arbre rangé, la page ne travaille plus : ${r.repos} ms`);
  assert.equal(r.calculs, 0, 'l’arbre s’ouvre sans rien recalculer'); assert.ok(r.pret, 'et il est complet'); assert.ok(r.dessine > 20, 'et il est dessiné');
  console.log('OK — l’arbre se prépare derrière Ancêtres, sans gêner la page, et s’ouvre sans calcul');
} finally { for (const p of enfants) { p.removeAllListeners('exit'); p.kill(); } setTimeout(() => { fs.rmSync(dossier, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 400); }
