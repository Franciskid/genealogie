// Vérifie, dans la vraie page et sur une famille inventée, les deux boutons « Qui » et « Apparence » : ce que chaque panneau propose sur chaque page,
// qu'aucun réglage n'est à deux endroits, que rien n'est actif sans son étiquette sous la bannière, que × et « Tout remettre » reviennent à l'origine,
// que les anciennes adresses montrent les mêmes personnes, et les trois façons de colorer l'éventail :
//   node maquettes/verifier-filtres.mjs
// Il faut Chrome. Aucune donnée réelle n'est lue : la famille, ses lieux, ses titres et ses personnalités sont écrits ci-dessous.
import { chrome, ouvrirSite } from './essai-site.mjs';

if (!chrome) { console.log('Les réglages ne sont pas vérifiés : il faut Chrome'); process.exit(0); }

/* ---------- La famille inventée ---------- */

const personnes = [], unions = [], VILLES = ['Valmorin', 'Saint-Ourle', 'Brècheville'];
function gens(id, prenom, nom, sexe, ne, extra = {}) {
  personnes.push({ id, prenom, nom, sexe, naissance: { date: String(ne), lieu: VILLES[ne % 3] }, ...(ne < 1940 ? { deces: { date: String(ne + 70) } } : {}), ...extra });
  return id;
}
const union = (pere, mere, ...enfants) => unions.push({ pere, mere, enfants });
// « zelie » regarde. Huit générations au-dessus d'elle, dont trois nées avant 1800 ; deux enfants ; des cousins germains et issus de germains.
gens('zelie', 'Zélie', 'Morvandel', 'F', 1960); gens('frere', 'Anselme', 'Morvandel', 'M', 1963);
gens('mari', 'Ulric', 'Savelin', 'M', 1958); gens('fils', 'Octave', 'Savelin', 'M', 1988); gens('fille', 'Ondine', 'Savelin', 'F', 1991);
union('mari', 'zelie', 'fils', 'fille');
let [p, m, fam] = ['pere', 'mere', 'Morvandel'];
gens('pere', 'Côme', 'Morvandel', 'M', 1932); gens('mere', 'Flore', 'de Verlune', 'F', 1934); union('pere', 'mere', 'zelie', 'frere');
let enfant = 'pere';
for (let g = 2, ne = 1903; g <= 8; g++, ne -= 29) { // la lignée des pères remonte jusque vers 1730
  const h = gens(`h${g}`, `Aïeul${g}`, 'Morvandel', 'M', ne), f = gens(`f${g}`, `Aïeule${g}`, g % 2 ? 'Quercine' : 'Pralong', 'F', ne + 2);
  union(h, f, enfant, ...(g === 2 ? ['oncle'] : g === 3 ? ['grandOncle'] : [])); enfant = h;
}
gens('oncle', 'Lazare', 'Morvandel', 'M', 1936); gens('germain', 'Tiphaine', 'Morvandel', 'F', 1964); union('oncle', null, 'germain');
gens('grandOncle', 'Eloi', 'Morvandel', 'M', 1905); gens('cousin', 'Berthe', 'Morvandel', 'F', 1935); union('grandOncle', null, 'cousin'); gens('issu', 'Maxence', 'Brisac', 'M', 1965); union(null, 'cousin', 'issu');
gens('vh', 'Denis', 'de Verlune', 'M', 1901); gens('vf', 'Élise', 'Brisac', 'F', 1905); union('vh', 'vf', 'mere');

const DONNEES = {
  famille: { depart: 'zelie', personnes, unions },
  carte: { lieux: Object.fromEntries(VILLES.map((v, i) => [v, { id: `v${i}` }])), points: Object.fromEntries(VILLES.map((v, i) => [`v${i}`, { nom: v, lat: 44 + i, lon: 1 + i, precision: 'commune', pays: 'France' }])), residences: [], sans: [] },
  personnalites: { personnes: [{ id: 'h4', court: 'Aïeul', rang: 1, domaine: 'armes', accroche: 'Capitaine inventé.', faits: [] }], familles: [] },
  vies: { recits: [], groupes: [], metiers: [], honneurs: [], points: {}, conflits: [], guerres: [], terres: 0,
    titres: { h3: { rang: 'comte', titre: 'Comte', terre: 'Valmorin', confiance: 'à confirmer' } },
    maisons: [{ id: 'm1', nom: 'Le Clos inventé', commune: 'Valmorin', departement: 'Lot', pays: 'France', lat: 44, lon: 1, precision: 'commune', type: 'maison', epoque: '1800', accroche: 'Une maison inventée.', histoire: '', familles: ['Morvandel'], personnes: [{ id: 'h3' }], cousins: [], sources: [], photos: [], passages: [], doutes: [] }] },
};

const { attendre, egal, ok, js, dire, calme, aller, clic, touche, ouvrir, fermer, fin, compte } = await ouvrirSite(DONNEES, 'zelie');

// Ce qui est réglé, lu dans le programme et non dans les panneaux : si ceci diffère de l'origine, une étiquette doit le dire.
const REGLE = `JSON.stringify([VUE.voir, VUE.sans, Object.entries({ points: 'groupes', familles: true, regions: false, noms: 'complet', epouse: false, particule: true, dates: true, pays: true, generations: true, titres: true, personnalites: false, blasons: false, maisons: false, doublons: false, ecart: 'normal' }).filter(([k, d]) => (monde.opt[k] ?? d) !== d).map(([k]) => k), monde.opt.jusque ?? null, Ancetres.V.gens === Ancetres.normalGens() ? null : String(Ancetres.V.gens), Ancetres.V.gensBas == null ? null : String(Ancetres.V.gensBas), Ancetres.V.largeur, Ancetres.V.couleurs, etat.voulu, Object.keys(COULEURS_PERSO), [...choixFiltres], texteFiltre, LaCarte.G.an ?? (Epoque.ouvert() ? Epoque.an() : null), LaCarte.G.seulConnus, etat.moi])`;
const etiquettes = () => js('Affichage.etiquettes().map((x) => x.id)');
// Les × réellement écrits sous la bannière de la page qu'on voit.
const sousLeTitre = () => js(`[...document.querySelectorAll('#vues:not([hidden]) [data-raz]')].filter((b) => b.offsetWidth).map((b) => b.dataset.raz)`);
async function toutOter() { for (let i = 0; i < 12 && (await sousLeTitre()).length; i++) await clic('#vues:not([hidden]) [data-raz]'); }

const PAGES = [['arbre', '/'], ['ensemble', '/ancetres'], ['exploration', '/ancetres?explorer=1'], ['carte', '/carte'], ['noms', '/noms'], ['vies', '/vies']];
const CHOIX = `[...document.querySelectorAll('#PANNEAU [data-a], #PANNEAU [data-niveau]')].filter((b) => !['fermer', 'retour', 'rep', 'plus', 'voir', 'texte'].includes(b.dataset.a)).map((b) => (b.dataset.niveau ? 'niveau:' + b.dataset.niveau : b.dataset.a + ':' + (b.dataset.v ?? '')))`;
const selecteur = (panneau, cle) => { const [a, v] = cle.split(':'); return a === 'niveau' ? `#${panneau} [data-niveau="${v}"]` : `#${panneau} [data-a="${a}"]${['annee', 'connus'].includes(a) ? '' : `[data-v="${v}"]`}`; };
// Les réglages d'un panneau sur la page, avec ceux de sa seconde vue.
async function reglagesDe(panneau, sous) {
  await ouvrir(panneau); const l = new Map((await js(CHOIX.replaceAll('PANNEAU', panneau))).map((c) => [c, '']));
  if (await js(`Boolean(document.querySelector('#${panneau} [data-a="${sous}"]'))`)) { await ouvrir(panneau, sous); for (const c of await js(CHOIX.replaceAll('PANNEAU', panneau))) l.set(c, sous); }
  await fermer(); return l;
}

async function panneaux() {
  const titres = async (panneau, sous = '') => { await ouvrir(panneau, sous); const r = await js(`[...document.querySelectorAll('#${panneau} .p-titre')].map((e) => e.childNodes[0].textContent)`); await fermer(); return r; };
  const coches = async (panneau, sous = '') => { await ouvrir(panneau, sous); const r = await js(`[...document.querySelectorAll('#${panneau} .coche span')].map((e) => e.textContent)`); await fermer(); return r; };
  await aller('/');
  egal(await titres('p-qui'), ['Dans quel sens', 'Générations d’ancêtres', 'Cousins']);
  egal(await titres('p-apparence'), ['Couleurs', 'Sur les fiches']);
  egal(await coches('p-apparence'), ['Portraits des personnalités', 'Blasons', 'Titres', 'Maisons de famille']);
  egal(await coches('p-apparence', 'plus'), ['Particule des noms (de, d’)', 'Années', 'Nom de mariage des femmes', 'Grands noms de famille, de loin', 'Générations sur le bord']);
  await aller('/ancetres'); egal(await titres('p-qui'), ['Dans quel sens', 'Générations d’ancêtres'], 'pas de cousins sur l’éventail');
  egal(await titres('p-apparence'), ['Couleurs'], 'ni fiches ni largeur sur la vue d’ensemble');
  await aller('/ancetres?explorer=1'); egal(await titres('p-apparence'), ['Couleurs', 'Largeur des cases']);
  await aller('/carte'); egal(await titres('p-qui'), ['Dans quel sens', 'Générations d’ancêtres', 'Cousins']);
  egal(await titres('p-apparence'), ['Couleurs', 'Points']);
  egal((await coches('p-apparence')).slice(0, 2), ['Noms des familles', 'Régions de France'], 'juste sous « Points »');
  ok((await js(`(() => { Affichage.ouvrir('p-qui'); return document.querySelector('#p-qui').textContent; })()`)).includes('Lieux connus seulement'), 'les lieux connus, sur la carte');
  await aller('/noms'); egal(await coches('p-apparence'), ['Portraits des personnalités', 'Titres', 'Particule des noms (de, d’)']);
  ok(!(await js(`(() => { Affichage.ouvrir('p-qui'); return document.querySelector('#p-qui').textContent; })()`)).includes('époques'), 'pas d’année sur Noms');
  await aller('/lien'); egal(await js(`document.querySelector('#commun').hidden`), true);
  // « Dans quel sens » : seulement pour qui a des enfants.
  await aller('/?depuis=frere'); egal(await titres('p-qui'), ['Générations d’ancêtres', 'Cousins']);
  // Aucun réglage n'est à deux endroits.
  for (const [nom, url] of PAGES) {
    await aller(url);
    const qui = await reglagesDe('p-qui', 'rep'), apparence = await reglagesDe('p-apparence', 'plus');
    egal([...qui.keys()].filter((c) => apparence.has(c)), [], `${nom} : « Qui » et « Apparence » n’ont rien en commun`);
  }
}

// Chaque choix de chaque panneau, sur chaque page : s'il change quelque chose, une étiquette le dit sous la bannière, et son × revient à l'origine.
async function balayage() {
  let essayes = 0;
  for (const [nom, url] of PAGES) {
    await aller(url);
    const avant = await js(REGLE); egal(await etiquettes(), [], `${nom} : rien au départ`);
    for (const [panneau, sous] of [['p-qui', 'rep'], ['p-apparence', 'plus']]) {
      for (const [cle, ou] of await reglagesDe(panneau, sous)) {
        if (cle.startsWith('mode:')) continue;
        await aller(url); await ouvrir(panneau, ou);
        const sel = selecteur(panneau, cle), etatDe = await js(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); return !b || b.disabled || b.getAttribute('aria-disabled') === 'true' ? 'absent' : b.getAttribute('aria-pressed'); })()`);
        if (etatDe === 'absent' || etatDe === 'true') continue;
        await clic(sel); essayes++;
        ok(await js(`!document.querySelector('#${panneau}').hidden`), `${nom} ${cle} : le panneau reste ouvert`);
        await fermer(); await calme();
        if ((await js(REGLE)) === avant) continue;
        const l = await etiquettes(); ok(l.length >= 1, `${nom} ${cle} : actif, donc écrit`);
        egal((await sousLeTitre()).sort(), [...l].sort(), `${nom} ${cle} : chaque étiquette a son × sous la bannière`);
        await toutOter(); egal(await etiquettes(), [], `${nom} ${cle} : × ôte l’étiquette`);
        egal(await js(REGLE), avant, `${nom} ${cle} : et revient à l’origine`);
      }
    }
    // « Certaines personnes », à garder seules.
    await aller(url); await ouvrir('p-qui', 'rep'); await clic('#p-qui [data-a="mode"][data-v="seuls"]'); await clic('#p-qui [data-a="filtre"][data-v="femme"]'); await fermer(); await calme();
    egal(await etiquettes(), ['voir:rep.femme~'], `${nom} : ne garder qu’elles`);
    await toutOter(); egal(await js(REGLE), avant);
  }
  ok(essayes > 60, `tous les réglages ont été essayés : ${essayes}`);
}

async function toutRemettre() {
  await aller('/'); const avant = await js(REGLE);
  await ouvrir('p-qui'); await clic('#p-qui [data-a="gens"][data-v="3"]');
  egal(await js(`document.querySelectorAll('[data-tout-remettre]').length`), 0, 'pas de « Tout remettre » pour une seule étiquette');
  await clic('#p-qui [data-a="cousins"][data-v="1"]'); await ouvrir('p-apparence'); await clic('#p-apparence [data-a="sw"][data-v="blasons"]'); await clic('#p-apparence [data-a="noms"][data-v="nom"]'); await fermer();
  egal(await etiquettes(), ['gens', 'cousins', 'blasons', 'noms']);
  egal(await js(`document.querySelector('#b-qui').textContent.trim()`), 'Qui : 2 filtres');
  egal(await js(`document.querySelector('#b-apparence em').textContent`), '2');
  const change = await js(REGLE); await attendre(900); await clic('[data-tout-remettre]');
  egal([await js(REGLE), await etiquettes()], [avant, []], 'tout revient à l’origine');
  await attendre(900); await clic('#pas [data-pas="-1"]'); await attendre(300); await calme();
  egal(await js(REGLE), change, '« Précédent » rend tout d’un coup');
  // Deux choix coup sur coup pendant que l'arbre bouge : « Annuler » passe bien par le premier.
  await aller('/'); await js(`changerVue(['g.3'], [])`); await attendre(1200); await js(`changerVue(['g.4'], [])`); await attendre(150);
  await js(`monde.but = { fin: performance.now() + 400 }; changerVue(['g.5'], [])`); await attendre(1500); await js('revenir(-1)'); await calme();
  egal(await js('VUE.voir'), ['g.4'], 'la vue d’avant est notée même en plein mouvement');
}

async function clavier() {
  await aller('/');
  for (const [bouton, panneau] of [['#b-qui', 'p-qui'], ['#b-apparence', 'p-apparence']]) {
    await js(`document.querySelector('${bouton}').focus()`); await clic(bouton);
    egal(await js(`[document.querySelector('#${panneau}').hidden, document.querySelector('${bouton}').getAttribute('aria-expanded')]`), [false, 'true']);
    await touche('Escape', 27);
    egal(await js(`[document.querySelector('#${panneau}').hidden, document.activeElement.id]`), [true, bouton.slice(1)], 'Échap ferme et rend le clavier au bouton');
    await clic(bouton); for (const type of ['mousePressed', 'mouseReleased']) await dire('Input.dispatchMouseEvent', { type, x: 120, y: 600, button: 'left', clickCount: 1 }); await calme();
    egal(await js(`document.querySelector('#${panneau}').hidden`), true, 'un clic à côté ferme');
  }
  await clic('#b-qui'); await js(`document.querySelector('#p-qui [data-a="gens"][data-v="3"]').focus()`); await clic('#p-qui [data-a="gens"][data-v="3"]');
  egal(await js(`[document.activeElement.dataset.a, document.activeElement.dataset.v, document.activeElement.getAttribute('aria-pressed')]`), ['gens', '3', 'true'], 'le clavier reste sur le choix');
  const sansNom = await js(`[...document.querySelectorAll('#p-qui button, #p-qui input, .vues-rang button')].filter((b) => !(b.getAttribute('aria-label') || b.closest('label')?.textContent.trim() || b.textContent.trim())).length`);
  egal(sansNom, 0, 'chaque bouton a un nom');
}

async function anciennesAdresses() {
  const montres = () => js('[...gensMontres()].sort()');
  const ancetresDeZelie = await (async () => { await aller('/'); return js(`[...ancetres('zelie').keys()].sort()`); })();
  const cas = async (url, attendu, voulu, prefs) => { await aller(url, prefs); egal(await etiquettes(), attendu, url); if (voulu) egal(await montres(), voulu, `${url} : les mêmes personnes`); };
  await cas('/?voir=a.zelie', ['sens'], ancetresDeZelie);
  await cas('/?voir=d.zelie', ['sens'], null); ok((await montres()).includes('fille') && !(await montres()).includes('h4'), 'ses descendants');
  await cas('/?voir=ad.zelie', ['sens'], null); { const l = await montres(); ok(l.includes('fille') && l.includes('h4') && !l.includes('germain'), 'ses ancêtres et ses descendants'); }
  await cas('/?voir=c.1', ['cousins'], null); ok((await montres()).includes('germain') && !(await montres()).includes('issu'), 'jusqu’aux cousins germains');
  await cas('/?voir=g.3', ['gens'], null); ok(!(await montres()).includes('h4'), 'trois générations');
  await cas('/?armes=1', ['rep'], null); egal(await js('[...choixFiltres]'), ['armes']);
  await cas('/?rep=direct', ['rep'], null); egal(await js('[...monde.repere].sort()'), ancetresDeZelie.filter((x) => x !== 'zelie'), 'un ancien choix éclaire les mêmes');
  await cas('/?rep=femme&rang=epoque', ['rep'], null); egal(await js('triVip'), 'epoque');
  await cas('/?jusque=1800', ['jusque'], null); egal(await js('document.querySelector(\'[data-raz="jusque"]\').closest("li").textContent.trim()'), 'Depuis 1800');
  await clic('#vues [data-raz="jusque"]'); egal([await etiquettes(), await js('monde.opt.jusque ?? null')], [[], null]);
  await cas('/?jusque=0', ['lignees'], null);
  await cas('/?c=3', ['coupe'], null);
  await cas('/?annees=0&noms=nom&exact=1', ['dates', 'noms'], null);
  await cas('/?exact=1', [], null, { 'genealogie-affichage': '{"blasons":true}' });
  await cas('/', ['blasons'], null, { 'genealogie-affichage': '{"blasons":true}' });
  await cas('/', [], null, { 'genealogie-affichage': '{"legende":false}' }); egal(await js('legendeOuverte'), false, 'une légende cachée arrive pliée');
  await cas('/?legende=0', [], null); egal(await js('legendeOuverte'), false);
  await cas('/ancetres?doublons=1', ['couleurs'], null); ok(await js('doublonsActifs()'));
  await cas('/ancetres?gens=4', ['gens'], null); egal(await js('Ancetres.V.gens'), 4);
  await cas('/?voir=c.2', ['cousins'], null); await clic('#b-stats');
  egal(await etiquettes(), [], 'les cousins ne changent rien à la vue d’ensemble : pas d’étiquette, et rien à la place'); egal(await js('VUE.voir'), ['c.2'], 'le réglage est gardé');
}

async function couleurs() {
  const legende = () => js(`(() => { const t = document.querySelector('#legende-an .lg-titre'); return [t.querySelector('.lg-long').textContent, Boolean(t.querySelector('[data-changer]')), Boolean(t.querySelector('[data-branches]'))]; })()`);
  await aller('/ancetres?explorer=1'); egal(await legende(), ['par branche, grands-parents', true, false]);
  for (const [mode, mot, etiquette] of [['doublons', 'doublons', 'Couleurs : doublons'], ['epoques', 'par époque', 'Couleurs : par époque']]) {
    await ouvrir('p-apparence'); await clic(`#p-apparence [data-a="couleurs"][data-v="${mode}"]`); await fermer();
    egal(await legende(), [mot, true, true], mode);
    egal(await js(`Affichage.etiquettes().map((x) => x.t)`), [etiquette], 'un seul mode à la fois, sous un seul nom');
    await clic('#legende-an [data-branches]'); egal([await etiquettes(), await js('doublonsActifs()'), await js('Ancetres.V.couleurs')], [[], false, 'branches'], 'revenir aux branches');
  }
  await clic('#legende-an [data-changer]'); egal(await js(`document.querySelector('#p-apparence').hidden`), false, '« Changer » ouvre « Apparence »');
  await clic('#p-apparence [data-niveau="1"]'); await fermer(); egal(await etiquettes(), ['coupe']);
  await js(`teindre('p', '#123456'); repeindre()`); egal(await etiquettes(), ['coupe', 'perso'], 'les couleurs choisies à la main sont dites');
  await clic('#vues [data-raz="perso"]'); egal(await js('Object.keys(COULEURS_PERSO)'), []);
  await clic('#vues [data-raz="coupe"]'); egal(await etiquettes(), []);
}

try {
  await aller('/');
  for (const etape of [panneaux, toutRemettre, clavier, anciennesAdresses, couleurs, balayage]) { await etape(); egal(await js('__erreurs'), [], `${etape.name} : aucune erreur`); }
  console.log(`OK — ${compte()} vérifications réussies sur « Qui », « Apparence » et leurs étiquettes`);
} catch (e) { console.error(e); process.exitCode = 1; } finally { fin(); }
