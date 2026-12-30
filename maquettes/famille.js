// Chargement direct de donnees/famille.json (source unique de vérité).
// Aucune date inventée, aucun portrait fictif : les positions verticales sans date
// de naissance servent uniquement au placement dans l'arbre et ne sont jamais affichées.

const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const PARTICULES_INITIALE = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'd', 'l', 'van', 'von']);

function analyserDate(brut) {
  if (brut == null) return { brut: null, an: null, approx: false, precision: null, court: '', long: '', anneeExacte: null };
  const s = String(brut).trim();
  if (!s) return { brut: null, an: null, approx: false, precision: null, court: '', long: '', anneeExacte: null };

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const an = +m[1], mois = +m[2], jour = +m[3];
    const nomMois = MOIS_FR[mois - 1];
    const j = jour === 1 ? '1er' : String(jour);
    return {
      brut: s, an, mois, jour, approx: false, precision: 'jour',
      court: String(an),
      long: nomMois ? `${j} ${nomMois} ${an}` : s,
      anneeExacte: an,
    };
  }

  m = s.match(/^(\d{4})-(\d{2})$/);
  if (m) {
    const an = +m[1], mois = +m[2];
    const nomMois = MOIS_FR[mois - 1];
    return {
      brut: s, an, mois, approx: false, precision: 'mois',
      court: String(an),
      long: nomMois ? `${nomMois} ${an}` : s,
      anneeExacte: an,
    };
  }

  m = s.match(/^(\d{3,4})$/);
  if (m) {
    const an = +m[1];
    return { brut: s, an, approx: false, precision: 'an', court: String(an), long: String(an), anneeExacte: an };
  }

  m = s.match(/^vers\s+(\d{3,4})$/i);
  if (m) {
    const an = +m[1];
    return { brut: s, an, approx: true, precision: 'approx', court: `v. ${an}`, long: `vers ${an}`, anneeExacte: null };
  }

  m = s.match(/^(\d{3,4})\s+ou\s+(\d{3,4})$/i);
  if (m) {
    const a = +m[1], b = +m[2];
    return {
      brut: s, an: Math.round((a + b) / 2), approx: true, precision: 'dispute',
      court: `${a}/${b}`, long: `${a} ou ${b}`, anneeExacte: null,
    };
  }

  m = s.match(/^(avant|apr[èe]s)\s+((\d{3,4})(?:-\d{2}(?:-\d{2})?)?)$/i);
  if (m) {
    const q = m[1].toLowerCase().startsWith('av') ? 'avant' : 'après';
    const an = +m[3];
    return { brut: s, an, approx: true, precision: 'borne', court: `${q === 'avant' ? 'av.' : 'ap.'} ${an}`, long: `${q} ${analyserDate(m[2]).long}`, anneeExacte: null };
  }

  m = s.match(/^entre\s+(\d{3,4})\s+et\s+(\d{3,4})$/i);
  if (m) {
    const a = +m[1], b = +m[2];
    return {
      brut: s, an: Math.round((a + b) / 2), approx: true, precision: 'plage',
      court: `${a}–${b}`, long: `entre ${a} et ${b}`, anneeExacte: null,
    };
  }

  const ans = s.match(/\b(\d{3,4})\b/g);
  const an = ans ? Math.round(ans.reduce((acc, x) => acc + +x, 0) / ans.length) : null;
  return { brut: s, an, approx: true, precision: 'texte', court: s, long: s, anneeExacte: null };
}

function initialesDe(p) {
  const premiereLettre = (mot) => {
    const m = String(mot || '').trim().match(/[\p{L}]/u);
    return m ? m[0].toUpperCase() : '';
  };
  const a = premiereLettre(p.prenom);
  const motsNom = String(p.nom || '')
    .replace(/['’]/g, ' ')
    .split(/[\s-]+/)
    .filter(Boolean);
  const motPrincipal = motsNom.find((w) => !PARTICULES_INITIALE.has(w.toLowerCase())) || motsNom[0] || '';
  const b = premiereLettre(motPrincipal);
  return (a + b) || a || b || '?';
}

// Les mêmes sources reviennent chez des dizaines de personnes : une seule copie de chaque texte suffit. Par petits morceaux, quand la page n'a rien d'autre à faire.
function alleger(brut) {
  const textes = new Map(), un = (s) => { if (typeof s !== 'string' || s.length < 12) return s; const q = textes.get(s); if (q === undefined) textes.set(s, s); return q ?? s; }, l = [...(brut?.personnes || []), ...(brut?.unions || [])], quand = window.requestIdleCallback || ((f) => setTimeout(f, 50)); let i = 0;
  const pas = () => { for (const t = performance.now(); i < l.length && performance.now() - t < 6; i++) for (const x of l[i].sources || []) if (x && typeof x === 'object') { if (x.url) x.url = un(x.url); if (x.dit) x.dit = un(x.dit); } if (i < l.length) quand(pas); };
  quand(pas);
}
// La particule « de » : les données la gardent toujours, l'affichage la retire si on le demande (« Apparence »).
var AVEC_PARTICULE = true;
const PARTICULE_DE = /^(de\s+|d['’]\s*)/i; // « du » et « des » font partie du nom
const sansParticule = (nom) => String(nom || '').replace(PARTICULE_DE, '');
const nomAffiche = (nom) => (AVEC_PARTICULE ? String(nom || '') : sansParticule(nom)); // sur une fiche, dans une liste
// Dans une phrase, le nom employé sans prénom ni titre perd « de » (les Montfort), sauf élidé (les d’Albret) ou d'une seule syllabe (de Pont).
const uneSyllabe = (s) => !/[\s-]/.test(s) && (s.toLowerCase().replace(/(?<=..)es?$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/[aeiouy]+/g) || []).length === 1;
const nomSeul = (nom) => { const n = nomAffiche(nom), r = n.replace(/^de\s+/i, ''); return r !== n && !uneSyllabe(r) ? r : n; };
const cleTriNom = (nom) => String(nom || '').replace(/^(de la |de |du |des |d['’])/i, ''); // le tri ignore la particule, quel que soit le réglage

// Monogramme neutre (pas de portrait fictif attribué à une personne réelle).
function portrait(p, couleur = '', grand = '') { // une vraie photo ou un vrai portrait, quand on en a un
  if (p.photo) return `<img class="portrait photo" src="${grand || p.photo}" alt=""${couleur ? ` style="--c:${couleur}"` : ''} loading="lazy">`;
  const init = initialesDe(p).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const mort = p.decede || p.mort != null || p.vivant === false;
  return `<svg class="portrait${mort ? ' mort' : ''}"${couleur ? ` style="--c:${couleur}"` : ''} viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="31" fill="var(--fc, var(--creux))" stroke="var(--sc, var(--trait))" stroke-width="2"/><text x="32" y="33.5" text-anchor="middle" dominant-baseline="central" fill="var(--doux)" font-family="var(--police)" font-size="22" font-weight="500" letter-spacing="-0.02em">${init}</text></svg>`;
}

function calculerPositionsVerticales(P) {
  const GEN = 28;
  const NOW = Math.max(2026, new Date().getFullYear());
  // Chacun a un numéro, et les siens sont des listes de numéros : on les relit souvent.
  const gens = [...P.values()], num = new Map(gens.map((p, i) => [p.id, i])), N = gens.length, y = Float64Array.from(gens, (p) => p.ne ?? NaN), connu = (i) => y[i] === y[i], rang = (l) => l.map((x) => num.get(x));
  const libres = []; gens.forEach((p, i) => { if (p.ne == null) libres.push({ i, p, parents: rang(p.parents), enfants: rang(p.unions.flatMap((u) => u.enfants)), fratrie: p.famille ? rang(p.famille.enfants.filter((e) => e !== p.id)) : [], unions: p.unions.map((u) => ({ c: num.get(u.pere === p.id ? u.mere : u.pere) ?? -1, an: u.annee })) }); });

  // On ne recalcule quelqu'un que si l'un des siens a bougé depuis la dernière fois : même résultat, sans relire toute la famille à chaque passage.
  const aRevoir = new Uint8Array(N).fill(1);
  for (let iter = 0; iter < 80; iter++) {
    let change = false;
    for (const { i, p, parents, enfants, fratrie, unions } of libres) {
      if (!aRevoir[i]) continue; aRevoir[i] = 0; let s = 0, n = 0, bas = -Infinity, haut = Infinity;
      for (const q of parents) if (connu(q)) { s += y[q] + GEN; n++; bas = Math.max(bas, y[q] + 18); }
      for (const e of enfants) if (connu(e)) { s += y[e] - GEN; n++; haut = Math.min(haut, y[e] - 18); }
      if (!n) { // à défaut des parents et des enfants : le conjoint, le mariage, la fratrie, la mort
        for (const { c, an } of unions) { if (c >= 0 && connu(c)) { s += y[c]; n++; } if (an != null) { s += an - 25; n++; } }
        for (const x of fratrie) if (connu(x)) { s += y[x]; n++; }
        if (p.mort != null) { s += p.mort - 68; n++; }
      }
      if (!n) continue;
      let v = Math.round(s / n);
      if (bas <= haut) { if (v < bas) v = Math.round(bas); if (v > haut) v = Math.round(haut); }
      if (p.mort != null && v > p.mort) v = p.mort - 1;
      if (v > NOW) v = NOW;
      if (y[i] !== v) {
        y[i] = v; change = true;
        for (const l of [parents, enfants, fratrie]) for (const x of l) aRevoir[x] = 1;
        for (const { c } of unions) if (c >= 0) aRevoir[c] = 1;
      }
    }
    if (!change) break;
  }

  gens.forEach((p, i) => { p.sansEpoque = !connu(i); p.yPos = p.sansEpoque ? 1950 : y[i]; });
}

function construireDonneesFamille(brut) {
  const P = new Map();
  const personnes = Array.isArray(brut?.personnes) ? brut.personnes : [];
  const unions = Array.isArray(brut?.unions) ? brut.unions : [];
  const dates = new Map(), lireDate = (x) => { const k = x ?? null; let d = dates.get(k); if (!d) dates.set(k, d = analyserDate(k)); return d; }; // la même date, une fois pour tous

  for (const r of personnes) {
    if (!r || !r.id) continue;
    const neInfo = lireDate(r.naissance?.date);
    const mortInfo = lireDate(r.deces?.date);
    const decede = mortInfo.brut != null || Boolean(r.deces?.lieu) || r.vivant === false;
    P.set(r.id, {
      id: r.id,
      prenom: (r.prenom || '').trim(),
      prenoms: (r.prenoms || '').trim(),
      surnom: (r.surnom || '').trim(),
      nom: (r.nom || '').trim(),
      sexe: r.sexe === 'M' || r.sexe === 'F' ? r.sexe : null,
      ne: neInfo.an,
      neInfo,
      neRaw: neInfo.brut || '',
      neCourt: neInfo.court,
      lieu: (r.naissance?.lieu || '').trim(),
      mort: mortInfo.an,
      mortInfo,
      mortRaw: mortInfo.brut || '',
      mortCourt: mortInfo.court,
      lieuMort: (r.deces?.lieu || '').trim(),
      metier: (r.metier || '').trim(),
      vivant: r.vivant === true ? true : r.vivant === false ? false : null,
      decede,
      confiance: r.confiance || 'sure',
      notes: (r.notes || '').trim(),
      celebre: (r.celebre || '').trim(),
      sources: Array.isArray(r.sources) ? r.sources : [],
      biographie: (r.biographie || '').trim(),
      adresses: Array.isArray(r.adresses) ? r.adresses : [],
      reelle: true,
      parents: [],
      unions: [],
      famille: null,
      yPos: null,
    });
  }

  const F = [];
  unions.forEach((u, i) => {
    if (!u) return;
    const pere = u.pere && P.has(u.pere) ? u.pere : null;
    const mere = u.mere && P.has(u.mere) ? u.mere : null;
    const dateInfo = lireDate(u.date);
    const enfants = [...new Set((u.enfants || []).filter((e) => P.has(e)))];
    const f = {
      id: u.id || `u${i}`,
      pere,
      mere,
      annee: dateInfo.an,
      dateInfo,
      dateCourt: dateInfo.court,
      dateLong: dateInfo.long,
      lieu: (u.lieu || '').trim(),
      enfants,
      confiance: u.confiance || 'sure',
      divorce: u.divorce || null,
      notes: (u.notes || '').trim(),
      sources: Array.isArray(u.sources) ? u.sources : [],
      reelle: true,
    };
    F.push(f);
    if (pere) P.get(pere).unions.push(f);
    if (mere) P.get(mere).unions.push(f);
    for (const e of enfants) {
      const pe = P.get(e);
      if (!pe.famille) pe.famille = f;
      if (pere && !pe.parents.includes(pere)) pe.parents.push(pere);
      if (mere && !pe.parents.includes(mere)) pe.parents.push(mere);
    }
  });

  // Trier les unions chronologiquement quand des dates sont connues (ordre stable sinon)
  for (const p of P.values()) {
    if (p.unions.length > 1) {
      p.unions = p.unions
        .map((u, idx) => ({ u, idx }))
        .sort((a, b) => {
          if (a.u.annee != null && b.u.annee != null && a.u.annee !== b.u.annee) return a.u.annee - b.u.annee;
          return a.idx - b.idx;
        })
        .map((x) => x.u);
    } else p.unions = p.unions.slice(); // une liste où l'on a ajouté garde de la place pour quinze autres
    p.parents = p.parents.slice();
  }

  calculerPositionsVerticales(P);
  return { P, F };
}

// Une même famille porte parfois plusieurs noms : « de X » et « de X de Y », « Z » et « de Z de W ».
// On les réunit quand l'arbre le montre : un père et son enfant portent deux noms qui se ressemblent, ou le même nom écrit autrement. Deux familles qui partagent un mot sans lien restent séparées.
function construireMaisons(P, F) {
  const compte = new Map(); for (const p of P.values()) if (p.nom) compte.set(p.nom, (compte.get(p.nom) || 0) + 1);
  const nu = (n) => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/['’-]/g, ' ').toLowerCase().trim().replace(/\s+/g, ' ');
  const mots = (n) => nu(n).split(' ').filter((m) => !['de', 'du', 'des', 'd', 'la', 'le', 'les', 'l'].includes(m)).map((m) => m.replace(/(.)\1/g, '$1').replace(/s$/, ''));
  const chef = new Map([...compte.keys()].map((n) => [n, n])), tete = (n) => { while (chef.get(n) !== n) n = chef.get(n); return n; }, unir = (a, b) => chef.set(tete(a), tete(b)), debut = (a, b) => a.length > 0 && a.every((m, i) => b[i] === m);
  for (const u of F) { const a = P.get(u.pere)?.nom; if (a) for (const e of u.enfants) { const b = P.get(e)?.nom; if (b && b !== a && tete(a) !== tete(b)) { const x = mots(a), y = mots(b); if (debut(x, y) || debut(y, x) || x.some((m) => m.length > 3 && y.includes(m))) unir(a, b); } } }
  const ecrits = new Map(), longs = [...compte.keys()].map((n) => [n, mots(n)]).filter(([, m]) => m.length > 1);
  for (const n of compte.keys()) { const k = nu(n); if (ecrits.has(k)) unir(n, ecrits.get(k)); else ecrits.set(k, n); }
  const parMot = new Map(); for (const x of longs) { const k = x[1][0]; if (!parMot.has(k)) parMot.set(k, []); parMot.get(k).push(x); }
  for (const l of parMot.values()) for (const [a, x] of l) for (const [b, y] of l) if (a !== b && debut(x, y)) unir(a, b); // un nom d'au moins deux mots suffit
  const groupes = new Map(); for (const n of compte.keys()) { const t = tete(n); if (!groupes.has(t)) groupes.set(t, []); groupes.get(t).push(n); }
  const maisons = new Map(); for (const g of groupes.values()) { g.sort((a, b) => compte.get(b) - compte.get(a) || a.length - b.length); for (const n of g) maisons.set(n, g); }
  return maisons;
}
var MAISONS = new Map(); // nom -> tous les noms de sa famille, le plus porté d'abord
const maisonDe = (nom) => MAISONS.get(nom) || [nom], chefDe = (nom) => maisonDe(nom)[0];
// « seul » : ce nom-là exactement, sans les autres noms de la famille.
const porteNom = (p, nom, seul = false) => Boolean(p?.nom) && (p.nom === nom || (!seul && maisonDe(nom).includes(p.nom)));

var P = new Map();
var F = [];

async function chargerFamille() {
  const urls = chargerFamille.urls || ['../donnees/famille.json', '/donnees/famille.json']; // urls : un aperçu d'un état passé (admin.js)
  let derniereErreur = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) {
        derniereErreur = new Error(`HTTP ${res.status} sur ${url}`);
        continue;
      }
      const brut = await res.json();
      chargerFamille.lu = brut; chargerFamille.version = +res.headers.get('X-Genealogie-Version') || 0; // pour modifier : la copie lue et son numéro
      const { P: pMap, F: fList } = construireDonneesFamille(brut);
      P = pMap;
      F = fList;
      MAISONS = construireMaisons(P, F);
      return { P, F, source: url };
    } catch (err) {
      derniereErreur = err;
    }
  }
  throw derniereErreur || new Error('Impossible de charger donnees/famille.json');
}
