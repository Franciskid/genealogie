// Vérifie, dans la vraie page, le choix commun « Qui › Dans quel sens : Les deux · Ancêtres · Descendants », le clic au centre de l'éventail,
// et le panneau d'une personne d'une page à l'autre :
//   node maquettes/verifier-portee.mjs
// Il faut Chrome et donnees/famille.json ; les personnes sont choisies d'après leurs liens, jamais par leur nom. Les règles sans page sont dans verifier-liens.mjs.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = process.env.CHROME || ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((f) => fs.existsSync(f));
if (!chrome || !fs.existsSync(path.join(ici, '../donnees/famille.json')) || typeof WebSocket === 'undefined') { console.log('Le choix commun n’est pas vérifié : il faut Chrome et donnees/famille.json'); process.exit(0); }
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'genealogie-')), enfants = [], lancer = (cmd, args, motif, env = {}) => new Promise((oui, non) => { const p = spawn(cmd, args, { env: { ...process.env, ...env } }); enfants.push(p); let s = ''; for (const f of [p.stdout, p.stderr]) f.on('data', (x) => { s += x; const m = motif.exec(s); if (m) oui(m[1]); }); p.on('exit', () => non(new Error(`${path.basename(cmd)} s’est arrêté : ${s.slice(-300)}`))); });
// Quelqu’un regarde : la personne que les données désignent, écrite comme si on l’avait choisie sur cet appareil.
const MOI = JSON.stringify(JSON.parse(fs.readFileSync(path.join(ici, '../donnees/famille.json'))).depart);
let port, cdp, checks = 0; const egal = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; }, ok = (x, msg) => { assert.ok(x, msg); checks++; };

async function onglet(tel = false) {
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank' }), { sessionId } = await cdp('Target.attachToTarget', { targetId, flatten: true }), dire = (m, p) => cdp(m, p, sessionId);
  const js = async (expression) => { const r = await dire('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'erreur dans la page'); return r.result.value; };
  await dire('Page.enable'); await dire('Emulation.setDeviceMetricsOverride', tel ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); if (tel) await dire('Emulation.setTouchEmulationEnabled', { enabled: true });
  await dire('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('genealogie-moi', ${JSON.stringify(MOI)}); window.__erreurs = []; addEventListener('error', (e) => __erreurs.push(e.message)); document.addEventListener('genealogie:pret', () => requestAnimationFrame(() => requestAnimationFrame(() => { window.__la = true; })));` });
  const jusqua = async (quoi, code, ms = 15000) => { for (const t = Date.now(); !(await js(code).catch(() => false)); await attendre(40)) assert.ok(Date.now() - t < ms, quoi); };
  const calme = () => jusqua('l’animation finit', '!Ancetres.V.anim && !Ancetres.V.vol && !document.querySelector(".vole")').then(() => attendre(150));
  const aller = async (url) => { await js('window.__la = false').catch(() => {}); await dire('Page.navigate', { url: `http://127.0.0.1:${port}${url}` }); await jusqua(`${url} s’affiche`, 'window.__la === true && Boolean(etat.moi)', 60000); await calme(); };
  const presser = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await dire('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); await calme(); };
  const touche = async (key, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await dire('Input.dispatchKeyEvent', { type, key, code: key === 'Enter' ? 'Enter' : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: key === 'Enter' ? 13 : key.toUpperCase().charCodeAt(0), modifiers, ...(key === 'Enter' ? { text: '\r' } : {}) }); await calme(); };
  const qui = `if (document.querySelector('#p-qui').hidden) document.querySelector('#b-qui').click();`;
  const choisir = async (k) => { await js(`(() => { ${qui} document.querySelector('#p-qui [data-a="sens"][data-v="${k}"]')?.click(); fermerVolets(); })()`); await calme(); };
  // [le sens pressé dans « Qui », les sens proposés, le filtre, les étiquettes, ce que l'éventail ouvre en haut et en bas]
  const etat = async () => js(`(() => { ${qui} const l = [...document.querySelectorAll('#p-qui [data-a="sens"]')], V = Ancetres.V; const r = { presse: l.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.v), montres: l.filter((b) => b.offsetWidth).length, voir: VUE.voir.map((t) => t.split('.')[0]), puces: document.querySelectorAll('#vues [data-puce]').length, eventail: ['stats', 'ancetres'].includes(etat.vue) ? [V.hautOuvre, V.descOuvre] : null }; fermerVolets(); return r; })()`);
  return { js, dire, aller, presser, touche, choisir, etat, calme, jusqua, fermer: () => cdp('Target.closeTarget', { targetId }) };
}

async function bureau() {
  const o = await onglet(), { js, etat, choisir, aller, calme } = o; await aller('/carte');
  const { x, sans } = await js(`(() => { const l = [...P.values()].filter((p) => p.parents.length && ancetres(p.id).size > 60), n = (p) => gensDescendants(p.id).size; return { x: l.reduce((a, b) => (n(b) > n(a) ? b : a)).id, sans: l.find((p) => !enfantsDe(p.id).length).id }; })()`), ou = encodeURIComponent;

  // « Les deux » est tout le monde ; la page Ancêtres montre ses ancêtres sans rien choisir.
  await aller(`/carte?depuis=${ou(x)}`); egal(await etat(), { presse: ['ad'], montres: 3, voir: [], puces: 0, eventail: null });
  await js(`document.querySelector('#b-stats').click()`); await calme(); egal(await etat(), { presse: ['a'], montres: 3, voir: [], puces: 0, eventail: [1, 0] }, 'ses ancêtres, sous-entendus');
  await js(`document.querySelector('#b-carte').click()`); await calme(); egal(await etat(), { presse: ['ad'], montres: 3, voir: [], puces: 0, eventail: null }, 'la carte montre encore tout le monde');

  // Un choix fait sur la carte ne range ni ne dessine l'arbre pendant le clic ; il est prêt quand on y arrive.
  await js(`window.__c = []; for (const f of ['planter', 'replacer', 'marquesDe', 'disposerUne']) { const g = window[f]; window[f] = (...a) => { __c.push(f); return g(...a); }; }`);
  egal(await js(`(async () => { document.querySelector('#b-qui').click(); for (const k of ['a', 'd', 'ad', 'd', 'ad', 'd']) document.querySelector('#p-qui [data-a="sens"][data-v="' + k + '"]').click(); const n = __c.length; fermerVolets(); await new Promise((r) => requestAnimationFrame(() => setTimeout(r))); return [n, __c.length]; })()`), [0, 0], 'l’arbre attend son tour');
  await o.jusqua('l’arbre se prépare derrière la carte', `planCourant && !planCourant.recherche && !Rangement.demande && !monde.attente && __c.filter((f) => f === 'planter').length === 1`, 60000); ok(true); egal((await etat()).presse, ['d']);

  // Les trois éventails, leur adresse, Précédent, Suivant, recharger, et l'annulation.
  await aller(`/ancetres/${ou(x)}`); const pas = { ad: [1, 1], d: [0, 1], a: [1, 0] };
  for (const k of ['ad', 'd', 'a', 'd']) { const voir = k === 'a' ? [] : [k]; /* « Ancêtres » est ce que la page montre d'origine : rien à écrire */ await choisir(k); egal(await etat(), { presse: [k], montres: 3, voir, puces: 0, eventail: pas[k] }, k); egal(await js(`new URLSearchParams(location.search).getAll('voir').map((t) => t.split('.')[0]).join()`), voir.join()); }
  await js('history.back()'); await attendre(200); await calme(); egal((await etat()).presse, ['a'], 'Précédent'); await js('history.forward()'); await attendre(200); await calme(); egal((await etat()).presse, ['d'], 'Suivant');
  await o.touche('z', await js('MAC') ? 4 : 2); egal((await etat()).presse, ['a'], 'annuler'); await choisir('d');
  await aller(await js('location.pathname + location.search')); egal(await etat(), { presse: ['d'], montres: 3, voir: ['d'], puces: 0, eventail: [0, 1] }, 'rechargée');
  await js(`document.querySelector('#b-vies').click()`); await calme(); egal((await etat()).presse, ['d'], 'les autres pages suivent');

  // Les anciens liens, et la lignée de quelqu'un d'autre.
  for (const suite of ['', '&explorer=1']) { await aller(`/ancetres/${ou(x)}?descendants=1${suite}`); egal(await etat(), { presse: ['ad'], montres: 3, voir: ['ad'], puces: 0, eventail: [1, 1] }, `descendants=1${suite}`); }
  await aller(`/arbre/descendants/${ou(x)}?depuis=${ou(sans)}`); { const e = await etat(); egal([e.presse, e.puces], [[], 1], 'son étiquette le dit, et sans descendant il n’y a pas de sens à choisir'); }

  // Personne en dessous : « Dans quel sens » n'est pas proposé ; et l'on y arrive sans erreur depuis « Descendants ».
  await aller(`/ancetres/${ou(x)}?voir=d.${ou(x)}`); await js(`regarderDepuis(${JSON.stringify(sans)})`); await calme(); egal(await etat(), { presse: [], montres: 0, voir: [], puces: 0, eventail: [1, 0] });
  egal(await js(`(() => { document.querySelector('#b-qui').click(); const t = document.querySelector('#p-qui').textContent; fermerVolets(); return [t.includes('Dans quel sens'), t.includes('Cousins'), t.includes('Générations de descendants')]; })()`), [false, false, false]);
  await js(`choisirPortee('d')`); await calme(); egal((await etat()).voir, [], 'un sens impossible ne fait rien');

  // Le centre : sa fiche s'ouvre, et se referme ; à la souris et au clavier ; en dessin, en toile, et dans l'exploration.
  const milieu = () => js(`(() => { if (etat.vue === 'stats') { const m = document.querySelector('.eventail').getScreenCTM(); return [m.e, m.f]; } const r = document.querySelector('#eventail').getBoundingClientRect(); return [r.x + Ancetres.V.t.x, r.y + Ancetres.V.t.y]; })()`), ouverte = () => js('etat.choisi');
  for (const suite of ['', `?voir=ad.${ou(x)}`, `?voir=d.${ou(x)}`, '?gens=12', '?explorer=1', `?explorer=1&voir=d.${ou(x)}`]) {
    await aller(`/ancetres/${ou(x)}${suite}`); egal(await ouverte(), null); await o.presser(...await milieu()); egal(await ouverte(), x, `le centre ouvre la fiche, ${suite}`);
    await attendre(450); await o.presser(...await milieu()); egal(await ouverte(), null, `et la referme, ${suite}`);
  }
  await js(`document.querySelector('#eventail').focus()`); await o.touche('Enter'); egal(await ouverte(), x, 'Entrée ouvre'); await o.touche('Enter'); egal(await ouverte(), null, 'Entrée referme');
  // Une branche dépliée : le centre est cette personne, et le chemin du retour reste sous les yeux.
  await aller(`/ancetres/${ou(x)}?explorer=1`); const racine = await js(`Ancetres.V.ev.haut(Ancetres.V.ev.racine).findIndex((n) => n && Ancetres.V.ev.haut(n).some(Boolean)) ? 'm' : 'p'`); await aller(`/ancetres/${ou(x)}?explorer=1&racine=${racine}`); await o.presser(...await milieu());
  egal(await js(`[etat.choisi === Ancetres.V.base.id, etat.choisi === etat.moi, document.querySelector('#contenu [data-branche="replier"]:not([hidden])') !== null, document.querySelector('.sujet-an [data-replier]') !== null]`), [true, false, true, true]);
  await js(`document.querySelector('.sujet-an [data-replier]').click()`); await calme(); ok(await js('Ancetres.V.base === Ancetres.V.ev.racine'), 'revenu à l’éventail entier');
  egal(await js('__erreurs'), []); await o.fermer(); return x;
}

async function telephone(x) {
  const o = await onglet(true), ou = encodeURIComponent;
  for (const url of [`/?depuis=${ou(x)}`, `/ancetres/${ou(x)}?voir=ad.${ou(x)}`, `/ancetres/${ou(x)}?explorer=1`, `/carte?depuis=${ou(x)}`, `/noms?depuis=${ou(x)}`, `/vies?depuis=${ou(x)}`]) {
    await o.aller(url); const { large, boutons, choix } = await o.js(`(() => { const large = document.documentElement.scrollWidth, boutons = [...document.querySelectorAll('#commun .bouton')].map((b) => [b.scrollWidth <= b.clientWidth, b.getBoundingClientRect().right <= 390, b.offsetHeight >= 40]); document.querySelector('#b-qui').click(); const choix = [...document.querySelectorAll('#p-qui button')].map((b) => [b.getBoundingClientRect().height >= 32, b.getBoundingClientRect().right <= 390]); fermerVolets(); return { large, boutons, choix }; })()`);
    const page = url.split('?')[0].split('/')[1] || 'arbre';
    ok(large <= 390, `${page} ne déborde pas : ${large}`); ok(boutons.length === 2 && boutons.every((b) => b.every(Boolean)), `les deux boutons tiennent et se touchent : ${page}`); ok(choix.length >= 3 && choix.every((b) => b.every(Boolean)), `les choix de « Qui » se touchent : ${page}`);
  }
  egal(await o.js('__erreurs'), []); await o.fermer();
}

// La personne choisie reste choisie et son panneau ouvert d'une page à l'autre ; le bouton « Voir où est cette personne » y mène.
async function panneau(x, tel) {
  const o = await onglet(tel), { js, aller, calme } = o, ou = encodeURIComponent; await aller(`/?depuis=${ou(x)}`);
  // a : un ancêtre proche, à plusieurs places s'il y en a un ; non : quelqu'un qui n'est pas un ancêtre.
  const { a, non, nom } = await js(`(() => { const G = [...rangsAscendance(etat.moi)].filter(([id, g]) => id !== etat.moi && Math.min(...g) <= 8); const a = (G.find(([, g]) => g.length > 1) || G.at(-1))[0]; const non = [...P.values()].find((p) => p.id !== etat.moi && p.parents.length && !ancetres(etat.moi).has(p.id)).id; return { a, non, nom: P.get(a).nom }; })()`);
  const vu = () => js(`(() => { const c = document.querySelector('#cote').getBoundingClientRect(), s = document.querySelector('#stats'); return [etat.vue, etat.choisi, Boolean(document.querySelector('#contenu .qui')) && c.width > 0 && c.height > 0 && (etat.vue !== 'stats' || s.classList.contains('cote'))]; })()`);
  const clic = async (sel) => { await js(`document.querySelector(${JSON.stringify(sel)}).click()`); await attendre(250); await calme(); };
  const pas = { stats: '#b-stats', ancetres: '.deux-vues [data-vers-eventail="libre"]', ensemble: '#ancetres [data-vers-eventail="page"]', carte: '#b-carte', arbre: '#b-arbre' };
  const mener = async (k) => { await clic(pas[k]); await o.jusqua(`arriver : ${k}`, `etat.vue === '${k === 'ensemble' ? 'stats' : k}' && !document.querySelector('.vole')`); await calme(); };
  await aller(`/personne/${ou(a)}?depuis=${ou(x)}`); egal(await vu(), ['arbre', a, true]);
  for (const k of ['stats', 'ancetres', 'ensemble', 'carte', 'stats', 'arbre', 'carte', 'arbre', 'stats']) { await mener(k); egal(await vu(), [k === 'ensemble' ? 'stats' : k, a, true], `le panneau suit : ${k}`); }
  for (let i = 0; i < 4; i++) { await js('history.back()'); await attendre(900); await calme(); egal((await vu()).slice(1), [a, true], 'Précédent'); }
  for (let i = 0; i < 4; i++) { await js('history.forward()'); await attendre(900); await calme(); egal((await vu()).slice(1), [a, true], 'Suivant'); }
  for (const [url, vue] of [[`/ancetres/${ou(x)}/personne/${ou(a)}`, 'stats'], [`/ancetres/${ou(x)}/personne/${ou(a)}?explorer=1`, 'ancetres'], [`/carte/personne/${ou(a)}?depuis=${ou(x)}`, 'carte']]) { await aller(url); egal(await vu(), [vue, a, true], `adresse ${vue}`); }
  // Le bouton, en haut de la fiche, sur chaque page ; il n'y en a plus d'autre.
  for (const k of ['arbre', 'stats', 'ancetres', 'carte']) {
    await mener(k); const b = await js(`(() => { const b = document.querySelector('#contenu .qui [data-situer]'); if (!b) return null; const r = b.getBoundingClientRect(); return [b.getAttribute('aria-label'), r.width >= 40 && r.height >= 40, r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth, Boolean(document.querySelector('#contenu [data-pres]'))]; })()`);
    egal(b, ['Voir où est cette personne', true, true, false], `le bouton sur ${k}`);
  }
  await mener('stats'); await clic('#contenu [data-situer]'); await attendre(900); ok(await js(`d3.zoomTransform(document.querySelector('.eventail')).k > 1.5`), 'on s’approche, sans changer de page'); ok(await js(`etat.vue === 'stats' && Boolean(document.querySelector('.eclat'))`), 'et la case s’éclaire');
  ok(await js(`(() => { const e = document.querySelector('.eclat'), b = document.querySelector('.eventail path[data-c="' + Ancetres.V.ev.chemin(Ancetres.V.place) + '"]').getBoundingClientRect(); return Math.hypot(parseFloat(e.style.left) - b.x - b.width / 2, parseFloat(e.style.top) - b.y - b.height / 2) < 40; })()`), 'le cercle est sur sa case');
  const n = await js('Ancetres.V.places.length'); if (n > 1) { egal(await js(`document.querySelector('.mot-an').textContent`), `Place 1 sur ${n}`); await clic('#contenu [data-situer]'); await attendre(900); egal(await js(`document.querySelector('.mot-an').textContent`), `Place 2 sur ${n}`); }
  // Pas un ancêtre : le panneau s'ouvre quand même, et le dit.
  await aller(`/personne/${ou(non)}?depuis=${ou(x)}`); await mener('stats'); egal(await vu(), ['stats', non, true]); ok(await js(`Boolean(document.querySelector('#contenu .an-non')) && document.querySelector('#contenu [data-situer]').disabled`), 'il n’est pas dans l’éventail, et la fiche le dit');
  // Un nom reste choisi de même ; refermé à la main, le panneau reste fermé à la page suivante.
  await aller(`/nom/${ou(nom)}?depuis=${ou(x)}`); await mener('stats'); egal(await js(`[Boolean(etat.nom), document.querySelector('#stats').classList.contains('cote')]`), [true, true], 'un nom aussi');
  await aller(`/ancetres/${ou(x)}/personne/${ou(a)}`); await clic('#contenu [data-fermer]');
  for (const k of ['ancetres', 'ensemble', 'carte', 'stats', 'arbre']) { await mener(k); egal(await js(`[etat.choisi, etat.vue !== 'stats' || !document.querySelector('#stats').classList.contains('cote')]`), [null, true], `refermé, il le reste : ${k}`); }
  egal(await js('__erreurs'), []); await o.fermer();
}

try {
  port = await lancer('python3', [path.join(ici, 'serveur.py'), '0'], /127\.0\.0\.1:(\d+)/, { GENEALOGIE_MODIFS: 'aucune', PYTHONUNBUFFERED: '1' });
  const ws = new WebSocket(await lancer(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dossier}`, '--no-first-run', '--no-default-browser-check', 'about:blank'], /DevTools listening on (ws:\S+)/)); await new Promise((r, n) => { ws.onopen = r; ws.onerror = n; });
  let k = 0; const suites = new Map(); ws.onmessage = ({ data }) => { const m = JSON.parse(data), s = suites.get(m.id); if (s) { suites.delete(m.id); if (m.error) s[1](new Error(m.error.message)); else s[0](m.result); } };
  cdp = (method, params = {}, sessionId) => new Promise((oui, non) => { suites.set(++k, [oui, non]); ws.send(JSON.stringify({ id: k, method, params, sessionId })); });
  const x = await bureau(); await telephone(x); await panneau(x, false); await panneau(x, true); console.log(`OK — ${checks} vérifications réussies sur le choix commun, le centre de l’éventail et le panneau`);
} catch (e) { console.error(e); process.exitCode = 1; } finally { for (const p of enfants) { p.removeAllListeners('exit'); p.kill(); } setTimeout(() => { fs.rmSync(dossier, { recursive: true, force: true }); process.exit(process.exitCode || 0); }, 400); }
