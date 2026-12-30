// Les limites de parenté, sur un arbre inventé avec deux implexes et plusieurs unions.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const lire = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const passage = (f, debut, fin) => lire(f).split(debut)[1].split(fin)[0];
const vue = lire('vues.js').split('/* ---------- Sous la bannière')[0];
const app = lire('app.js');
const contexte = vm.createContext({ console, URLSearchParams });
const js = (s) => vm.runInContext(s, contexte);
js([
  'var self = globalThis, window = globalThis;',
  ...['vendor/d3.min.js', 'famille.js', 'parente.js', 'monde.js', 'ancetres-calculs.js'].map(lire),
  `var etat = { moi: 'moi', vue: 'arbre', plus: new Set() }, CENTRE = 'moi', MOI = 'moi', pret = true, centre = () => etat.moi;
   var monde = { opt: {} }, surAncetres = () => ['stats', 'ancetres'].includes(etat.vue);
   var parNom = new Map([['Colline', true]]), filtreDe = new Map([['celebre', true]]);
   var gensDuNom = (nom) => [...P.values()].filter((p) => p.nom === nom);
   var calculerReperes = (cles) => cles.has('celebre') ? new Set(['second','troisieme']) : null;
   var VIES = { recits: [] }, html = (s) => s, nombre = String;
   var pluriel = (n, mot) => n + ' ' + mot, estMoi = () => true;
   var noter = () => {}, noterTout = () => {}, plat = (s) => s || '';
   var prenomDe = (x) => x, choixFiltres = new Set(), texteFiltre = '';
   var appliquerFiltres = () => {}, document = { createElement: () => ({ set innerHTML(v) { this.textContent = v.replace(/<[^>]*>/g, ''); } }) };`,
  vue,
  'let JUSQUE = ' + passage('app.js', 'let JUSQUE = ', 'let numeroPlan'),
  app.match(/^const hors = .*$/m)[0],
  'annoncer = redessiner = () => {}; JUSQUE = 1800;',
].join('\n;\n'));

const personnes = new Map();
const naissances = { sommet: 1640, souche: 1670, bisaieul: 1720, grand: 1825, parent: 1880, moi: 1920, enfant: 1960 };
const unions = [
  ['souche', null, 'bisaieul', 'branche3', 'brancheDouble', 'epouseLointaine'],
  ['bisaieul', null, 'branche2'],
  ['bisaieul', 'bisAncien', 'grand'],
  ['grand', null, 'parent', 'oncle'],
  ['parent', 'autreParent', 'moi', 'soeur'],
  ['racineAncienne', null, 'autreParent', 'grandAncien'],
  ['grandAncien', null, 'bisAncien'],
  ['sommet', null, 'souche'],
  ['oncle', null, 'germain'],
  ['branche2', null, 'branche2Suite'],
  ['branche2Suite', null, 'second'],
  ['branche3', null, 'branche3Suite'],
  ['branche3Suite', null, 'branche3Suite2'],
  ['branche3Suite2', null, 'troisieme'],
  ['brancheDouble', 'soeur', 'double'],
  ['moi', 'conjoint', 'enfant'],
  ['second', 'epouseLointaine', 'petitCousin'],
  ['horsFamille', 'autreConjoint'],
].map(([pere, mere, ...enfants], i) => {
  for (const id of [pere, mere, ...enfants].filter(Boolean)) personnes.set(id, {
    id, prenom: id, nom: ['second','troisieme'].includes(id) ? 'Colline' : 'Exemple', naissance: { date: String(naissances[id] || 1910), lieu: id === 'second' ? 'Mont' : '' },
  });
  return { id: 'union' + i, pere, mere, enfants };
});
contexte.brut = { personnes: [...personnes.values()], unions };
js('({ P, F } = construireDonneesFamille(brut));');
const verifier = (s, attendu, message) => assert.deepEqual(JSON.parse(JSON.stringify(js(s))), attendu, message);
const poser = (...ts) => js(`poserVue(${JSON.stringify(ts)}, []);`);
const contient = (...ids) => verifier(`${JSON.stringify(ids)}.map(x => gensMontres().has(x))`, ids.map(() => true));
const exclut = (...ids) => verifier(`${JSON.stringify(ids)}.map(x => gensMontres().has(x))`, ids.map(() => false));

poser('c.2');
verifier('[bisaieul, souche]'.replace('[bisaieul, souche]', "['bisaieul','souche'].map(x => gensMontres().has(x))"), [true, true], 'c.2 et Toutes gardent les ancêtres au-dessus de la souche commune');
contient('second', 'petitCousin', 'germain', 'soeur', 'enfant', 'conjoint', 'double', 'epouseLointaine');
exclut('troisieme', 'branche3', 'horsFamille', 'autreConjoint');
verifier("limiteDe(genreVue()[0])", 0, 'le palier automatique ne coupe plus les ancêtres');
verifier("genreVue().join()", 'choix,', 'la vue garde les cousins');

poser('g.2', 'c.2');
contient('second', 'enfant', 'epouseLointaine', 'racineAncienne');
exclut('souche', 'bisaieul', 'troisieme', 'grandAncien');
verifier("ensembleArbre(...genreVue()).tous.has('bisaieul')", false, 'un parent exclu ne revient pas comme liaison');
verifier("disposerUne('moi', ensembleArbre(...genreVue()).tous, {tours: 0}).pos.has('second')", true, 'un cousin reste dessiné même si le lien passe par un ancêtre plus haut');
verifier('porteeVue()', '', 'les limites seules laissent Tout le monde actif');
verifier("[...ancetres('moi')].filter(([x, g]) => g > 0 && g <= 2 && gensMontres().has(x)).map(([x]) => x).sort()", JSON.parse(JSON.stringify(js("placesParGeneration('moi', x => new Eventail('moi').parents(x).filter(Boolean), 2).flatMap(m => [...m.keys()]).filter((x,i,l) => l.indexOf(x)===i).sort()"))), 'mêmes ancêtres sur l’arbre et dans l’éventail');

poser('g.2');
contient('grand', 'germain', 'enfant', 'autreParent');
exclut('second', 'bisaieul', 'souche', 'horsFamille');
js('ancetresJusqua(Infinity)');
verifier("[limiteGens() === Infinity, limiteDe(genreVue()[0]), porteeVue()]", [true,0,''], 'Toutes explicite écarte le palier automatique');
contient('souche', 'troisieme');
exclut('horsFamille');
poser('c.1');
contient('double', 'soeur', 'oncle', 'germain');
exclut('second', 'petitCousin', 'epouseLointaine');
verifier("profondeurAncetres()", 5, 'la profondeur indique le chemin connu le plus long');
verifier("rangsAscendance('moi').get('racineAncienne')", [2,5], 'un ancêtre garde ses deux places');

poser('a.moi', 'g.2');
exclut('germain', 'enfant', 'conjoint');
js('cousinsJusqua(2)');
verifier("[porteeVue(), limiteGens(), rangCousins()]", ['',2,2], 'choisir les cousins quitte Mes ancêtres et conserve g');
contient('second');
js("choisirPortee('a')");
verifier("[porteeVue(), limiteGens(), rangCousins()]", ['a',2,0]);
exclut('second', 'enfant');
poser('ad.moi', 'g.2', 'c.2');
contient('second', 'enfant');
exclut('troisieme', 'souche');
js("choisirPortee('d')");
verifier("[porteeVue(), limiteGens(), rangCousins()]", ['d',0,0]); // ce que « Qui » propose alors est vérifié dans verifier-filtres.mjs
contient('enfant');
exclut('parent', 'second');

poser('a.moi', 'g.2', 'c.2'); // ancien lien avec les trois jetons
verifier("[porteeVue(), limiteGens(), rangCousins()]", ['',2,2]);
poser('c.2');
js("etat.vue = 'stats'; monde.repere = null");
verifier("[rangCousins(), hors('souche'), hors('moi'), gensAutour().has('troisieme')]", [2,'','',true]);
js("etat.vue = 'carte'");
verifier("gensFiltres().has('troisieme')", false, 'le rang revient sur les autres pages');
verifier("titreVue()", 'La famille');
js("monde.opt.jusque = 1800");
verifier("[limiteDe(genreVue()[0]), gensFiltres().has('sommet'), gensFiltres().has('enfant')]", [1800,false,true], 'l’année choisie s’applique malgré c');
delete contexte.monde.opt.jusque;
poser('c.2', 'g.2', 'lieu.Mont');
verifier("[...gensMontres()]", ['second'], 'le lieu se croise avec les limites de parenté');
poser('c.2', 'g.2', 'nom.Colline');
verifier("[...gensMontres()]", ['second'], 'le nom se croise avec les limites de parenté');
poser('c.2', 'g.2', 'rep.celebre');
verifier("[...gensMontres()]", ['second'], 'les personnalités se croisent avec les limites de parenté');
console.log('OK — générations et cousins indépendants, choix commun, éventail, année et combinaisons.');
