// La carte sans l'écran : où est chacun, et quand ; comment les lieux se rassemblent ; comment les points se rangent.
// Rien ici ne touche à la page : maquettes/verifier-carte.mjs le vérifie avec des noms inventés.

const platLieu = (s) => String(s || '').replace(/’/g, '\'').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['\-./]/g, ' ').replace(/\bste\b/g, 'sainte').replace(/\bst\b/g, 'saint').replace(/\s+/g, ' ').trim();

// Un lieu écrit après la préparation de la carte : d'abord tel quel, puis à l'écriture près, puis sans ce qui le précise. Sinon il est « à situer ».
function lecteurDeLieux(carte) {
  const exacts = carte.lieux || {}, proches = new Map(), vus = new Map();
  for (const [t, v] of Object.entries(exacts)) if (!proches.has(platLieu(t))) proches.set(platLieu(t), v.id);
  for (const [id, p] of Object.entries(carte.points || {})) if (p.precision === 'commune' && !proches.has(platLieu(p.nom))) proches.set(platLieu(p.nom), id);
  return (texte) => {
    if (!texte) return null; let id = vus.get(texte); if (id !== undefined) return id;
    const corps = platLieu(texte.replace(/\([^)]*\)?/g, ' ').split(/[,;—–]/)[0]);
    id = exacts[texte]?.id || proches.get(platLieu(texte)) || proches.get(corps) || null; vus.set(texte, id); return id;
  };
}

// Une commune d'après ce qu'on a écrit : « Nom », « Nom (Département) » ou « Nom (33) ». Deux communes du même nom sans département : on ne devine pas,
// sauf si l'une est de loin la plus grande. Chaque commune : [nom, code, département en chiffres, département, latitude, longitude, habitants].
function communeDe(texte, communes) {
  const corps = platLieu(texte.replace(/\([^)]*\)?/g, ' ').split(/[,;—–]/)[0]), dep = platLieu(texte.match(/\(([^)]*)\)/)?.[1] || texte.split(',')[1] || '');
  let l = communes.get(corps) || []; const du = l.filter((c) => dep && (platLieu(c[3]) === dep || c[2].toLowerCase() === dep)); if (du.length) l = du;
  l = [...l].sort((a, b) => b[6] - a[6]); return l.length === 1 || (l.length > 1 && l[0][6] > 8 * l[1][6] && l[0][6] > 5000) ? l[0] : null;
}

// Les lieux d'une vie, dans l'ordre. « an » vient de la date quand on l'a, sinon de l'époque estimée.
const finDeVie = (p, ans) => p.mort ?? (p.decede ? Math.min(p.yPos + 70, ans) : p.vivant === true || p.yPos > ans - 95 ? ans : p.yPos + 70);
function viesEtLieux(P, carte, ans) {
  const lire = lecteurDeLieux(carte), vies = new Map(), aSituer = new Map(), residences = new Map();
  for (const r of carte.residences || []) { if (!residences.has(r.personne)) residences.set(r.personne, []); residences.get(r.personne).push(r); }
  const ou = (texte) => { const id = lire(texte); if (!id && texte && !/^contrat\b/i.test(texte)) aSituer.set(texte, (aSituer.get(texte) || 0) + 1); return id && carte.points[id] ? id : null; };
  for (const p of P.values()) {
    const e = [], ne = p.ne ?? p.yPos, ajouter = (k, an, id, plus) => { if (id) e.push({ k, an, id, ...plus }); };
    ajouter('naissance', ne, ou(p.lieu), { date: p.neCourt || '' });
    for (const u of p.unions) ajouter('mariage', u.annee ?? ne + 25, ou(u.lieu), { date: u.dateCourt || '', avec: u.pere === p.id ? u.mere : u.pere });
    for (const r of residences.get(p.id) || []) { const id = carte.points[r.id] ? r.id : null; ajouter('residence', +String(r.date || '').slice(0, 4) || ne + 35, id, { date: String(r.date || '').slice(0, 4), adresse: r.adresse }); }
    for (const a of p.adresses || []) { const an = String(a.date || '').match(/\d{4}/)?.[0]; ajouter('residence', +an || ne + 35, ou(a.lieu), { date: an || '', adresse: a.adresse }); }
    ajouter('deces', p.mort ?? finDeVie(p, ans), ou(p.lieuMort), { date: p.mortCourt || '' });
    if (e.length) vies.set(p.id, e.sort((a, b) => a.an - b.an || (a.k === 'deces') - (b.k === 'deces') || (b.k === 'naissance') - (a.k === 'naissance')));
  }
  return { vies, aSituer };
}
// Le lieu d'une personne quand on ne regarde pas une année : la naissance, sinon le mariage, une adresse, le décès.
const principal = (etapes) => ['naissance', 'mariage', 'residence', 'deces'].map((k) => etapes.find((e) => e.k === k)).find(Boolean);

// Ceux qui n'ont aucun lieu : placés d'après le plus proche des leurs qui en a un, à six pas au plus. Au-delà, on ne devine plus.
// À distance égale : le conjoint, puis un enfant, un parent, un frère ou une sœur. « source » : la personne dont le lieu est connu.
const PAS_MAX = 6;
function deduireLieux(P, vies, pasMax = PAS_MAX) {
  const places = new Map([...vies].map(([id, e]) => { const x = principal(e); return [id, { id: x.id, pas: 0 }]; })), deduits = new Map();
  const ne = (id) => vies.get(id)?.find((e) => e.k === 'naissance')?.id || places.get(id)?.id;
  const voisins = (p) => [
    ...p.unions.map((u) => ({ q: u.pere === p.id ? u.mere : u.pere, lien: 'conjoint' })),
    ...p.unions.flatMap((u) => u.enfants).map((q) => ({ q, lien: 'enfant' })),
    ...p.parents.map((q) => ({ q, lien: 'parent' })),
    ...(p.famille?.enfants || []).map((q) => ({ q, lien: 'fratrie' }))].filter((v) => v.q && v.q !== p.id);
  let reste = [...P.values()].filter((p) => !places.has(p.id));
  for (let pas = 1; pas <= pasMax && reste.length; pas++) {
    const trouves = [];
    for (const p of reste) {
      const v = voisins(p).find((x) => places.has(x.q)); if (!v) continue;
      const direct = v.lien === 'conjoint' ? places.get(v.q).id : ne(v.q);
      trouves.push([p.id, { id: direct, pas, par: v.q, lien: v.lien, source: places.get(v.q).source || v.q }]);
    }
    for (const [id, x] of trouves) { places.set(id, x); deduits.set(id, x); }
    reste = reste.filter((p) => !places.has(p.id));
  }
  return { deduits, sans: reste.map((p) => p.id) };
}

// Où se trouve quelqu'un une année donnée. Rien avant sa naissance ni après sa mort.
function lieuEnAnnee(p, etapes, deduit, an, ans) {
  if (an < (p.ne ?? p.yPos) || an > finDeVie(p, ans)) return null;
  if (!etapes) return deduit?.id || null;
  let id = etapes[0].id; for (const e of etapes) { if (e.an > an) break; id = e.id; }
  return id;
}

/* ---------- Rassembler ---------- */

const mercator = (lon, lat) => [(lon + 180) / 360, (1 - Math.log(Math.tan(Math.PI / 4 + (Math.max(-85, Math.min(85, lat)) * Math.PI) / 360)) / Math.PI) / 2];
// Le rayon d'un nuage de n points espacés de « pas » pixels : sa surface suit le nombre de personnes.
const rayonNuage = (n, pas) => (n > 0 ? pas * (0.58 * Math.sqrt(n) + 0.32) : 0);
// Les lieux trop proches à ce zoom font un seul nuage, posé sur le plus peuplé : on peut encore dire son nom, et il reste à sa place.
// Deux nuages sont toujours à plus de « distance » pixels l'un de l'autre. « place » : la distance au plus proche, pour ne jamais se recouvrir.
function grouper(lieux, zoom, distance) {
  const monde = 512 * 2 ** zoom, pas = distance / monde, grille = new Map(), groupes = [];
  const voisins = (g, portee) => { const i = Math.floor(g.x / pas), j = Math.floor(g.y / pas), r = []; for (let a = i - portee; a <= i + portee; a++) for (let b = j - portee; b <= j + portee; b++) r.push(...(grille.get(`${a},${b}`) || [])); return r; };
  for (const l of [...lieux].sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1))) {
    let dans = null, d = pas;
    for (const q of voisins(l, 1)) { const e = Math.hypot(q.x - l.x, q.y - l.y); if (e < d) { d = e; dans = q; } }
    if (dans) { dans.n += l.n; dans.lieux.push(l.id); continue; }
    const g = { x: l.x, y: l.y, n: l.n, lieux: [l.id], tete: l.id }, cle = `${Math.floor(l.x / pas)},${Math.floor(l.y / pas)}`;
    groupes.push(g); if (!grille.has(cle)) grille.set(cle, []); grille.get(cle).push(g);
  }
  for (const g of groupes) { let d = 6 * pas; for (const q of voisins(g, 6)) if (q !== g) d = Math.min(d, Math.hypot(q.x - g.x, q.y - g.y)); g.place = d * monde; }
  return groupes.sort((a, b) => b.n - a.n);
}
// Les places d'un nuage, en tournesol, puis rangées par angle : des voisins de couleur font un quartier. Les premiers « cœur » prennent le milieu.
const OR = Math.PI * (3 - Math.sqrt(5));
function tournesol(n, coeur, pas) {
  const l = Array.from({ length: n }, (_, i) => { const r = i ? pas * 0.58 * Math.sqrt(i + 0.35) : 0, a = i * OR; return { x: r * Math.cos(a), y: r * Math.sin(a), a: Math.atan2(r * Math.sin(a), r * Math.cos(a)) }; });
  const parAngle = (a, b) => a.a - b.a;
  return [...l.slice(0, coeur).sort(parAngle), ...l.slice(coeur).sort(parAngle)];
}

// Distance approchée en kilomètres entre deux coordonnées.
const kmEntre = (a1, o1, a2, o2) => Math.hypot((a2 - a1) * 111.2, (o2 - o1) * 111.2 * Math.cos(((a1 + a2) * Math.PI) / 360));

// La vie d'une personne enrichie de ses maisons, à leur vraie place :
// - naissance, mariage, habite, décès datés : dans le chemin, par ordre de date (sans doublon si le même événement est déjà à quelques km) ;
// - propriétaire / seigneurie : lien pointillé, sans flèche (ne prouve pas la résidence) ;
// - non daté : lien sans flèche et sans ordre inventé.
function etapesAvecMaisons(etapes, maisons, pointDe, an = null, rayonKm = 5) {
  const LIEN_K = { naissance: 'naissance', mariage: 'mariage', 'décès': 'deces', habite: 'residence' };
  const chemin = (etapes || []).filter((e) => an == null || e.an <= an).map((e) => {
    const q = pointDe(e.id);
    return q ? { k: e.k, an: e.an, date: e.date || '', id: e.id, lat: q.lat, lon: q.lon, maison: null } : null;
  }).filter(Boolean);
  const attaches = [];
  for (const { c, x } of maisons || []) {
    if (c?.lat == null || c?.lon == null) continue;
    const tenu = x.lien === 'propriétaire' || x.lien === 'seigneurie';
    const d = x.lien === 'décès' ? (x.fin ?? x.debut ?? null) : (x.debut ?? x.fin ?? null);
    if (an != null && d != null && d > an) continue;
    const quand = x.debut && x.fin && x.fin !== x.debut ? `${x.debut}–${x.fin}` : d != null ? String(d) : '';
    const proche = (e) => kmEntre(e.lat, e.lon, c.lat, c.lon) <= rayonKm;
    if (tenu) {
      if (chemin.some(proche)) continue;
      attaches.push({ lat: c.lat, lon: c.lon, maison: c, lien: x.lien, date: quand, tirete: true });
      continue;
    }
    const k = LIEN_K[x.lien] || 'residence';
    const meme = chemin.filter((e) => proche(e) && (e.k === k || k === 'residence'));
    if (meme.length) {
      for (const e of meme) { e.lat = c.lat; e.lon = c.lon; e.maison = c; }
      continue;
    }
    if (d == null) {
      attaches.push({ lat: c.lat, lon: c.lon, maison: c, lien: x.lien || 'habite', date: '', tirete: false });
      continue;
    }
    chemin.push({ k, an: d, date: quand, id: `maison:${c.id}`, lat: c.lat, lon: c.lon, maison: c });
  }
  chemin.sort((a, b) => a.an - b.an || (a.k === 'deces') - (b.k === 'deces') || (b.k === 'naissance') - (a.k === 'naissance'));
  return { chemin, attaches };
}
