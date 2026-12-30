// Vies : ce que les gens ont vécu. Des récits qui en relient plusieurs, leurs guerres, leurs métiers, leurs honneurs, et les personnalités.
// Chaque récit dit d'un coup d'œil qui, quand, où, et ce que cette personne est pour celui qui regarde. Ouvert, il se lit seul sur la page.
// Tout vient de donnees/vies.json. Sans ce fichier, l'onglet reste caché et l'application marche comme avant.

let VIES = { recits: [], guerres: [], conflits: [], groupes: [], metiers: [], honneurs: [], points: {}, maisons: [], titres: null, terres: 0 }, partVies = 'recits', texteVies = '', aSoi = false, triVies = 'epoque', hauteurListe = 0;
const ouvertsVies = new Set(); // un récit, des métiers « m-… », des guerres « g-… »
async function chargerVies() {
  try { const r = await fetch('/donnees/vies.json', { cache: 'no-store' }); if (r.ok) chargerVies.lu = await r.json(); } catch {}
}
function poserVies({ recits = [], guerres = [], conflits = [], groupes = [], metiers = [], honneurs = [], points = {}, maisons = [], titres = null, terres = 0 } = chargerVies.lu || {}) {
  const connu = (x) => P.has(x.id); liensVies.clear();
  let met = metiers.filter(connu);
  let grps = groupes;
  if (!met.length) {
    met = [...P.values()].filter((p) => p.metier).map((p) => ({ id: p.id, groupe: 'renseignes', quoi: p.metier }));
    if (met.length && !grps.some((g) => g.cle === 'renseignes')) {
      grps = [...grps, { cle: 'renseignes', nom: 'Métiers renseignés', phrase: 'Professions extraites des fiches de l’arbre.' }];
    }
  }
  VIES = { recits: recits.map((r) => ({ ...r, personnes: (r.personnes || []).filter(connu) })).filter((r) => r.titre && r.texte && r.personnes.length), guerres: guerres.filter(connu), conflits, groupes: grps, metiers: met, honneurs: honneurs.filter(connu), points, maisons, titres, terres };
  $('#b-vies').hidden = !P.size && !VIES.recits.length && !VIES.metiers.length;
}
const honneursDe = (id) => VIES.honneurs.filter((x) => x.id === id), recitsDe = (id) => VIES.recits.filter((r) => r.personnes.some((x) => x.id === id)), guerresDe = (id) => VIES.guerres.filter((x) => x.id === id).sort((a, b) => a.annee - b.annee);
const anDe = (s) => +(String(s ?? '').match(/\d{3,4}/)?.[0] ?? 0);
const FAMILLES_HONNEUR = ['Maréchal de France', 'Mort pour la France', 'Légion d’honneur', 'Croix de guerre', 'Académie', 'Prix', 'Médaille', 'Saint-Louis', 'Malte', 'Autre'];
const TITRES_HONNEUR = { 'Maréchal de France': 'Maréchaux de France', Académie: 'Académies', Prix: 'Prix et grands prix', Médaille: 'Médailles', 'Saint-Louis': 'Ordre de Saint-Louis', Malte: 'Ordre de Malte', Autre: 'Autres ordres' };
const MORTS = new Set(['tué', 'mort', 'mort des suites', 'disparu', 'exécuté']), mortA = (x) => MORTS.has(x.sort);
const SORTS = { tué: ['Tué', 'Tuée'], mort: ['Mort', 'Morte'], 'mort des suites': ['Mort des suites', 'Morte des suites'], disparu: ['Disparu', 'Disparue'], exécuté: ['Exécuté', 'Exécutée'], prisonnier: ['Prisonnier', 'Prisonnière'], blessé: ['Blessé', 'Blessée'], 'a combattu': ['A combattu', 'A combattu'], 'a commandé': ['A commandé', 'A commandé'] };
const CHIFFRES_ROMAINS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];

/* ---------- Quand, qui, quel lien ---------- */

function bornes(epoque) { // « 1700 à 1800 », « XIXe-XXe siècle » : la première et la dernière année
  const t = String(epoque ?? ''), n = (t.match(/\d{3,4}/g) || []).map(Number); if (n.length) return [Math.min(...n), Math.max(...n)];
  const s = [...t.matchAll(/([XVI]+)e/g)].map((m) => CHIFFRES_ROMAINS.indexOf(m[1])).filter((x) => x > 0); return s.length ? [s[0] * 100 - 99, s.at(-1) * 100] : null;
}
const quandDe = (r) => { const n = String(r.epoque || '').match(/\d{3,4}/g); return n ? (n.length > 1 ? `${n[0]}–${n.at(-1)}` : n[0]) : r.epoque || ''; };
const siecleDe = (an) => (an ? `${CHIFFRES_ROMAINS[Math.floor((an - 1) / 100) + 1]}<sup>e</sup> siècle` : 'Sans date');
const liensVies = new Map(); let liensViesDe = null; // chercher un lien coûte : chacun une seule fois par point de vue
function lienVu(id) { if (liensViesDe !== etat.moi) { liensVies.clear(); liensViesDe = etat.moi; } if (!liensVies.has(id)) liensVies.set(id, id === etat.moi ? null : lien(etat.moi, id)); return liensVies.get(id); }
// Le lien seul, sans répéter « de … » à chaque ligne : le haut de la page dit déjà de qui il s'agit.
const lienCourt = (id) => (id === etat.moi ? dit('vous', prenomDe(id)) : lienVu(id)?.nom || '');
const lienDit = (id) => { const t = lienCourt(id); return !t ? '' : id === etat.moi || !estMoi() ? maj(t) : t === 'parent par alliance' ? 'Parent par alliance' : / de (son|sa) /.test(t) ? maj(t.replace(/ de (son|sa) /, ' de votre ')) : `Votre ${t}`; };
const loinDeSoi = (id) => { const l = lienVu(id); return id === etat.moi ? 0 : !l ? 999 : l.chemin.length + (l.type === 'alliance' ? 200 : 0); };
// Celui dont parle le récit : le premier nommé, sauf s'il n'est parent que par alliance quand un autre l'est par le sang.
function herosDe(r) {
  const [un] = r.personnes, sang = (id) => id === etat.moi || lienVu(id)?.type === 'sang'; if (sang(un.id)) return un.id;
  return d3.least(r.personnes.filter((x) => sang(x.id)), (x) => loinDeSoi(x.id))?.id || un.id;
}
const plusProche = (r) => d3.min(r.personnes, (x) => loinDeSoi(x.id));
// Le fil : une bille par génération, de celui qui regarde jusqu'à la personne.
function filDe(id) {
  const c = lienVu(id)?.chemin; if (!c || c.length < 2) return ''; const n = c.length, pas = Math.min(11, 110 / (n - 1)), l = (n - 1) * pas + 10;
  return `<svg class="fil-vie" width="${l.toFixed(1)}" height="10" viewBox="0 0 ${l.toFixed(1)} 10" aria-hidden="true" style="--c:${couleurDe(id)}"><path d="M5 5H${(l - 5).toFixed(1)}"/>${c.map((x, i) => `<circle cx="${(5 + i * pas).toFixed(1)}" cy="5" r="${i && i < n - 1 ? 1.6 : 3.6}"${i ? '' : ' class="moi"'}/>`).join('')}</svg>`;
}

/* ---------- Où : nos lieux font le fond de carte, ceux du récit ressortent ---------- */

function lieuxVus(lieux) { const d = LaCarte.G.donnees, r = []; for (const nom of lieux || []) { const x = VIES.points[nom], p = x ? { lat: x[0], lon: x[1] } : d?.points[d.lieux[nom]?.id]; if (p && !r.some((q) => q.lat === p.lat && q.lon === p.lon)) r.push({ nom, lat: p.lat, lon: p.lon }); } return r; }
function petiteCarte(points) {
  const d = LaCarte.G.donnees, L = 288; if (!points.length || !d) return '';
  const dedans = (p) => p.lon > -5.2 && p.lon < 8.4 && p.lat > 42.2 && p.lat < 51.2, france = points.every(dedans), H = france ? 270 : 190;
  const coins = france ? [[-4.9, 48.4], [8.2, 48.6], [2.4, 51.1], [2.6, 42.3]] : null, proj = d3.geoMercator();
  if (france) proj.fitExtent([[8, 8], [L - 8, H - 8]], { type: 'MultiPoint', coordinates: coins });
  else { const x = d3.extent([...points.map((p) => p.lon), -4, 7]), y = d3.extent([...points.map((p) => p.lat), 43, 50]); proj.fitExtent([[24, 24], [L - 24, H - 24]], { type: 'MultiPoint', coordinates: [[x[0], y[0]], [x[1], y[1]]] }); }
  const f = (p) => proj([p.lon, p.lat]).map((v) => +v.toFixed(1)), fond = Object.values(d.points).filter((p) => !france || dedans(p)).map(f).filter(([x, y]) => x > 0 && x < L && y > 0 && y < H), poses = [];
  const libre = (q) => !poses.some((o) => Math.abs(o.y - q.y) < 13 && q.a < o.b && q.b > o.a), noms = points.map((p) => { // le nom à droite, sinon à gauche, dessus ou dessous ; sans place, le point seul
    const [x, y] = f(p), l = p.nom.length * 6.4, nom = [{ x: x + 9, y: y + 4, a: x + 9, b: x + 9 + l, t: 'start' }, { x: x - 9, y: y + 4, a: x - 9 - l, b: x - 9, t: 'end' }, { x, y: y - 9, a: x - l / 2, b: x + l / 2, t: 'middle' }, { x, y: y + 17, a: x - l / 2, b: x + l / 2, t: 'middle' }].find((q) => q.a > 0 && q.b < L && libre(q)); if (nom) poses.push(nom);
    return `<circle class="la" cx="${x}" cy="${y}" r="4.5"><title>${html(p.nom)}</title></circle>${nom ? `<text x="${nom.x.toFixed(1)}" y="${nom.y.toFixed(1)}" text-anchor="${nom.t}">${html(p.nom)}</text>` : ''}`; }).join('');
  return `<svg class="petite-carte" viewBox="0 0 ${L} ${H}" role="img" aria-label="${html(points.map((p) => p.nom).join(', '))}"><path class="nos" d="${fond.map(([x, y]) => `M${x} ${y}h0`).join('')}"/>${noms}</svg>`;
}

/* ---------- La liste des récits ---------- */

const quiRecit = (h) => { const p = P.get(h), t = Titres.doux(h); return `<button type="button" class="recit-qui" data-id="${h}">${(!p.photo && ecu(p.nom)) || portrait(p, couleurDe(h))}<span><b>${html(nomComplet(h))}</b><i>${[t, html(lienDit(h))].filter(Boolean).join(', ')}</i>${filDe(h)}</span></button>`; };
function carteRecit(r) {
  const h = herosDe(r), autres = r.personnes.filter((x) => x.id !== h);
  return `<article class="recit" id="recit-${html(r.id)}" style="--c:${couleurDe(h)}"><button type="button" class="recit-tete" data-recit="${html(r.id)}"><span class="recit-quand">${html(quandDe(r))}</span><small>${(r.lieux || []).slice(0, 2).map((x) => html(x)).join(', ')}</small><b>${typo(r.titre)}</b><span class="recit-accroche">${typo(r.accroche)}</span></button>
    <div class="recit-gens">${quiRecit(h)}${autres.length ? `<span class="recit-autres" title="${html(autres.map((x) => nomComplet(x.id)).join(', '))}">${autres.slice(0, 3).map((x) => portrait(P.get(x.id), couleurDe(x.id))).join('')}${autres.length > 3 ? `<em>+${autres.length - 3}</em>` : ''}</span>` : ''}</div></article>`;
}
function listeRecits(recits) {
  const groupes = triVies === 'proche' && etat.moi
    ? d3.groups(recits.map((r) => ({ r, l: plusProche(r) })).sort((a, b) => a.l - b.l), ({ r, l }) => (r.personnes.some((x) => directs.has(x.id)) ? dit('Avec vos ancêtres', 'Avec ses ancêtres') : l < 200 ? dit('Avec vos cousins', 'Avec ses cousins') : 'Par alliance')).map(([t, l]) => [t, l.map((x) => x.r)])
    : d3.groups([...recits].sort((a, b) => (bornes(b.epoque)?.[1] ?? -9999) - (bornes(a.epoque)?.[1] ?? -9999) || (bornes(b.epoque)?.[0] ?? -9999) - (bornes(a.epoque)?.[0] ?? -9999)), (r) => siecleDe(bornes(r.epoque)?.[1]));
  return groupes.map(([t, l]) => `<section class="epoque-v"><h3>${t} <small>${pluriel(l.length, 'récit')}</small></h3><div class="recits">${l.map(carteRecit).join('')}</div></section>`).join('');
}

/* ---------- Un récit ouvert, seul sur la page ---------- */

function vieEnBarres(r) { // la vie de chacun, et le moment du récit au travers
  const an = (s) => +(String(s ?? '').match(/\d{4}|\d{3}/)?.[0] || 0) || null, b = bornes(r.epoque), l = r.personnes.map(({ id }) => { const p = P.get(id); return { id, a: an(p.ne), z: an(p.mort) }; }).filter((x) => x.a || x.z).slice(0, 9); if (!b || !l.length) return '';
  const A = Math.min(b[0], ...l.map((x) => x.a || x.z - 40)), Z = Math.max(b[1], ...l.map((x) => x.z || Math.min(x.a + 60, new Date().getFullYear()))), u = (x) => +(100 * (x - A) / Math.max(1, Z - A)).toFixed(2);
  return `<div class="vies-barres"><div class="vb-axe"><span>${A}</span><span>${Z}</span></div><div class="vb-corps"><i class="vb-quand" style="left:${u(b[0])}%;width:max(3px, ${u(b[1]) - u(b[0])}%)"></i>${l.map((x) => { const a = u(x.a || x.z - 40), z = u(x.z || Math.min(x.a + 60, new Date().getFullYear())); return `<button type="button" data-id="${x.id}" aria-label="${html(nomComplet(x.id))}, ${html(annees(P.get(x.id)))}"><b>${html(prenomDe(x.id))}</b><i class="${x.a ? '' : 'ouvre '}${x.z ? '' : 'ferme'}" style="left:${a}%;width:max(4px, ${z - a}%);--c:${couleurDe(x.id)}"></i></button>`; }).join('')}</div><p>Leurs vies, et le moment du récit.</p></div>`;
}
function filComplet(id) { // de proche en proche, de soi à la personne
  const l = lienVu(id); if (!l?.chemin) return ''; const c = l.chemin, rang = (x, i) => `<li${x === l.communs?.[0] && i && i < c.length - 1 ? ' class="commun"' : ''}><button type="button" data-id="${x}" style="--c:${couleurDe(x)}"><b>${html(i ? nomComplet(x) : dit('Vous', nomComplet(x)))}</b><small>${html(annees(P.get(x)) || '')}</small></button></li>`;
  const long = c.length > 10, bouts = long ? [c.slice(0, 3), c.slice(3, -3), c.slice(-3)] : [c];
  return `<ol class="fil-long">${bouts[0].map((x, i) => rang(x, i)).join('')}${long ? `<li class="saut"><button type="button" data-deplier>${pluriel(bouts[1].length, 'génération')} entre eux</button></li>${bouts[1].map((x, i) => rang(x, i + 3).replace('<li', '<li hidden')).join('')}${bouts[2].map((x, i) => rang(x, c.length - 3 + i)).join('')}` : ''}</ol>`;
}
function lectureRecit(r) {
  const h = herosDe(r), doute = r.confiance !== 'sure', ordre = [...VIES.recits].sort((a, b) => (bornes(a.epoque)?.[1] ?? 9999) - (bornes(b.epoque)?.[1] ?? 9999) || (bornes(a.epoque)?.[0] ?? 9999) - (bornes(b.epoque)?.[0] ?? 9999)), i = ordre.findIndex((x) => x.id === r.id), pts = lieuxVus(r.lieux), src = sourcesHtml(r.sources), barres = vieEnBarres(r);
  const voisin = (x, t, cl) => (x ? `<button type="button" class="${cl}" data-recit="${html(x.id)}"><small>${t}, ${html(quandDe(x))}</small><b>${typo(x.titre)}</b></button>` : '<span></span>');
  return `<div class="page page-vies page-lecture"><button type="button" class="retour-v" data-retour><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>Tous les récits</button>
    <article class="lecture recit" id="recit-${html(r.id)}" style="--c:${couleurDe(h)}"><div class="lec-tete"><p class="lec-quand">${html(quandDe(r))}${r.lieux?.length ? `<span>${r.lieux.map((x) => html(x)).join(', ')}</span>` : ''}</p><h2 class="recit-tete" data-recit="${html(r.id)}">${typo(r.titre)}</h2><p class="lec-accroche">${typo(r.accroche)}</p>${quiRecit(h)}</div>
      <div class="lec-corps"><div class="recit-texte">${String(r.texte).split(/\n\s*\n/).map((p) => `<p>${typo(p)}</p>`).join('')}${doute || r.doutes ? `<div class="h-doutes">${doute ? `<p>${r.confiance === 'possible' ? 'Ce récit reste à confirmer.' : 'Ce récit est probable, pas entièrement prouvé.'}</p>` : ''}${r.doutes ? `<p>${typo(r.doutes)}</p>` : ''}</div>` : ''}${src ? `<details><summary>Les sources</summary><ul class="h-sources">${src}</ul></details>` : ''}
        <div class="lec-bas">${pts.length ? `<div class="lec-bloc"><h3>Où</h3>${petiteCarte(pts)}</div>` : ''}${barres ? `<div class="lec-bloc"><h3>Quand</h3>${barres}</div>` : ''}</div></div>
      <div class="lec-cote"><div class="lec-bloc"><h3>Qui</h3><div class="recit-gens">${r.personnes.map((x) => ligne(x.id, typo(maj(x.role || '')))).join('')}</div></div>
        ${etat.moi ? `<div class="lec-bloc"><h3>${dit('Votre lien', `Son lien avec ${html(prenomDe(etat.moi))}`)}</h3><p>${html(nomComplet(h))}, ${html(lienCourt(h) || 'sans lien connu')}.</p>${filComplet(h)}</div>` : ''}</div></div></article>
    <nav class="lec-suite" aria-label="Autres récits">${voisin(ordre[i - 1], 'Avant', 'avant')}${voisin(ordre[i + 1], 'Après', 'apres')}</nav></div>`;
}

/* ---------- Les guerres ---------- */

const faitGuerre = (x) => [x.bataille, x.lieu && !String(x.bataille || '').includes(String(x.lieu).split(',')[0]) ? x.lieu : ''].filter(Boolean).join(', ');
const dateGuerre = (x) => (/^\d{4}-\d\d-\d\d$/.test(x.date || '') ? new Date(`${x.date}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ') : x.sort === 'a combattu' && !x.bataille ? '' : x.annee ? String(x.annee) : '');
function ligneGuerre(x) {
  const p = P.get(x.id), f = p.sexe === 'F' ? 1 : 0, quoi = [x.grade, x.unite].filter(Boolean).join(', '), ou = faitGuerre(x), t = Titres.doux(x.id);
  return `<article class="soldat${mortA(x) ? ' tombe' : ''}" style="--c:${couleurDe(x.id)}"><button type="button" data-id="${x.id}">${portrait(p, couleurDe(x.id))}<span class="s-nom"><b>${html(nomComplet(x.id))}</b><i>${[t, html(lienDit(x.id))].filter(Boolean).join(', ')}</i>${filDe(x.id)}</span><span class="s-fait"><b>${SORTS[x.sort]?.[f] || maj(x.sort)}${ou ? `, ${typo(ou)}` : x.sort === 'mort' ? ' à la guerre' : ''}</b><small>${[dateGuerre(x), quoi && typo(quoi)].filter(Boolean).join(', ')}</small><span>${typo(x.resume || '')}${x.confiance !== 'sure' ? ` <em>${x.confiance === 'possible' ? 'À confirmer.' : 'Probable.'}</em>` : ''}</span></span></button></article>`;
}
function pageGuerres(faits, cherche) {
  const conflits = VIES.conflits.map((c) => ({ c, l: faits.filter((x) => x.conflit === c.cle).sort((a, b) => mortA(b) - mortA(a) || loinDeSoi(a.id) - loinDeSoi(b.id)) })).filter((x) => x.l.length).sort((a, b) => b.c.debut - a.c.debut);
  const nb = (l) => new Set(l.map((x) => x.id)).size, morts = nb(faits.filter(mortA)), tous = nb(faits);
  return `<div class="guerres-tete"><p><b>${nombre(tous)}</b> ${tous > 1 ? 'ont fait la guerre' : 'a fait la guerre'}</p><p class="tombes"><b>${nombre(morts)}</b> ${morts > 1 ? 'y sont morts' : 'y est mort'}</p><small><i class="b-mort"></i>mort à la guerre <i class="b-vif"></i>revenu</small></div>
    <div class="conflits">${conflits.map(({ c, l }) => {
    const ouvert = ouvertsVies.has(`g-${c.cle}`) || cherche, uns = [...d3.group(l, (x) => x.id).values()].map((g) => g[0]), m = uns.filter(mortA), noms = m.slice(0, 3).map((x) => html(nomComplet(x.id))), pts = l.filter((x) => x.lat != null).map((x) => ({ nom: String(x.lieu || x.bataille).split(',')[0], lat: x.lat, lon: x.lon })), uniques = [...d3.group(pts, (p) => `${p.lat.toFixed(1)} ${p.lon.toFixed(1)}`).values()].map((g) => g[0]).slice(0, 9), recits = VIES.recits.filter((r) => r.conflit === c.cle);
    return `<section class="conflit${ouvert ? ' ouvert' : ''}"><button type="button" data-guerre="${html(c.cle)}" aria-expanded="${ouvert}"><span class="cf-an">${c.debut}<small>${c.fin && c.fin !== c.debut ? `–${c.fin}` : ''}</small></span><span class="cf-t"><b>${typo(c.nom)}</b><span>${m.length ? `${noms.length > 1 && m.length <= 3 ? `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}` : noms.join(', ')}${m.length > 3 ? ` et ${pluriel(m.length - 3, 'autre')}` : ''} ${m.length > 1 ? 'y sont morts' : 'y est mort'}` : pluriel(uns.length, 'parent')}</span></span><span class="billes" aria-hidden="true">${uns.slice(0, 60).map((x) => `<i class="${mortA(x) ? 'b-mort' : 'b-vif'}" style="--c:${couleurDe(x.id)}"></i>`).join('')}</span></button>
      ${ouvert ? `<div class="cf-corps"><div><p class="cf-phrase">${typo(c.phrase || '')}</p>${recits.length ? `<div class="cf-recits">${recits.map((r) => `<button type="button" class="vers-recit" data-recit="${html(r.id)}"><b>${typo(r.titre)}</b><span>${typo(r.accroche)}</span></button>`).join('')}</div>` : ''}</div>${petiteCarte(uniques)}</div><div class="soldats">${l.map(ligneGuerre).join('')}</div>` : ''}</section>`;
  }).join('')}</div>`;
}

/* ---------- La page ---------- */

// /vies, /vies/guerres, /vies/metiers, /vies/recit/… : la rubrique, ou le récit ouvert
const recitOuvert = () => VIES.recits.find((r) => r.id === [...ouvertsVies].findLast((k) => VIES.recits.some((x) => x.id === k)));
const adresseVies = (chemin) => { const r = [...ouvertsVies].findLast((k) => VIES.recits.some((x) => x.id === k)); return partVies !== 'recits' ? chemin('vies', partVies === 'celebres' ? 'personnalites' : partVies) : r ? chemin('vies', 'recit', r) : '/vies'; };
function lireVies(x, y) { partVies = { guerres: 'guerres', metiers: 'metiers', honneurs: 'honneurs', personnalites: 'celebres' }[x] || 'recits'; for (const r of VIES.recits) ouvertsVies.delete(r.id); if (partVies === 'recits' && x === 'recit' && VIES.recits.some((r) => r.id === y)) ouvertsVies.add(y); }
function lireRecit(id) { if (etat.vue === 'vies' && !(partVies === 'recits' && recitOuvert())) hauteurListe = $('#vies').scrollTop; for (const r of VIES.recits) ouvertsVies.delete(r.id); if (id) ouvertsVies.add(id); partVies = 'recits'; }
function montrerVies(recit = null) {
  if (recit) lireRecit(recit);
  const s = $('#vies'), haut = s.scrollTop, mots = plat(texteVies).split(/\s+/).filter(Boolean), garde = s.contains(document.activeElement) && ['data-recit', 'data-groupe', 'data-guerre', 'data-part', 'data-tri'].filter((k) => document.activeElement.hasAttribute(k)).map((k) => `[${k}="${CSS.escape(document.activeElement.getAttribute(k))}"]`)[0];
  const lu = partVies === 'recits' && recitOuvert(); if (lu) { poser(s, lectureRecit(lu)); montrer('vies'); ecrire(); s.scrollTop = recit ? 0 : haut; if (recit) $('[data-retour]', s).focus({ preventScroll: true }); return; }
  const soi = aSoi && Boolean(etat.moi), tri = etat.moi ? triVies : 'epoque';
  const actifs = gensFiltres(), dedans = (t) => mots.every((m) => plat(t).includes(m)), mien = (id) => !soi || directs.has(id) || id === etat.moi, vu = (id) => mien(id) && actifs.has(id) && (!monde.opt.personnalites || VIP.has(id)) && (!monde.repere || monde.repere.has(id));
  const recits = VIES.recits.filter((r) => r.personnes.some((x) => vu(x.id)) && dedans(`${r.titre} ${r.accroche} ${r.texte} ${r.epoque} ${(r.lieux || []).join(' ')} ${r.personnes.map((x) => nomCherche(x.id)).join(' ')}`)), nomConflit = new Map(VIES.conflits.map((c) => [c.cle, c.nom]));
  const guerres = VIES.guerres.filter((x) => vu(x.id) && dedans(`${nomCherche(x.id)} ${nomConflit.get(x.conflit)} ${x.bataille || ''} ${x.lieu || ''} ${x.grade || ''} ${x.unite || ''} ${x.resume || ''} ${x.annee || ''}`));
  const metiers = VIES.metiers.filter((x) => vu(x.id) && dedans(`${nomCherche(x.id)} ${x.quoi} ${P.get(x.id).lieu || ''}`)), honneurs = VIES.honneurs.filter((x) => vu(x.id) && dedans(`${nomCherche(x.id)} ${x.quoi} ${x.pour || ''} ${x.annee || ''}`)), vip = [...VIP.values()].filter((x) => vu(x.id) && dedans(`${nomCherche(x.id)} ${x.court || ''} ${x.accroche || ''}`));
  const parts = [['recits', 'Récits', recits.length], ...(VIES.guerres.length ? [['guerres', 'Guerres', new Set(guerres.map((x) => x.id)).size]] : []), ['metiers', 'Métiers', metiers.length], ['honneurs', 'Honneurs', honneurs.length], ['celebres', 'Personnalités', vip.length]];
  const parAge = (a, b) => directs.has(b.id) - directs.has(a.id) || yDe(P.get(b.id)) - yDe(P.get(a.id));
  const max = d3.max(VIES.groupes, (g) => metiers.filter((x) => x.groupe === g.cle).length) || 1;
  const corps = {
    recits: () => listeRecits(recits),
    guerres: () => (guerres.length ? pageGuerres(guerres, mots.length > 0) : ''),
    metiers: () => `<div class="groupes">${VIES.groupes.map((g) => ({ g, l: metiers.filter((x) => x.groupe === g.cle).sort(parAge) })).filter((x) => x.l.length).sort((a, b) => b.l.length - a.l.length).map(({ g, l }) => {
      const ouvert = ouvertsVies.has(`m-${g.cle}`) || mots.length > 0;
      return `<section class="groupe-m${ouvert ? ' ouvert' : ''}"><button type="button" data-groupe="${html(g.cle)}" aria-expanded="${ouvert}"><b>${html(g.nom)}</b><em>${nombre(l.length)}</em><i><s style="width:${100 * l.length / max}%"></s></i><span>${typo(g.phrase || '')}</span></button>${ouvert ? `<div class="grille-pers">${l.map((x) => ligne(x.id, `${typo(x.quoi)}${/\d/.test(annees(P.get(x.id)) || '') ? ` <small>${html(annees(P.get(x.id)))}</small>` : ''}`)).join('')}</div>` : ''}</section>`;
    }).join('')}</div>`,
    honneurs: () => FAMILLES_HONNEUR.map((f) => ({ f, l: honneurs.filter((x) => (FAMILLES_HONNEUR.includes(x.famille) ? x.famille : 'Autre') === f).sort((a, b) => anDe(b.annee) - anDe(a.annee) || yDe(P.get(b.id)) - yDe(P.get(a.id))) })).filter((x) => x.l.length).map(({ f, l }) => `<section class="honneurs"><h2>${TITRES_HONNEUR[f] || f} <small>${l.length}</small></h2><div class="grille-pers">${l.map((x) => ligne(x.id, `${[x.quoi === f ? '' : typo(x.quoi.startsWith(`${f}, `) ? maj(x.quoi.slice(f.length + 2)) : x.quoi), html(x.annee || '')].filter(Boolean).join(', ')}${x.pour ? `<br>${typo(x.pour)}` : ''}${x.confiance !== 'sure' ? '<br>À confirmer' : ''}`)).join('')}</div></section>`).join(''),
    celebres: () => `<div class="grille-pers celebres">${vip.sort((a, b) => (a.rang || 3) - (b.rang || 3) || a.ordre - b.ordre).map((x) => ligne(x.id, `${typo(x.accroche || '')}${lienCourt(x.id) ? `<br><small>${html(maj(lienCourt(x.id)))}</small>` : ''}`)).join('')}</div>`,
  }[partVies]();
  poser(s, `<div class="page page-vies"><div class="entete"><div><h2>Ce qu’ils ont vécu</h2><p>Leurs récits, leurs guerres, leurs métiers, leurs honneurs.</p></div></div>
    <div class="onglets-v puces" role="group" aria-label="Rubrique">${parts.map(([k, t, n]) => `<button type="button" data-part="${k}" aria-pressed="${partVies === k}">${t} <small>${nombre(n)}</small></button>`).join('')}</div>
    <div class="barre"><input type="search" id="q-vies" placeholder="Un nom, un lieu, une bataille" aria-label="Chercher dans les vies" value="${html(texteVies)}">${etat.moi ? `<label class="coche"><input type="checkbox" id="c-soi"${aSoi ? ' checked' : ''}>${dit('Mes ancêtres seulement', 'Ses ancêtres seulement')}</label>` : ''}${partVies === 'recits' && etat.moi ? `<div class="groupe tri-v" role="group" aria-label="Ranger les récits">${[['epoque', 'Par époque'], ['proche', dit('Du plus proche de moi', 'Du plus proche')]].map(([k, t]) => `<button type="button" data-tri="${k}" aria-pressed="${tri === k}">${t}</button>`).join('')}</div>` : ''}</div>
    ${corps || ''}${parts.find(([k]) => k === partVies)?.[2] ? '' : (partVies === 'recits' && !VIES.recits.length && !mots.length ? '<p class="note">Aucun récit enregistré pour l’instant. Utilisez le bouton « + Écrire un récit » pour en ajouter un.</p>' : '<p class="note">Rien ne correspond ici.</p>')}</div>`);
  montrer('vies'); ecrire(); s.scrollTop = haut; if (garde) $(garde, s)?.focus({ preventScroll: true });
}
surLien('#b-vies', () => { lireRecit(null); montrerVies(); });
$('#vies').addEventListener('input', (e) => { if (e.target.id === 'q-vies') { texteVies = e.target.value; montrerVies(); } });
$('#vies').addEventListener('change', (e) => { if (e.target.id === 'c-soi') { aSoi = e.target.checked; montrerVies(); } });
$('#vies').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset, basculer = (k) => { if (!ouvertsVies.delete(k)) ouvertsVies.add(k); montrerVies(); };
  if ('retour' in x) { lireRecit(null); montrerVies(); $('#vies').scrollTop = hauteurListe; } else if ('deplier' in x) { for (const l of $$('li[hidden]', b.closest('ol'))) l.hidden = false; b.parentNode.remove(); }
  else if (x.part) { partVies = x.part; montrerVies(); $('#vies').scrollTop = 0; } else if (x.tri) { triVies = x.tri; montrerVies(); } else if (x.recit) montrerVies(x.recit); else if (x.groupe) basculer(`m-${x.groupe}`); else if (x.guerre) basculer(`g-${x.guerre}`); else if (x.id) choisir(x.id);
});
$('#vies').addEventListener('keydown', (e) => { if (e.key === 'Escape' && partVies === 'recits' && recitOuvert() && !etat.choisi) { e.preventDefault(); $('[data-retour]', $('#vies'))?.click(); } });

// Dans la fiche d'une personne : ses guerres, ses honneurs, et les récits où elle paraît.
function blocVies(id) {
  const g = guerresDe(id), h = honneursDe(id), r = recitsDe(id), f = P.get(id)?.sexe === 'F' ? 1 : 0; if (!g.length && !h.length && !r.length) return '';
  return `${g.length ? `<h3>${g.some(mortA) ? `Mort${f ? 'e' : ''} à la guerre` : 'À la guerre'}</h3><ul class="siens">${g.map((x) => `<li>${SORTS[x.sort]?.[f] || maj(x.sort)}${faitGuerre(x) ? `, ${typo(faitGuerre(x))}` : ''} <small>${html(dateGuerre(x))}</small><span>${typo(x.resume || '')}${x.confiance === 'possible' ? ' À confirmer.' : ''}</span></li>`).join('')}</ul>` : ''}${h.length ? `<h3>Honneurs</h3><ul class="siens">${h.map((x) => `<li data-honneur="${html(x.cle)}">${typo(x.quoi)}${x.annee ? ` <small>${html(x.annee)}</small>` : ''}${x.pour ? `<span>${typo(x.pour)}</span>` : ''}</li>`).join('')}</ul>` : ''}${r.length ? `<h3>${r.length > 1 ? 'Récits' : 'Un récit'}</h3>${r.map((x) => `<button type="button" class="vers-recit" data-lire="${html(x.id)}"><b>${typo(x.titre)}</b><span>${typo(x.accroche)}</span></button>`).join('')}` : ''}`;
}
