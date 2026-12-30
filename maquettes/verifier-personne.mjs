// Vérifie, dans la vraie page et sur une famille inventée, que rien n'est vu depuis quelqu'un tant qu'on n'a choisi personne :
//   node maquettes/verifier-personne.mjs
// Il faut Chrome. Aucune donnée réelle n'est lue : la famille est écrite ci-dessous.
import { chrome, ouvrirSite } from './essai-site.mjs';

if (!chrome) { console.log('« Personne » n’est pas vérifié : il faut Chrome'); process.exit(0); }

/* ---------- La famille inventée ---------- */

const personnes = [], unions = [], VILLES = ['Valmorin', 'Saint-Ourle', 'Brècheville'];
function gens(id, prenom, nom, sexe, ne, extra = {}) {
  personnes.push({ id, prenom, nom, sexe, naissance: { date: String(ne), lieu: VILLES[ne % 3] }, ...(ne < 1940 ? { deces: { date: String(ne + 70) } } : {}), ...extra });
  return id;
}
const union = (pere, mere, ...enfants) => unions.push({ pere, mere, enfants });
// « zelie » est la personne que les données désignent au départ : personne ne doit pourtant voir la famille depuis elle. Huit générations au-dessus d'elle, dont trois nées avant 1800 ; deux enfants ; des cousins germains et issus de germains.
gens('zelie', 'Zélie', 'Morvandel', 'F', 1960); gens('frere', 'Anselme', 'Morvandel', 'M', 1963);
gens('mari', 'Ulric', 'Savelin', 'M', 1958); gens('fils', 'Octave', 'Savelin', 'M', 1988); gens('fille', 'Ondine', 'Savelin', 'F', 1991);
union('mari', 'zelie', 'fils', 'fille');
let [p, m, fam] = ['pere', 'mere', 'Morvandel'];
gens('pere', 'Côme', 'Morvandel', 'M', 1932); gens('mere', 'Flore', 'de Verlune', 'F', 1934); union('pere', 'mere', 'zelie', 'frere');
// Un anniversaire après-demain, pour que le calendrier ait quelque chose à dire.
const bientot = new Date(Date.now() + 2 * 864e5).toISOString().slice(5, 10);
Object.assign(personnes.find((x) => x.id === 'frere'), { vivant: true, naissance: { date: `1963-${bientot}` } });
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

const { egal, ok, js, dire, jusqua, calme, aller, clic, ouvrir, fermer, fin, compte } = await ouvrirSite(DONNEES, null);

// Tout ce que la page donne à lire : le texte visible, et les bulles et étiquettes. La question de la première visite et l'invitation à se dire sont mises à part :
// elles s'adressent à qui regarde sans rien supposer. La fiche et les listes, elles, peuvent nommer Zélie : elle est dans l'arbre comme les autres.
const LU = `(() => { const hors = '#qui, .qui-suis-je, svg'; const t = [document.title, document.body.innerText];
  for (const e of document.querySelectorAll('[title], [aria-label], [placeholder]')) if (!e.closest(hors) && e.getClientRects().length) t.push(e.title, e.getAttribute('aria-label') || '', e.placeholder || '');
  let s = t.join('\\n'); for (const e of document.querySelectorAll('.qui-suis-je')) if (e.innerText) s = s.replace(e.innerText, ''); return s; })()`;
const POINT_DE_VUE = /vous êtes|\bvotre\b|\bvos\b|ancêtres? de\s+\p{Lu}|ma famille|mes ancêtres|côté père|côté mère|\bnull\b|undefined|NaN/iu;
async function neutre(ou, { sansPrenom = true } = {}) {
  const t = await js(LU), m = POINT_DE_VUE.exec(t);
  ok(!m, `${ou} : « ${m && t.slice(Math.max(0, m.index - 60), m.index + 60)} »`);
  if (sansPrenom) ok(!t.includes('Zélie'), `${ou} : la personne de départ des données n’est pas nommée`);
  egal(await js('[etat.moi, MOI, relire("genealogie-moi") || ""]'), [null, null, ''], `${ou} : personne`);
  egal(await js('__erreurs'), [], `${ou} : sans erreur`);
}
const sans = () => js(`document.querySelector('#qui').open && document.querySelector('#qui [data-sans]').click()`).then(calme);

// Première visite : la question se pose, et derrière elle la famille n'est vue depuis personne.
await aller('/');
egal(await js(`document.querySelector('#qui').open`), true);
egal(await js('[etat.moi, depart(), ANCRE != null]'), [null, null, true]);
await neutre('derrière la première question');
await sans(); await neutre('arbre');
egal(await js(`document.querySelector('#depuis-nom').textContent`), 'Choisir une vue');
ok(await js(`document.querySelector('#b-depuis').classList.contains('vide') && Boolean(document.querySelector('#contenu .choisir-vue'))`), 'l’invitation se voit');
egal(await js(`document.querySelector('#z-moi').hidden && document.querySelector('#k-moi').hidden`), true, 'pas de point de départ à retrouver');

const PAGES = ['/', '/ancetres', '/ancetres?explorer=1', '/carte', '/noms', '/vies', '/lien', '/preuves'];
for (const url of PAGES) {
  // Familles donne à chaque carré le nom de sa personne.
  await aller(url); await sans(); await neutre(url, { sansPrenom: url !== '/noms' });
  for (const volet of ['p-qui', 'p-apparence']) {
    if (!(await js(`Boolean(document.querySelector('#b-${volet.slice(2)}').offsetWidth)`))) continue;
    await ouvrir(volet); await neutre(`${url} ${volet}`, { sansPrenom: url !== '/noms' });
    ok(!/Cousins|Dans quel sens/.test(await js(`document.querySelector('#${volet}').innerText`)), `${url} : pas de réglage qui suppose quelqu’un`);
    await fermer();
  }
}

// Les ancêtres : une phrase et un champ.
await aller('/ancetres'); await sans();
ok((await js(`document.querySelector('#stats').innerText`)).includes('Choisissez une personne pour voir ses ancêtres.'));

// La fiche de la personne de départ, celle d'un aïeul, une famille : aucun lien avec quiconque.
await aller('/'); await sans();
for (const id of ['zelie', 'h4', 'issu']) {
  await js(`choisir('${id}')`); await calme(); await neutre(`fiche ${id}`, { sansPrenom: false });
  egal(await js(`document.querySelectorAll('#contenu .role, #contenu [data-lier]').length`), 0, `fiche ${id} : ni lien ni « Lien avec »`);
}
await js(`document.querySelector('#contenu [data-nom]').click()`); await calme(); await neutre('une famille', { sansPrenom: false });
await aller('/'); await sans();
await js(`const q = document.querySelector('#q'); q.focus(); q.value = 'Morv'; q.dispatchEvent(new Event('input', { bubbles: true }))`); await calme(); await neutre('la recherche', { sansPrenom: false });
await aller('/'); await sans();
await clic('[data-calendrier]'); await neutre('le calendrier', { sansPrenom: false });
await aller('/'); await sans(); await clic('#b-depuis'); await neutre('le panneau « Vu depuis »', { sansPrenom: false });
egal(await js(`Boolean(document.querySelector('#depuis [data-personne]'))`), false);

// Sur un téléphone.
await dire('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2, mobile: true });
for (const url of PAGES) { await aller(url); await sans(); await neutre(`téléphone ${url}`, { sansPrenom: url !== '/noms' }); }
await dire('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// Choisir quelqu'un, puis revenir à « personne ».
await aller('/');
await js(`jeSuis('zelie')`); await js(`document.querySelector('#qui').close()`); await calme();
egal(await js('[etat.moi, MOI]'), ['zelie', 'zelie']);
await js(`choisir('h4')`); await calme();
egal(await js(`Boolean(document.querySelector('#contenu .role') && document.querySelector('#contenu [data-lier]'))`), true, 'avec quelqu’un, le lien est dit');
await clic('#b-depuis'); await clic('#depuis [data-personne]');
await jusqua('revenu à personne', 'etat.moi === null');
egal(await js(`document.querySelector('#depuis-nom').textContent`), 'Choisir une vue');
await js('toutRefermer()'); await calme(); await neutre('revenu à personne');

// Une adresse partagée part de la personne qu'elle dit ; sans elle, de personne.
await aller('/?depuis=frere');
egal(await js('[etat.moi, MOI]'), ['frere', null]);
await aller('/'); egal(await js('etat.moi'), null);

egal(await js('__erreurs'), []);
console.log(`personne : ${compte()} vérifications, tout est juste`);
fin();
