// Vérifie, dans la vraie page et sur une famille inventée : le titre dans la bannière et rien par-dessus le dessin, les messages qu'on referme,
// la fiche qui s'ouvre à côté du chemin sur « Lien », les étiquettes qui ne paraissent que là où le réglage agit, et des légendes qui tiennent
// sur une ligne et ne bougent pas au survol :
//   node maquettes/verifier-banniere.mjs
// Il faut Chrome. Aucune donnée réelle n'est lue.
import { chrome, ouvrirSite } from './essai-site.mjs';

if (!chrome) { console.log('La bannière n’est pas vérifiée : il faut Chrome'); process.exit(0); }

/* ---------- La famille inventée : dix générations au-dessus de « zelie », aux noms longs ---------- */

const personnes = [], unions = [], VILLES = ['Valmorin', 'Saint-Ourle-sur-la-Grande-Brècheville', 'Brècheville', 'Aulnay', 'Pierrefonds'];
const NOMS = ['Morvandel', 'de Verlune de Haute-Roche', 'Pralong', 'Quercine de la Tour du Bois', 'Brisac', 'Savelin', 'de Montfalcor de Rosles', 'Aubépine'];
let n = 0;
function gens(id, prenom, nom, sexe, ne) { personnes.push({ id, prenom, nom, sexe, naissance: { date: String(ne), lieu: VILLES[n++ % VILLES.length] }, ...(ne < 1940 ? { deces: { date: String(ne + 70) } } : {}) }); return id; }
function monter(enfant, g, ne) { // deux parents, puis les leurs : toute la lignée sur six générations, les pères seuls ensuite
  if (g > 10) return;
  const h = gens(`${enfant}p`, `Aristide-Théophile ${g}`, NOMS[n % NOMS.length], 'M', ne), f = g <= 6 ? gens(`${enfant}m`, `Marie-Charlotte ${g}`, NOMS[(n + 3) % NOMS.length], 'F', ne + 2) : null;
  unions.push({ pere: h, mere: f, enfants: [enfant] });
  monter(h, g + 1, ne - 29); if (f) monter(f, g + 1, ne - 27);
}
gens('zelie', 'Zélie', 'Morvandel', 'F', 1960); monter('zelie', 2, 1932);
const ancien = `zelie${'p'.repeat(9)}`, autre = `zelie${'p'.repeat(8)}`, DONNEES = {
  famille: { depart: 'zelie', personnes, unions },
  carte: { lieux: Object.fromEntries(VILLES.map((v, i) => [v, { id: `v${i}` }])), points: Object.fromEntries(VILLES.map((v, i) => [`v${i}`, { nom: v, lat: 43.6 + i * 1.3, lon: 0.4 + i, precision: 'commune', pays: 'France' }])), residences: [], sans: [] },
};

const { attendre, egal, ok, js, dire, calme, aller, clic, touche, fin, compte } = await ouvrirSite(DONNEES, 'zelie');
const TAILLES = [[1440, 900], [1024, 768], [390, 844]];
const taille = (l, h) => dire('Emulation.setDeviceMetricsOverride', { width: l, height: h, deviceScaleFactor: 1, mobile: false });
const pages = { arbre: '/', stats: '/ancetres/zelie', ancetres: '/ancetres/zelie', carte: '/carte' };
async function voir(vue) { await aller(pages[vue]); if (vue === 'ancetres') await clic('.zone-eventail [data-vers-eventail="libre"]'); await attendre(1200); egal(await js('etat.vue'), vue, `la page ${vue}`); }

/* ---------- La bannière : le titre à sa place, rien par-dessus le dessin ---------- */

const BANNIERE = `(() => { const r = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; };
  const t = [...document.querySelectorAll('#intitule > div')].find((e) => e.getClientRects().length), b = r('#bandeau'), m = r('main'), boutons = r('#commun .ancre'), tr = t?.getBoundingClientRect();
  return { titre: t?.querySelector('h2').textContent.trim() || '', sous: b.bottom <= m.top + .5, gene: Boolean(tr && boutons && tr.right > boutons.left + .5 && tr.bottom > boutons.top && boutons.bottom > tr.top),
    large: document.documentElement.scrollWidth <= innerWidth, rang: r('#vues')?.height || 0, unLigne: [...(t?.querySelectorAll('h2, p') || [])].every((e) => e.getClientRects().length === 0 || e.getBoundingClientRect().height < 30) }; })()`;
const REGLER = `monde.opt.blasons = true; monde.opt.titres = false; monde.opt.particule = false; AVEC_PARTICULE = false; monde.opt.personnalites = true; monde.opt.dates = false; etat.voulu = etat.niveau = monde.niveau = 3; Affichage.suivre(); peindreVues();`;
for (const [l, h] of TAILLES) {
  await taille(l, h);
  for (const vue of Object.keys(pages)) {
    await voir(vue);
    for (const regles of [false, true]) {
      if (regles) { await js(REGLER); await attendre(500); }
      const x = await js(BANNIERE), ou = `${vue} ${l}×${h}${regles ? ', réglé' : ''}`;
      ok(x.titre, `${ou} : le titre est dans la bannière`); ok(x.sous, `${ou} : rien par-dessus le dessin`); ok(!x.gene, `${ou} : le titre ne passe pas sous les boutons`); ok(x.large, `${ou} : rien ne déborde`); ok(x.unLigne, `${ou} : titre et sous-titre sur une ligne`);
      if (!regles) egal(x.rang, 0, `${ou} : sans réglage, pas de rangée`); else ok(x.rang > 0 && x.rang < 60, `${ou} : la rangée des étiquettes, sur une ligne`);
    }
  }
}
await taille(1440, 900);

/* ---------- Une étiquette seulement là où le réglage change quelque chose ---------- */

const ids = () => js(`[...document.querySelectorAll('#vues:not([hidden]) [data-raz]')].map((b) => b.dataset.raz).sort()`);
await voir('arbre'); await js(`monde.opt.dates = false; monde.opt.blasons = true; Affichage.suivre(); peindreVues();`);
egal(await ids(), ['blasons', 'dates']);
await clic('#b-carte'); await attendre(600); egal(await ids(), ['blasons'], 'les dates ne changent rien à la carte');
await clic('#b-noms'); egal(await ids(), [], 'ni les dates ni les blasons ne changent la page des familles');
ok(await js(`!document.body.textContent.includes('ne change rien') && !document.body.textContent.includes('ne changent rien') && !document.querySelector('#vues li.hors')`), 'plus de réglage grisé ni d’explication');
egal(await js('[monde.opt.dates, monde.opt.blasons]'), [false, true], 'le réglage est gardé');
await clic('#b-carte'); await attendre(600); await clic('#vues [data-raz="blasons"]'); await clic('#b-arbre'); egal(await ids(), ['dates'], 'ôté sur la carte : les autres restent');

/* ---------- Un message refermé ne revient pas ---------- */

await voir('ancetres');
const mot = () => js(`(() => { const z = document.querySelector('#an-mot'); return z.hidden ? '' : z.querySelector('span').textContent; })()`);
const chercher = async (id) => { await js(`Ancetres.choisir(${JSON.stringify(id)})`); await calme(); await attendre(200); };
await js('Ancetres.generations(4)'); await calme(); await chercher(ancien); ok(await mot(), 'une personne trop loin : on le propose');
egal(await js(`document.querySelector('#an-mot .taire')?.ariaLabel`), 'Fermer');
await clic('#an-mot .taire'); egal(await mot(), '');
await chercher('zelie'); await chercher(ancien); egal(await mot(), '', 'refermé, il ne revient pas');
await chercher(autre); ok(await mot(), 'un autre message paraît');
for (let i = 0; i < 3 && (await mot()); i++) await touche('Escape', 27); // Échap ferme la fiche, puis le message
egal(await mot(), '', 'Échap le referme');

/* ---------- « Lien » : la fiche à côté du chemin ---------- */

for (const [l, h] of TAILLES) {
  await taille(l, h); await aller(`/lien/zelie/${ancien}`);
  const etatLien = () => js(`({ vue: etat.vue, a: etat.a, b: etat.b, fiche: new URLSearchParams(location.search).get('fiche'), volet: document.querySelector('#lien').classList.contains('cote') })`);
  await clic('#lien .moi1[data-id="zeliep"]'); egal(await etatLien(), { vue: 'lien', a: 'zelie', b: ancien, fiche: 'zeliep', volet: true }, `Lien ${l} : la fiche s’ouvre, on reste`);
  ok(await js(`document.querySelector('#contenu h2').textContent.includes('Aristide')`), 'sa fiche');
  await js('history.back()'); await attendre(600); egal(await etatLien(), { vue: 'lien', a: 'zelie', b: ancien, fiche: null, volet: false }, '« précédent » la referme');
  await js('history.forward()'); await attendre(600); egal((await etatLien()).fiche, 'zeliep', '« suivant » la rouvre');
  await touche('Escape', 27); await attendre(500); egal((await etatLien()).volet, false, 'Échap la ferme');
}
await taille(1440, 900); await aller(`/lien/zelie/${ancien}?fiche=zeliep`); ok(await js(`document.querySelector('#lien').classList.contains('cote') && etat.choisi === 'zeliep'`), 'l’adresse envoyée rouvre la fiche');

/* ---------- Au survol, rien ne bouge ; rien sur deux lignes ---------- */

const BOITES = `JSON.stringify(['#bandeau', '#vues', '#legende', '#legende-carte', '#legende-an', '.zone-eventail .legende', '.cle'].map((s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const r = e.getBoundingClientRect(); return [s, r.x, r.y, r.width, r.height, ...[...e.querySelectorAll('li')].map((x) => x.offsetHeight)]; }))`;
const DEUX = `(() => { const mal = [], g = document.createRange();
  for (const z of document.querySelectorAll('#bandeau, #legende, #legende-carte, #legende-an, .cle, .zone-eventail .legende')) {
    const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) { if (!t.textContent.trim() || t.parentElement.closest('.vh, .note, .cle-aide, p.cle-aide, [hidden]')) continue; g.selectNodeContents(t); const hauts = [...g.getClientRects()].map((r) => Math.round(r.top)); if (hauts.length > 1 && Math.max(...hauts) - Math.min(...hauts) > 6) mal.push(t.textContent); }
  }
  return mal; })()`;
const souris = (x, y) => dire('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }).then(() => attendre(60));
for (const [l, h] of TAILLES) {
  await taille(l, h);
  for (const vue of [...Object.keys(pages), 'noms']) {
    if (vue === 'noms') await aller('/familles'); else await voir(vue);
    await js(`legendeOuverte = true; try { legende(); } catch {} document.querySelector('[data-signes][aria-expanded="false"]')?.click();`); await attendre(700);
    const ou = `${vue} ${l}×${h}`;
    egal(await js(DEUX), [], `${ou} : un libellé sur deux lignes`);
    // vingt endroits du dessin, puis les noms de la légende
    const points = await js(`(() => { const z = document.querySelector({ arbre: '#scene', stats: '.cadre-eventail', ancetres: '#eventail', carte: '#carte', noms: '#noms' }[etat.vue]).getBoundingClientRect(), p = [];
      for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) p.push([z.left + z.width * (i + .5) / 5, Math.min(innerHeight - 4, z.top + z.height * (j + .5) / 4)]);
      for (const b of [...document.querySelectorAll('[data-suivre]')].filter((e) => e.getClientRects().length).slice(0, 20)) { const r = b.getBoundingClientRect(); p.push([r.x + 8, r.y + r.height / 2]); }
      return p; })()`);
    ok(points.length >= 20, `${ou} : vingt survols`);
    await souris(1, 1); const avant = await js(BOITES);
    for (const [x, y] of points) { await souris(x, y); egal(await js(BOITES), avant, `${ou} : au survol en ${Math.round(x)},${Math.round(y)}, rien ne bouge`); }
    egal(await js(DEUX), [], `${ou} : un libellé sur deux lignes, au survol`);
  }
}

egal(await js('__erreurs'), [], 'aucune erreur');
console.log(`La bannière, les messages, le lien et les légendes : ${compte()} vérifications, tout est juste`);
fin();
