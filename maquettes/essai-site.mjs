// La vraie page dans Chrome sans écran, servie avec des données inventées : ce que partagent verifier-filtres.mjs et verifier-carte.mjs.
// Aucune donnée réelle n'est lue : seuls les fichiers du site le sont, et ce qu'on passe en « donnees ».
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), attendre = (ms) => new Promise((r) => setTimeout(r, ms));
export const chrome = typeof WebSocket === 'undefined' ? null : process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => fs.existsSync(f));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };

// donnees : { famille, carte, … } par nom de fichier, et « api » pour les adresses du serveur qu'on imite ; moi : qui regarde, ou null pour un appareil où rien n’est enregistré. Rend de quoi piloter la page, puis fermer().
export async function ouvrirSite(donnees, moi) {
  const serveur = http.createServer((q, r) => {
    const chemin = decodeURIComponent(q.url.split('?')[0]), d = /^\/donnees\/(\w+)\.json$/.exec(chemin);
    if (d) { if (!donnees[d[1]]) { r.writeHead(404).end(); return; } r.writeHead(200, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(donnees[d[1]])); return; }
    if (donnees.api?.[chemin]) { r.writeHead(200, { 'Content-Type': TYPES['.json'] }).end(JSON.stringify(donnees.api[chemin])); return; }
    const fichier = path.join(ici, path.extname(chemin) ? chemin : 'index.html'); // une adresse sans extension est une page du site
    if (!fichier.startsWith(ici) || /^\/(api|cartes|donnees)\//.test(chemin) || !fs.existsSync(fichier)) { r.writeHead(404).end(); return; }
    r.writeHead(200, { 'Content-Type': TYPES[path.extname(fichier)] || 'application/octet-stream' }).end(fs.readFileSync(fichier));
  });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'genealogie-')), enfants = [];
  const lancer = (cmd, args, motif) => new Promise((oui, non) => { const x = spawn(cmd, args); enfants.push(x); let s = ''; x.stderr.on('data', (d) => { s += d; const r = motif.exec(s); if (r) oui(r[1]); }); x.on('exit', () => non(new Error(`Chrome s’est arrêté : ${s.slice(-300)}`))); });
  const fin = () => { serveur.close(); for (const x of enfants) { x.removeAllListeners('exit'); x.kill(); } setTimeout(() => { fs.rmSync(dossier, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 400); };
  let checks = 0;
  await new Promise((r) => serveur.listen(0, '127.0.0.1', r)); const port = serveur.address().port;
  const ws = new WebSocket(await lancer(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dossier}`, '--no-first-run', '--no-default-browser-check', '--use-gl=angle', '--enable-unsafe-swiftshader', 'about:blank'], /DevTools listening on (ws:\S+)/)); await new Promise((r, n) => { ws.onopen = r; ws.onerror = n; });
  let k = 0; const suites = new Map(); ws.onmessage = ({ data }) => { const x = JSON.parse(data), s = suites.get(x.id); if (s) { suites.delete(x.id); if (x.error) s[1](new Error(x.error.message)); else s[0](x.result); } };
  const cdp = (method, params = {}, sessionId) => new Promise((oui, non) => { suites.set(++k, [oui, non]); ws.send(JSON.stringify({ id: k, method, params, sessionId })); });
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }), dire = (x, y) => cdp(x, y, sessionId);
  await dire('Page.enable'); await dire('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await dire('Page.addScriptToEvaluateOnNewDocument', { source: `window.__erreurs = JSON.parse(sessionStorage.getItem('erreurs') || '[]'); addEventListener('error', (e) => { if (e.message) __erreurs.push(e.message); }); addEventListener('unhandledrejection', (e) => __erreurs.push(String(e.reason))); document.addEventListener('genealogie:pret', () => requestAnimationFrame(() => requestAnimationFrame(() => { window.__la = true; })));` });

  const egal = (a, b, msg = JSON.stringify(a)?.slice(0, 200)) => { assert.deepEqual(a, b, msg); checks++; }, ok = (x, msg = 'attendu vrai') => { assert.ok(x, msg); checks++; };
  const js = async (expression) => { const r = await dire('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description || 'erreur dans la page'}\n${expression.slice(0, 200)}`); return r.result.value; };
  const jusqua = async (quoi, code, ms = 15000) => { for (const t = Date.now(); !(await js(code).catch(() => false)); await attendre(30)) assert.ok(Date.now() - t < ms, quoi); };
  const calme = () => jusqua('la page se pose', 'typeof Ancetres !== "undefined" && !Ancetres.V.anim && !Ancetres.V.vol && !document.querySelector(".vole")').then(() => attendre(60));
  // Chaque visite repart d'un navigateur neuf : rien d'enregistré, sauf ce qu'on demande.
  async function aller(url, prefs = {}) {
    // La toute première visite part d’une page blanche, qui n’a pas de mémoire : on passe d’abord par le site.
    if (await js('location.protocol !== "http:"')) { await dire('Page.navigate', { url: `http://127.0.0.1:${port}/style.css` }); await jusqua('le site répond', 'location.protocol === "http:"'); }
    await js(`window.__la = false; localStorage.clear(); sessionStorage.clear(); ${moi == null ? '' : `localStorage.setItem('genealogie-moi', '${JSON.stringify(moi)}');`} ${Object.entries(prefs).map(([c, v]) => `localStorage.setItem(${JSON.stringify(c)}, ${JSON.stringify(v)});`).join('')}`).catch(() => {});
    await dire('Page.navigate', { url: `http://127.0.0.1:${port}${url}` });
    await jusqua(`${url} s’affiche`, `window.__la === true${moi == null ? '' : ' && Boolean(etat.moi)'}`, 30000); await calme();
  }
  const clic = async (sel) => { ok(await js(`Boolean(document.querySelector(${JSON.stringify(sel)}))`), `${sel} est là`); await js(`document.querySelector(${JSON.stringify(sel)}).click()`); await calme(); };
  const touche = async (key, code) => { for (const type of ['keyDown', 'keyUp']) await dire('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: code }); await calme(); };
  const ouvrir = async (panneau, sous = '') => { await js(`fermerVolets(); Affichage.ouvrir('${panneau}', '${sous}')`); await attendre(30); };
  const fermer = () => js('fermerVolets()');
  return { attendre, egal, ok, js, dire, jusqua, calme, aller, clic, touche, ouvrir, fermer, fin, compte: () => checks };
}
