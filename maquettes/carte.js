// La page Carte : tout le monde sur une carte, dans les couleurs de l'arbre et avec ses filtres.
// Le fond est dessiné par MapLibre à partir de nos propres fichiers ; les personnes, sur deux toiles par-dessus :
// « traits » pour les trajets qui coulent, « points » pour les gens. Une troisième toile, « envol », les porte de l'arbre à la carte.
// Se branche sur app.js par quelques lignes : montrer (passage), choisir, nommer, adresse, remplir.

var LaCarte = (() => {
  const ANS = new Date().getFullYear(), CLE = 'genealogie-carte', CALME = matchMedia('(prefers-reduced-motion: reduce)');
  const G = { donnees: null, ml: null, map: null, index: null, vies: null, deduits: null, sans: [], aSituer: null, an: null, joue: 0, lieu: null, trajets: 'vie', vedettes: null, commandes: [],
    seulConnus: Boolean(relire(CLE)?.seulConnus), connusLecteur: Boolean(relire(CLE)?.seulConnus), signe: '', ensemble: '', avant: new Map(), apres: new Map(), depart: 0, groupes: [], touches: [], disques: [], noms: [], adresses: [], sillages: [], liensMaison: [], cheminVie: [], attachesVie: [], vol: null, survol: null, sansFond: false };
  let section, fond, toileP, toileT, toileV, cP, cT, cV, image = 0, imageT = 0, seau = null;

  /* ---------- Les données ---------- */

  const lues = fetch('/donnees/carte.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null)
    .then((d) => { G.donnees = d; $('#b-carte').hidden = false; return d; });
  let biblio = null;
  function bibliotheques() { // MapLibre et pmtiles, seulement quand on en a besoin
    biblio ||= (async () => {
      const ml = await import('/vendor/maplibre-gl.mjs'); ml.setWorkerUrl('/vendor/maplibre-gl-worker.mjs');
      if (!window.pmtiles) await new Promise((ok, non) => { const s = document.createElement('script'); s.src = '/vendor/pmtiles.js'; s.onload = ok; s.onerror = non; document.head.append(s); });
      ml.addProtocol('pmtiles', new pmtiles.Protocol().tile);
      let index = null; try { const r = await fetch('/cartes/index.json', { cache: 'no-cache' }); if (r.ok) index = await r.json(); } catch {}
      G.ml = ml; G.index = index; return ml;
    })();
    return biblio;
  }
  function preparerVies() {
    if (G.vies || !G.donnees || !P.size) return Boolean(G.vies);
    const { vies, aSituer } = viesEtLieux(P, G.donnees, ANS); G.vies = vies; G.aSituer = aSituer;
    const { deduits, sans } = deduireLieux(P, vies); G.deduits = deduits; G.sans = sans;
    const la = new Map(); for (const id of P.keys()) { const e = vies.get(id), x = e ? principal(e).id : deduits.get(id)?.id; if (x) la.set(x, (la.get(x) || 0) + 1); }
    G.plein = Math.max(2, ...la.values()); return true; // le lieu le plus peuplé de tout l'arbre : l'échelle des points « à leur place »
  }
  // Un lieu ajouté depuis le site, que donnees/carte.json ne connaît pas encore : on le cherche dans la liste des communes, sur notre serveur.
  let communes = null;
  async function situerNouveaux() {
    const inconnus = [...G.aSituer.keys()].filter((t) => !(G.cherches ||= new Set()).has(t)); if (!inconnus.length) return false;
    for (const t of inconnus) G.cherches.add(t);
    communes ||= await fetch('/cartes/communes.json').then((r) => (r.ok ? r.json() : null)).then((l) => l && d3.group(l, (c) => platLieu(c[0]))).catch(() => null); if (!communes) return false;
    let n = 0;
    for (const t of inconnus) {
      const c = communeDe(t, communes); if (!c) continue; const id = `c-${c[1]}`; n++;
      G.donnees.points[id] ||= { nom: c[0], lat: c[4], lon: c[5], precision: 'commune', pays: 'France', departement: c[3] }; G.donnees.lieux[t] = { id };
    }
    if (n) { G.vies = null; preparerVies(); } return n > 0;
  }
  const point = (id) => G.donnees.points[id];
  // Le lieu d'une personne en ce moment : sa naissance, ou là où elle vit l'année choisie.
  function lieuDe(id, an = G.an) {
    const e = G.vies.get(id), d = G.deduits.get(id); if (!e && (G.seulConnus || !d)) return null;
    if (an != null) return lieuEnAnnee(P.get(id), e, d, an, ANS);
    return e ? principal(e).id : d.id;
  }
  const aSurCarte = (id) => Boolean(G.donnees && preparerVies() && (G.vies.has(id) || G.deduits.has(id) || window.Maisons?.de?.(id).length));

  /* ---------- Qui l'on montre : les mêmes filtres que l'arbre, sans dépendre de son dessin ---------- */

  const montres = () => gensFiltres();
  function retenu() {
    const fs = [];
    if (monde.opt.personnalites) fs.push((id) => VIP.has(id));
    if (etat.nom) fs.push((id) => porteNom(P.get(id), etat.nom, etat.seul));
    if (monde.repere) fs.push((id) => monde.repere.has(id));
    return fs.length ? (id) => fs.every((f) => f(id)) : null;
  }
  const signature = () => `${calculVue().cle}/${etat.type}/${etat.racine}/${etat.moi}/${monde.niveau}/${monde.sombre}/${etat.plus.size}/${etat.nom}/${etat.seul}/${monde.repere ? empreinte(monde.repere) : '-'}/${monde.opt.jusque}/${JSON.stringify(COULEURS_PERSO)}/${G.seulConnus}/${Titres.actif()}/${Terres.actif()}/${monde.opt.blasons}/${monde.opt.maisons}/${monde.opt.personnalites}/${monde.opt.particule}/${monde.opt.points}/${monde.opt.familles}/${monde.opt.regions}`;
  const ensemble = () => `${calculVue().cle}/${etat.type}/${etat.racine}/${etat.moi}/${etat.nom}/${etat.seul}/${monde.opt.jusque ?? ''}/${[...choixFiltres]}/${texteFiltre}`; // ce qui, en changeant, mérite de recadrer

  /* ---------- La carte ---------- */

  function creer() {
    section = $('#carte'); fond = $('#fond-carte'); toileT = $('#traits'); toileP = $('#points'); toileV = $('#envol'); cT = toileT.getContext('2d'); cP = toileP.getContext('2d'); cV = toileV.getContext('2d');
    if (G.map) return;
    const garde = relire(CLE);
    G.sansFond = !G.index; $('#carte-vide').hidden = true; $('.osm', section).hidden = G.sansFond;
    if (G.sansFond && window.Regions) Regions.charger();
    const style = G.index ? styleDeCarte(theme2(), G.index, location.origin) : { version: 8, sources: {}, layers: [{ id: 'mer', type: 'background', paint: { 'background-color': TEINTES_CARTE[theme2()].terre } }] };
    G.theme = theme2();
    const vue = garde?.vue;
    G.map = new G.ml.Map({ container: fond, style, center: vue ? [vue[2], vue[1]] : [2.2, 46.6], zoom: vue ? vue[0] : 4.8, minZoom: 1.2, maxZoom: 17.5, attributionControl: false, dragRotate: false, pitchWithRotate: false, touchPitch: false, renderWorldCopies: true, fadeDuration: 200, clickTolerance: 6 });
    G.map.touchZoomRotate.disableRotation(); G.map.keyboard.disableRotation(); G.map.boxZoom.disable(); // Maj + glisser sélectionne (selection.js)
    G.map.getCanvas().setAttribute('aria-label', 'Carte de la famille. Les flèches déplacent, plus et moins zooment. La recherche et la colonne disent qui est où.');
    G.map.on('style.load', couchePlace);
    G.map.on('render', () => dessiner());
    G.map.on('zoom', () => { const z = Math.round(G.map.getZoom() * 2) / 2; if (z !== seau) disposerTout(); });
    G.map.on('move', () => { $('#bulle2').hidden = true; G.survol = null; });
    G.map.on('moveend', () => { if (G.vol) return; retenirVue(); if (etat.vue === 'carte') { placerNomsDuFond(); majVue(); ecrireVue(); Maisons.nommer(); } });
    G.map.on('resize', () => { tailler(); dessiner(); });
    G.map.on('error', (e) => { if (!G.signale) { G.signale = true; console.warn('Carte :', e.error?.message || e); } });
    G.map.on('mousemove', survoler); G.map.on('click', cliquer);
    G.map.getCanvasContainer().addEventListener('pointerleave', () => { G.survol = null; $('#bulle2').hidden = true; dessiner(); });
    new ResizeObserver(() => { if (etat.vue === 'carte') G.map.resize(); }).observe(section);
    tailler();
  }
  const theme2 = () => (monde.sombre ? 'sombre' : 'clair');
  function retenirVue() { if (!G.map) return; const c = G.map.getCenter(); retenir(CLE, { seulConnus: G.connusLecteur, vue: [+G.map.getZoom().toFixed(2), +c.lat.toFixed(4), +c.lng.toFixed(4)] }); }
  function couchePlace() { // des boîtes invisibles là où l'on écrit : la carte n'y met pas ses propres noms
    if (G.map.getSource('places-gens')) return;
    G.map.addSource('places-gens', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    G.map.addLayer({ id: 'places-gens', type: 'symbol', source: 'places-gens', layout: { 'icon-image': ['get', 'i'], 'icon-allow-overlap': true, 'icon-padding': 2 } });
  }
  function placerNomsDuFond() {
    const s = G.map?.getSource('places-gens'); if (!s) return;
    mesurerCommandes();
    const boites = [...G.commandes, ...G.noms.map((n) => n.boite), ...(window.Regions?.boites() || []), ...G.disques.filter((d) => d.R > 6).map((d) => [d.x - d.R * 0.75, d.y - d.R * 0.75, d.x + d.R * 0.75, d.y + d.R * 0.75])];
    s.setData({ type: 'FeatureCollection', features: boites.map(([x0, y0, x1, y1]) => {
      const l = Math.max(8, Math.ceil((x1 - x0) / 8) * 8), h = Math.max(8, Math.ceil((y1 - y0) / 8) * 8), i = `vide-${l}x${h}`;
      if (!G.map.hasImage(i)) G.map.addImage(i, { width: l, height: h, data: new Uint8Array(l * h * 4) });
      const p = G.map.unproject([(x0 + x1) / 2, (y0 + y1) / 2]); return { type: 'Feature', properties: { i }, geometry: { type: 'Point', coordinates: [p.lng, p.lat] } };
    }) });
  }
  function mesurerCommandes() {
    const r0 = section.getBoundingClientRect();
    G.commandes = ['.outils-carte', '.epoques', '.zoom-carte', '#legende-carte'].map((q) => $(q, section).getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left - r0.left, r.top - r0.top, r.right - r0.left, r.bottom - r0.top]);
  }
  function tailler() {
    const d = Math.min(2.5, devicePixelRatio || 1), l = section.clientWidth, h = section.clientHeight; if (!l || !h) return;
    for (const t of [toileT, toileP]) { if (t.width !== Math.round(l * d) || t.height !== Math.round(h * d)) { t.width = Math.round(l * d); t.height = Math.round(h * d); } }
    G.l = l; G.h = h; G.dpr = d; mesurerCommandes();
  }
  const marges = () => { const phone = petit(), haut = $('.outils-carte').offsetTop + $('.outils-carte').offsetHeight + 24, bas = (phone ? hauteurVolet() : 0) + $('.epoques').offsetHeight + 48;
    const cote = !phone && legendeOuverte ? Math.min($('#legende-carte').offsetWidth + 40, G.l * 0.4) : 0; // la légende ouverte garde sa place à gauche
    return COUCHE.matches ? { top: 56, bottom: 70, left: Math.max(40, cote), right: 60 } : { top: Math.min(haut, G.h * 0.3), bottom: Math.min(bas, G.h * 0.4), left: phone ? 30 : Math.max(60, cote), right: phone ? 30 : 80 }; };
  function cadrer(ids, { ms = 900, zMax = 12, coeur = false } = {}) { // toute la sélection dans la fenêtre ; « cœur » laisse de côté les quelques lointains
    let l = ids.map(point).filter(Boolean); if (!l.length || !G.map) return;
    if (coeur && l.length > 20) { const la = d3.median(l, (p) => p.lat), lo = d3.median(l, (p) => p.lon), d = (p) => Math.hypot((p.lat - la) * 1.4, p.lon - lo), seuil = d3.quantile(l.map(d).sort(d3.ascending), 0.88); l = l.filter((p) => d(p) <= seuil); }
    const b = [[d3.min(l, (p) => p.lon), d3.min(l, (p) => p.lat)], [d3.max(l, (p) => p.lon), d3.max(l, (p) => p.lat)]];
    G.map.fitBounds(b, { padding: marges(), maxZoom: zMax, duration: CALME.matches ? 0 : ms, essential: true });
  }
  const tousLesLieux = () => { const s = montres(), ok = retenu(), r = []; for (const id of s) if (!ok || ok(id)) { const x = lieuDe(id); if (x) r.push(x); } return r; };
  const toutVoir = (ms = 900) => cadrer(tousLesLieux(), { ms, coeur: true, zMax: 11 });

  /* ---------- Disposer les gens ---------- */

  const aPart = () => monde.opt.points === 'lieu', avecNoms = () => monde.opt.familles !== false; // « Points : à leur place », « Noms des familles »
  // Un point par lieu : 3 px pour une personne, 10,5 pour le plus peuplé de l'arbre, une croissance lente entre les deux, à peine plus de près (12 au plus).
  const PUIS = 0.35, rayonPoint = (n, z) => (3 + 7.5 * Math.min(1, (n ** PUIS - 1) / (G.plein ** PUIS - 1))) * Math.max(1, Math.min(1.15, 1 + (z - 6) * 0.04));

  function pasDe(z, n) { // l'écart entre deux points : il grandit en s'approchant, et quand il y a peu de monde
    let p = Math.max(2.4, Math.min(8, 2.7 + (z - 4.5) * 0.7));
    if (petit()) p *= 0.82; if (n < 500) p = Math.max(p, Math.min(9, 4 + z * 0.35)); if (n < 80) p = Math.max(p, 9); if (modeCelebres()) p = Math.max(p, 23); return p;
  }
  function disposerTout(anime = true) {
    if (!G.map || !G.vies) return;
    const z = G.map.getZoom(); seau = Math.round(z * 2) / 2;
    const s = montres(), ok = retenu(), vifs = [], ombres = new Map(), parLieu = new Map();
    for (const id of s) { const x = lieuDe(id); if (!x) continue; if (ok && !ok(id)) { ombres.set(x, (ombres.get(x) || 0) + 1); continue; } vifs.push(id); if (!parLieu.has(x)) parLieu.set(x, []); parLieu.get(x).push(id); }
    window.Regions?.compter(parLieu);
    const pas = G.pas = pasDe(seau, vifs.length), teintes = new Map();
    const couleurId = (id) => { let c = teintes.get(id); if (!c) teintes.set(id, (c = couleurDe(id))); return c; };
    const lieux = [...parLieu].map(([id, l]) => { const q = point(id), [x, y] = mercator(q.lon, q.lat); return { id, x, y, n: l.length }; });
    const seuls = aPart(); // « à leur place » : un groupe par lieu, personne n'est réuni ni écarté
    G.groupes = seuls ? lieux.sort((a, b) => b.n - a.n).map((x) => ({ ...x, tete: x.id, lieux: [x.id] })) : grouper(lieux, seau, petit() ? 34 : 44); G.ombres = [...ombres].map(([id, n]) => ({ id, n })); G.total = vifs.length;
    const apres = new Map(), petitTout = vifs.length <= 90;
    for (const g of G.groupes) {
      const t = point(g.tete), gens = g.lieux.flatMap((x) => parLieu.get(x)), noms = new Map();
      for (const id of gens) { const n = P.get(id).nom; if (n) noms.set(chefDe(n), (noms.get(chefDe(n)) || 0) + 1); }
      g.titres = Titres.actif() ? Titres.grands(gens) : null; g.noms = Titres.actif() ? Titres.rangerNoms(gens, noms) : [...noms].sort((a, b) => b[1] - a[1]); g.gens = gens; g.lon = t.lon; g.lat = t.lat;
      // De près, ou quand la sélection est petite, chacun devient un visage (ou ses initiales) avec son nom.
      g.visages = !seuls && !modeCelebres() && ((seau >= 11 && gens.length <= 60) || (petitTout && gens.length <= 16 && seau >= 6.5));
      const connu = (id) => G.vies.has(id), tri = (a, b) => connu(b) - connu(a) || (g.visages ? yDe(P.get(a)) - yDe(P.get(b)) : couleurId(a).localeCompare(couleurId(b)) || yDe(P.get(a)) - yDe(P.get(b)));
      gens.sort(tri);
      let places = null;
      if (seuls) { g.R = modeCelebres() ? 10.5 : rayonPoint(gens.length, seau); g.connu = gens.some(connu); g.parts = [...d3.rollup(gens, (l) => l.length, couleurId)].sort((a, b) => b[1] - a[1]); g.portrait = gens.find((id) => P.get(id).photo) || gens[0]; }
      else if (g.visages) { places = alveoles(gens.length); g.R = Math.max(...places.map((p) => Math.hypot(p.x, p.y))) + 30; if (seau < 12.5 && g.R > Math.max(80, g.place * 0.8)) { g.visages = false; gens.sort(tri); } }
      // Le nuage prend la place qu'il a : jusqu'à la moitié du chemin vers son voisin, les points se serrent au-delà.
      let p1 = pas; if (!g.visages && !seuls) { const voulu = rayonNuage(gens.length, pas), libre = Math.min(34 + seau * 7, g.place / 2 - 1) * (modeCelebres() ? 1.5 : 1); g.R = Math.min(voulu, Math.max(libre, pas)); p1 = pas * g.R / voulu; places = tournesol(gens.length, gens.reduce((n, id) => n + connu(id), 0), p1); }
      gens.forEach((id, i) => apres.set(id, { lon: t.lon, lat: t.lat, ox: places?.[i].x || 0, oy: places?.[i].y || 0, r: seuls ? g.R : g.visages ? 17 : modeCelebres() ? 10.5 : Math.max(1.1, p1 * 0.43), c: couleurId(id), connu: connu(id), g, visage: g.visages || modeCelebres() }));
    }
    const maintenant = performance.now(); anime &&= !seuls;
    G.avant = anime && !CALME.matches ? instantane(maintenant) : new Map(); G.depart = anime && !CALME.matches && G.avant.size ? maintenant : 0; G.apres = apres;
    dessiner(); demander(); legender();
  }
  // Les visages autour du lieu, en nid d'abeille, serrés vers le centre.
  function alveoles(n) {
    const l = 80, h = 72, cases = [];
    const rangs = Math.ceil(Math.sqrt(n)) + 2;
    for (let j = -rangs; j <= rangs; j++) for (let i = -rangs; i <= rangs; i++) cases.push({ x: (i + (j & 1) / 2) * l, y: j * h });
    return cases.sort((a, b) => Math.hypot(a.x, a.y * 1.15) - Math.hypot(b.x, b.y * 1.15)).slice(0, n).sort((a, b) => a.y - b.y || a.x - b.x);
  }
  const legender = () => window.legendeCarte?.(); // legende-carte.js suit ce qui est dessiné
  const { lisse } = Envol;
  const avancement = (t = performance.now()) => (G.depart ? Math.min(1, (t - G.depart) / 420) : 1);
  function instantane(t) { // où en sont les points au moment de changer : ils repartent de là
    const e = lisse(avancement(t)), m = new Map();
    for (const [id, b] of G.apres) {
      const a = e < 1 && G.avant.get(id);
      m.set(id, a ? { lon: a.lon + (b.lon - a.lon) * e, lat: a.lat + (b.lat - a.lat) * e, ox: a.ox + (b.ox - a.ox) * e, oy: a.oy + (b.oy - a.oy) * e, r: a.r + (b.r - a.r) * e, c: b.c, connu: b.connu } : b);
    }
    return m;
  }
  function projeter() { // chaque lieu n'est projeté qu'une fois par image
    const vus = new Map(), monde1 = 360, c = G.map.getCenter().lng;
    return (lon, lat) => { const k = `${lon},${lat}`; let p = vus.get(k); if (!p) { let x = lon; while (x - c > 180) x -= monde1; while (c - x > 180) x += monde1; p = G.map.project([x, lat]); vus.set(k, p); } return p; };
  }

  /* ---------- Dessiner ---------- */

  const demander = () => { if (!image) image = requestAnimationFrame(() => { image = 0; dessiner(); if (avancement() < 1) demander(); else if (G.depart) { G.depart = 0; dessiner(); placerNomsDuFond(); majVue(); } }); };
  function couleurs() { const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(); return { fond: TEINTES_CARTE[theme2()].terre, carte: v('--carte'), texte: v('--texte'), doux: v('--doux'), accent: v('--accent'), police: v('--police'), titre: v('--titre-c'), titrePolice: v('--titre-police') }; }
  function dessiner() {
    if (!G.map || !G.l || etat.vue !== 'carte' && !G.vol) return;
    const c = cP, coul = couleurs(), proj = projeter(), t = performance.now(), e = lisse(avancement(t)), l = G.l, h = G.h;
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); c.clearRect(0, 0, l, h);
    const dehors = (x, y, m) => x < -m || x > l + m || y < -m || y > h + m;
    // Ce que le filtre met de côté : une ombre à sa place, pour ne pas perdre le reste de la famille.
    if (G.ombres?.length) { c.fillStyle = coul.doux; c.globalAlpha = monde.sombre ? 0.2 : 0.14; c.beginPath(); for (const o of G.ombres) { const q = point(o.id), p = proj(q.lon, q.lat); if (dehors(p.x, p.y, 40)) continue; const r = Math.min(30, 1.6 + Math.sqrt(o.n) * 1.1); c.moveTo(p.x + r, p.y); c.arc(p.x, p.y, r, 0, 7); } c.fill(); c.globalAlpha = 1; }
    const seuls = aPart() && e >= 1, lots = new Map(), creux = new Map(), portraits = [], touches = [], lot = (m, k) => { let x = m.get(k); if (!x) m.set(k, (x = [])); return x; };
    const choisi = etat.choisi, ved = G.vedettes, efface = ved ? (ved.size > 1 ? 0.13 : 0.3) : 1;
    for (const [id, b] of G.apres) {
      const a = e < 1 ? G.avant.get(id) : null; let x, y, r = b.r, al = 1;
      const pb = proj(b.lon, b.lat);
      if (a) { const pa = proj(a.lon, a.lat); x = (pa.x + a.ox) * (1 - e) + (pb.x + b.ox) * e; y = (pa.y + a.oy) * (1 - e) + (pb.y + b.oy) * e; r = a.r + (b.r - a.r) * e; } else { x = pb.x + b.ox; y = pb.y + b.oy; if (e < 1 && G.avant.size) al = e; }
      if (dehors(x, y, 40)) continue;
      touches.push({ id, x, y, r, b });
      if (seuls) continue; // un point par lieu, plus bas
      if (ved && !ved.has(id)) al *= efface;
      if (b.visage && e > 0.6) { portraits.push({ id, x, y, r, b, al }); continue; }
      (b.connu || r < 2.2 ? lot(lots, `${b.c}|${b.connu ? al : al * 0.5}`) : lot(creux, `${b.c}|${al}`)).push(x, y, r);
    }
    for (const [k, v] of lots) { const [col, al] = k.split('|'); c.globalAlpha = +al; c.fillStyle = col; c.beginPath(); for (let i = 0; i < v.length; i += 3) { c.moveTo(v[i] + v[i + 2], v[i + 1]); c.arc(v[i], v[i + 1], v[i + 2], 0, 7); } c.fill(); }
    // D'après la famille : un anneau, jamais un point plein.
    for (const [k, v] of creux) { const [col, al] = k.split('|'); c.globalAlpha = +al * 0.85; c.strokeStyle = col; c.lineWidth = Math.max(1, Math.min(1.6, v[2] * 0.36)); c.beginPath(); for (let i = 0; i < v.length; i += 3) { const r = v[i + 2] - c.lineWidth / 2; c.moveTo(v[i] + r, v[i + 1]); c.arc(v[i], v[i + 1], r, 0, 7); } c.stroke(); }
    c.globalAlpha = 1; G.touches = touches;
    G.disques = G.groupes.map((g) => { const p = proj(g.lon, g.lat); return { x: p.x, y: p.y, R: g.R, g }; }).filter((d) => !dehors(d.x, d.y, d.R + 20));
    if (seuls) dessinerPoints(c, coul, ved, efface, portraits);
    const boites = Maisons.boites();
    dessinerVisages(c, coul, portraits, boites);
    // Le nom de la personne choisie passe avant les autres : on lui garde sa place (sans recouvrir un repère de maison).
    const elu = choisi && touches.find((x) => x.id === choisi);
    let haut = elu && elu.y - Math.max(elu.r + 2.5, 7) - 14;
    if (elu && !elu.b.visage) {
      c.font = `600 12.5px ${coul.police}`; const w = c.measureText(nomComplet(choisi)).width / 2 + 11, dy0 = Math.max(elu.r + 2.5, 7) + 14;
      const X = Math.max(w + 4, Math.min(G.l - w - 4, elu.x));
      haut = elu.y + ([-dy0, dy0, -dy0 - 22, dy0 + 22].find((dy) => !boites.some((b) => croise(b, [X - w, elu.y + dy - 12, X + w, elu.y + dy + 12]))) ?? -dy0);
      boites.push([X - w, haut - 13, X + w, haut + 13]);
    }
    dessinerVie(c, coul, proj, boites);
    G.noms = []; if (e >= 1) { dessinerAdresses(c, coul, proj, boites); boites.push(...G.commandes); if (avecNoms()) dessinerNoms(c, coul, boites); }
    Terres.dessiner(c, coul, e >= 1 ? boites : null); // les terres sous les gens, leurs noms là où il reste de la place
    window.Regions?.dessiner(c, coul, e >= 1 ? boites : null); // les régions de même
    window.selectionCarte?.(c, touches, G.disques);
    // Le survol et la personne choisie, par-dessus tout.
    for (const [id, fort] of [[G.survol, false], [choisi, true]]) {
      const q = id && touches.find((x) => x.id === id); if (!q) continue;
      c.beginPath(); c.arc(q.x, q.y, Math.max(q.r + 2.5, fort ? 7 : 5.5), 0, 7); c.strokeStyle = coul.carte; c.lineWidth = 4.5; c.stroke(); c.strokeStyle = fort ? coul.texte : coul.accent; c.lineWidth = fort ? 2.2 : 1.8; c.stroke();
      if (fort && !q.b.visage) etiquette(c, coul, q.x, haut, nomComplet(id));
    }
    if (!imageT && (G.liensMaison?.length || G.liste?.length || G.sillages.length)) dessinerTraits(t);
    if (G.vol) G.vol.pret?.();
  }
  // « À leur place » : les gros dessous, les petits par-dessus, chacun cerné du fond pour se lire. Plusieurs branches : des parts quand le point est assez grand.
  function dessinerPoints(c, coul, ved, efface, portraits) {
    const rond = (x, y, r, col, de = 0, a = 7) => { c.fillStyle = col; c.beginPath(); if (a - de < 6.28) c.moveTo(x, y); c.arc(x, y, r, de, a); c.fill(); };
    for (const { x, y, R, g } of [...G.disques].sort((a, b) => b.R - a.R)) {
      const al = ved && !g.gens.some((id) => ved.has(id)) ? efface : 1;
      if (modeCelebres()) { portraits.push({ id: g.portrait, x, y, r: R, b: G.apres.get(g.portrait), al }); continue; }
      c.globalAlpha = 1; rond(x, y, R + 1, coul.fond);
      c.globalAlpha = al * (g.connu ? 1 : 0.45); // tous placés d'après leur famille : plus pâle
      const parts = R >= 5 ? g.parts.filter((p) => p[1] >= g.n / 10) : g.parts.slice(0, 1), total = d3.sum(parts, (p) => p[1]);
      let de = -Math.PI / 2; for (const [col, k] of parts) { const a = de + (2 * Math.PI * k) / total; rond(x, y, R, col, de, a); de = a; }
    }
    c.globalAlpha = 1;
  }
  function etiquette(c, coul, x, y, mot) {
    c.font = `600 12.5px ${coul.police}`; const w = c.measureText(mot).width / 2 + 9, X = Math.max(w + 4, Math.min(G.l - w - 4, x));
    c.beginPath(); c.roundRect(X - w, y - 11, 2 * w, 22, 7); c.fillStyle = coul.texte; c.fill(); c.fillStyle = coul.carte; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mot, X, y + 0.5);
  }
  function dessinerVisages(c, coul, liste, boites) {
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const { id, x, y, r, b, al } of liste) {
      const p = P.get(id), im = p.photo ? portraitDe(id) : null; c.globalAlpha = al;
      c.save(); c.shadowColor = monde.sombre ? 'rgba(0,0,0,.55)' : 'rgba(16,18,20,.22)'; c.shadowBlur = 8 * G.dpr; c.shadowOffsetY = 2 * G.dpr; c.beginPath(); c.arc(x, y, r + 1.5, 0, 7); c.fillStyle = coul.carte; c.fill(); c.restore();
      if (im) { c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip(); c.drawImage(im, x - r, y - r, 2 * r, 2 * r); c.restore(); } else { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = b.c; c.globalAlpha = al * 0.16; c.fill(); c.globalAlpha = al; c.fillStyle = coul.texte; c.font = `600 ${Math.round(r * 0.74)}px ${coul.police}`; c.fillText(initialesDe(p), x, y + 0.5); }
      c.beginPath(); c.arc(x, y, r, 0, 7); c.strokeStyle = b.c; c.lineWidth = 2; if (!b.connu) c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]);
      boites.push([x - r - 2, y - r - 2, x + r + 2, y + r + 2]);
      if (monde.opt.blasons && avecNoms()) peindreEcu(c, ecuPeint(p.nom), x + r * 0.85, y + r * 0.45, Math.min(19, r * 1.3));
      if (b.g.visages && (avecNoms() || id === etat.choisi)) { // le nom d’abord, il ressort ; puis le prénom (la personne choisie garde le sien)
        const pre = (p.prenom || '').split(/ (?=\S)/)[0], nom = nomAffiche(p.nom);
        let yy = y + r + 9;
        const ecrire = (mot, gras, col, taille) => { c.font = `${gras ? 600 : 400} ${taille}px ${coul.police}`; let m = mot; while (m.length > 3 && c.measureText(m).width > 78) m = `${m.slice(0, -2)}…`; c.lineWidth = 3; c.strokeStyle = coul.fond; c.lineJoin = 'round'; c.strokeText(m, x, yy); c.fillStyle = col; c.fillText(m, x, yy); yy += 12; };
        c.font = `600 11px ${coul.police}`; for (const ligne1 of enLignes(c, nom || pre, 78)) ecrire(ligne1, true, coul.texte, 11); if (nom && pre) ecrire(pre, false, coul.doux, 10.5);
        boites.push([x - 40, y + r, x + 40, yy - 5]);
      }
    }
    c.globalAlpha = 1;
  }
  function enLignes(c, mot, max) { // « de Saint-Imaginaire » : coupé aux espaces et aux traits d'union
    if (c.measureText(mot).width <= max) return [mot];
    const bouts = mot.match(/[^ -]+[ -]?/g) || [mot], r = [''];
    for (const b of bouts) { if (r.at(-1) && c.measureText((r.at(-1) + b).trim()).width > max) r.push(''); r[r.length - 1] += b; }
    return r.slice(0, 3).map((x) => x.trim());
  }
  const IMG = new Map();
  function portraitDe(id) {
    let i = IMG.get(id); if (!i) { i = new Image(); i.onload = () => dessiner(); i.src = P.get(id).photo; IMG.set(id, i); }
    return i.complete && i.naturalWidth ? i : null;
  }
  const croise = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function dessinerNoms(c, coul, boites) { // chaque nuage se nomme : sa grande famille, puis son lieu
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; G.noms = [];
    const seuls = aPart(), marge = marges(); let reste = G.liste?.length > 40 ? (petit() ? 8 : 16) : petit() ? (seuls ? 14 : 26) : seuls ? 34 : 64; // des trajets à lire : moins de noms par-dessus ; des points seuls aussi
    const disques = seuls ? G.disques : G.disques.filter((d) => d.R > 7);
    const titres = Titres.actif(), parRang = seuls ? [...G.disques].sort((a, b) => b.g.n - a.g.n).slice(0, reste * 4) : titres ? [...G.disques].sort((a, b) => (a.g.titres?.rang ?? 99) - (b.g.titres?.rang ?? 99) || b.g.gens.length - a.g.gens.length) : G.disques; // les plus grands titres d'abord ; à leur place, les lieux les plus peuplés
    const boiteDe = (o, k) => [o.x - o.R * k, o.y - o.R * k, o.x + o.R * k, o.y + o.R * k];
    // À leur place, on ne nomme que les lieux d'au moins « seuil » personnes : un nom ne peut couvrir que des points plus petits que tous ceux qu'on nomme.
    const seuil = seuls ? Math.max(2, parRang[reste - 1]?.g.n || 0) : 0;
    for (const d of parRang) {
      if (!reste) break; const g = d.g, n = g.gens.length, t = point(g.tete);
      if (n < 2 && seau < 7 && G.total > 300 || seuls && (n < seuil || G.noms.some((o) => croise(o.boite, boiteDe(d, 1))))) continue; // à leur place, on ne nomme pas un point déjà couvert
      const [premier, second] = g.noms, noble = titres && !g.visages && g.titres?.mots, familles = noble ? g.noms.slice(0, 2).filter((x, i) => !i || x[2] < 99).map((x) => nomAffiche(x[0])).join(', ') : '', fort = noble ? noble[0] : !premier ? '' : second && second[1] > premier[1] * 0.55 && n > 8 ? `${nomAffiche(premier[0])} · ${nomAffiche(second[0])}` : nomAffiche(premier[0]);
      const ville = t.precision === 'adresse' ? t.nom.split(',')[0] : t.nom.replace(/ \(.*\)$/, ''), sous = `${ville}${g.lieux.length > 1 ? ` et ${g.lieux.length - 1} ${g.lieux.length > 2 ? 'lieux' : 'lieu'}` : ''} · ${nombre(n)}`;
      const taille = Math.min(seuls ? (petit() ? 12.5 : 14) : 99, Math.round(noble ? Math.max(12.5, (petit() ? 15.5 : 18) - g.titres.rang * 0.6) : Math.max(11.5, Math.min(petit() ? 14.5 : 17, 9 + 1.45 * Math.log2(n))))), deux = !g.visages;
      const grand = noble ? `italic 600 ${taille + 1}px ${coul.titrePolice}` : `600 ${taille}px ${coul.police}`; c.font = grand; const w1 = deux && fort ? c.measureText(fort).width : 0; c.font = `500 11px ${coul.police}`; const w2 = c.measureText(sous).width; c.font = `500 12.5px ${coul.police}`; const w3 = familles ? c.measureText(familles).width : 0;
      // en entier ; sinon, pour un gros nuage, le titre ou le nom seul, qui trouve sa place entre les autres
      const R = g.visages ? g.R - 4 : d.R, ecuG = monde.opt.blasons && deux && premier && ecuPeint(premier[0]), margeEcu = ecuG ? 22 : 0;
      for (const court of deux && fort && d.R > 18 ? [false, true] : [false]) {
      const w = ((court ? w1 : Math.max(w1, w2, w3)) + margeEcu) / 2 + 4, H = court ? Math.max(margeEcu, taille + 4) : (deux && fort ? taille + 3 : 0) + (familles ? 15 : 0) + 14;
      const places = g.visages ? [[d.x, d.y - R - H / 2 - 6], [d.x, d.y + R + H / 2 + 14]] : [[d.x, d.y + R + H / 2 + 2], [d.x, d.y - R - H / 2 - 2], [d.x + R + w + 4, d.y], [d.x - R - w - 4, d.y]];
      // de biais aussi ; d'abord là où aucun point n'est couvert
      if (!g.visages) for (const [sx, sy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) places.push([d.x + sx * (R * 0.6 + w), d.y + sy * (R * 0.7 + H / 2)]);
      let pose = false;
      for (let [x, y, net] of [...places.map(([x, y]) => [x, y, true]), ...places]) {
        const b = [x - w, y - H / 2, x + w, y + H / 2];
        if (b[0] < 4 || b[2] > G.l - 4 || b[1] < marge.top - 22 || b[3] > G.h - (petit() ? marge.bottom - 30 : 40)) continue;
        // un grand nom peut passer sur les petits points, jamais sur un nuage qui compte autant
        if (boites.some((o) => croise(o, b)) || disques.some((o) => o !== d && (seuls ? net || o.g.n >= Math.min(seuil, n / 4) : net || (o.R > 9 && o.g.gens.length > n * 0.25)) && croise(boiteDe(o, seuls ? 1 : 0.85), b))) continue;
        boites.push(b); G.noms.push({ boite: b, g, ecu: ecuG && premier[0] }); reste--; pose = true;
        if (ecuG) { peindreEcu(c, ecuG, b[0] + 13, y, 19); x += margeEcu / 2; }
        c.strokeStyle = coul.fond;
        if (deux && fort) { c.font = grand; c.lineWidth = 4; c.strokeText(fort, x, b[1] + taille / 2 + 1); c.fillStyle = noble ? coul.titre : coul.texte; c.fillText(fort, x, b[1] + taille / 2 + 1); }
        if (familles && !court) { c.font = `500 12.5px ${coul.police}`; c.lineWidth = 3.5; c.strokeText(familles, x, b[3] - 21); c.fillStyle = coul.texte; c.fillText(familles, x, b[3] - 21); }
        if (!court) { c.font = `500 11px ${coul.police}`; c.lineWidth = 3.5; c.strokeText(sous, x, b[3] - 7); c.fillStyle = coul.doux; c.fillText(sous, x, b[3] - 7); }
        break;
      }
      if (pose) break;
      }
    }
  }
  function dessinerAdresses(c, coul, proj, boites) { // de près, les adresses connues, avec leur année
    G.adresses = []; if (seau < 12.5) return;
    const s = montres(), ok = retenu(), par = d3.group(G.donnees.residences.filter((r) => s.has(r.personne) && (!ok || ok(r.personne)) && (G.an == null || +String(r.date || '').slice(0, 4) <= G.an) && ['adresse', 'lieu-dit'].includes(point(r.id)?.precision)), (r) => r.id);
    c.textBaseline = 'middle'; c.textAlign = 'left';
    for (const [id, l] of par) {
      const q = point(id), p = proj(q.lon, q.lat); if (p.x < -40 || p.x > G.l + 40 || p.y < 0 || p.y > G.h) continue;
      const ans = [...new Set(l.map((r) => String(r.date || '').slice(0, 4)).filter(Boolean))].sort(), mot = `${q.nom.split(',')[0]}${ans.length ? ` · ${ans.join(', ')}` : ''}`;
      c.font = `500 11.5px ${coul.police}`; const w = c.measureText(mot).width, b = [p.x - 8, p.y - 11, p.x + w + 18, p.y + 11];
      const libre = !boites.some((o) => croise(o, b));
      c.beginPath(); c.roundRect(p.x - 4.5, p.y - 4.5, 9, 9, 2.5); c.fillStyle = coul.texte; c.fill(); c.lineWidth = 2; c.strokeStyle = coul.carte; c.stroke();
      if (libre) { c.lineWidth = 3.5; c.strokeStyle = coul.fond; c.lineJoin = 'round'; c.strokeText(mot, p.x + 10, p.y); c.fillStyle = coul.texte; c.fillText(mot, p.x + 10, p.y); boites.push(b); }
      G.adresses.push({ id, boite: libre ? b : [p.x - 8, p.y - 8, p.x + 8, p.y + 8], gens: l.map((r) => r.personne) });
    }
  }

  /* ---------- Les trajets ---------- */

  function courbe(a, b) { // une courbe douce, toujours bombée du même côté par rapport au sens du voyage
    const dx = b.x - a.x, dy = b.y - a.y, k = 0.16; return { a, b, c: { x: (a.x + b.x) / 2 + dy * k, y: (a.y + b.y) / 2 - dx * k } };
  }
  const bezier = (q, t) => ({ x: (1 - t) ** 2 * q.a.x + 2 * (1 - t) * t * q.c.x + t * t * q.b.x, y: (1 - t) ** 2 * q.a.y + 2 * (1 - t) * t * q.c.y + t * t * q.b.y });
  function fil(c, q) { c.moveTo(q.a.x, q.a.y); c.quadraticCurveTo(q.c.x, q.c.y, q.b.x, q.b.y); }
  // Les fils à montrer : des parents vers l'enfant, pour les ancêtres de la personne choisie, ou dans une famille.
  function trajets() {
    const r = new Map(), s = montres(), ok = retenu(), ajouter = (de1, vers, id, poids) => { const a = lieuDe(de1, null), b = lieuDe(vers, null); if (!a || !b || a === b) return; const k = `${a}>${b}`, x = r.get(k); if (x) { x.n++; x.poids = Math.max(x.poids, poids); } else r.set(k, { a, b, id, n: 1, poids, deduit: !G.vies.has(de1) || !G.vies.has(vers) }); };
    if (etat.choisi && G.trajets === 'ancetres') { const A = ancetres(etat.choisi); for (const [id, g] of A) if (s.has(id) && (!ok || ok(id))) for (const q of P.get(id).parents) if (A.has(q) && s.has(q) && (!ok || ok(q)) && (G.an == null || yDe(P.get(id)) <= G.an)) ajouter(q, id, q, Math.max(0.28, 1 - g * 0.11)); }
    else if (etat.nom) { for (const id of s) if (ok(id) && (G.an == null || yDe(P.get(id)) <= G.an)) for (const q of P.get(id).parents) if (s.has(q) && ok(q)) ajouter(q, id, id, 0.8); }
    return [...r.values()];
  }
  // Quand une maison est choisie ou survolée : traits fins vers les lieux des personnes liées actuellement montrées, dans la couleur de leur branche.
  function liensDeMaison() {
    const c = window.Maisons?.active?.();
    if (!c || c.lat == null || etat.vue !== 'carte' || G.trajets === 'aucun' || !G.vies) return [];
    const s = montres(), ok = retenu(), par = new Map();
    for (const x of c.personnes || []) {
      if (!P.has(x.id) || !s.has(x.id) || (ok && !ok(x.id))) continue;
      const l = lieuDe(x.id); if (!l) continue;
      const q = point(l); if (!q || kmEntre(q.lat, q.lon, c.lat, c.lon) <= 0.5) continue;
      const tirete = x.lien === 'propriétaire' || x.lien === 'seigneurie' || !G.vies.has(x.id), col = couleurDe(x.id), cle = `${l}|${col}|${tirete ? 1 : 0}`;
      const prev = par.get(cle);
      if (prev) prev.n++; else par.set(cle, { deLon: c.lon, deLat: c.lat, lon: q.lon, lat: q.lat, id: x.id, col, n: 1, tirete });
    }
    return [...par.values()];
  }
  function preparerVie() {
    const id = etat.choisi; G.cheminVie = []; G.attachesVie = [];
    if (!id || G.trajets === 'aucun' || !G.vies) return;
    const e = G.vies.get(id), maisons = window.Maisons?.de?.(id) || [];
    if (!e?.length && !maisons.length) return;
    const { chemin, attaches } = etapesAvecMaisons(e, maisons, point, G.an);
    G.cheminVie = chemin.filter((x, i) => i === 0 || kmEntre(x.lat, x.lon, chemin[i - 1].lat, chemin[i - 1].lon) > 0.1 || x.k === 'deces');
    G.attachesVie = attaches;
  }
  const vivant = () => !CALME.matches && etat.vue === 'carte' && !G.vol && (G.liste?.length || G.sillages.length);
  function preparerTraits() {
    G.vedettes = !etat.choisi || !G.vies || G.trajets === 'aucun' ? null : G.trajets === 'ancetres' ? ancetres(etat.choisi) : new Set([etat.choisi]);
    G.liste = G.map && G.vies ? trajets() : [];
    G.liensMaison = G.map && G.vies ? liensDeMaison() : [];
    preparerVie();
    dessinerTraits(performance.now()); if (vivant() && !imageT) imageT = requestAnimationFrame(couler); legender();
  }
  function majMaisons() {
    G.liensMaison = G.map && G.vies ? liensDeMaison() : [];
    dessinerTraits(performance.now()); legender();
  }
  function couler(t) { imageT = 0; dessinerTraits(t); if (vivant() && !document.hidden) imageT = requestAnimationFrame(couler); }
  function dessinerTraits(t) {
    if (!G.map || !G.l) return; const c = cT, coul = couleurs(), proj = projeter(), P2 = (id) => { const q = point(id); return proj(q.lon, q.lat); };
    c.setTransform(G.dpr, 0, 0, G.dpr, 0, 0); c.clearRect(0, 0, G.l, G.h); c.lineCap = 'round';
    for (const m of G.liensMaison || []) {
      const q = courbe(proj(m.deLon, m.deLat), proj(m.lon, m.lat)), w = Math.min(2.6, 1.3 + Math.log2(m.n) * 0.5);
      c.beginPath(); fil(c, q); c.strokeStyle = coul.fond; c.lineWidth = w + 2.4; c.globalAlpha = 0.72; c.stroke();
      c.strokeStyle = m.col; c.lineWidth = w; c.globalAlpha = 0.78; if (m.tirete) c.setLineDash([4, 4]); c.stroke(); c.setLineDash([]);
    }
    for (const f of G.liste || []) {
      const q = courbe(P2(f.a), P2(f.b)), col = couleurDe(f.id), w = Math.min(4, 1.2 + Math.log2(f.n) * 0.7);
      c.beginPath(); fil(c, q); c.strokeStyle = coul.fond; c.lineWidth = w + 2.5; c.globalAlpha = 0.7 * f.poids; c.stroke(); c.strokeStyle = col; c.lineWidth = w; c.globalAlpha = 0.62 * f.poids; if (f.deduit) c.setLineDash([3, 4]); c.stroke(); c.setLineDash([]);
      // un éclat qui file des parents vers l'enfant
      if (!CALME.matches) { const L = Math.hypot(q.b.x - q.a.x, q.b.y - q.a.y) || 1; c.setLineDash([Math.min(16, L * 0.2), L * 2 + 40]); c.lineDashOffset = -((t * 0.06 + (f.a.length * 37 + f.b.length * 91 + f.n * 13)) % (L + 40)); c.beginPath(); fil(c, q); c.lineWidth = w + 0.4; c.globalAlpha = f.poids; c.stroke(); c.setLineDash([]); c.lineDashOffset = 0; }
    }
    // Pendant que le temps passe : la trace de ceux qui viennent de partir ailleurs.
    G.sillages = G.sillages.filter((s) => t - s.t < 1500);
    for (const s of G.sillages) {
      const q = courbe(P2(s.a), P2(s.b)), x = Math.max(0, (t - s.t) / 1500), u = Math.min(1, x * 1.7), queue = Math.max(0, u - 0.35);
      c.beginPath(); for (let i = 0; i <= 14; i++) { const p = bezier(q, queue + (u - queue) * (i / 14)); i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); }
      c.strokeStyle = s.c; c.lineWidth = 1.6; c.globalAlpha = 0.75 * (1 - x); c.stroke();
    }
    c.globalAlpha = 1;
  }
  function dessinerVie(c, coul, proj, prises) { // le chemin d'une vie : naissance, mariage, maisons, décès
    const id = etat.choisi, etapes = G.cheminVie || [], attaches = G.attachesVie || [];
    if (!id || G.trajets === 'aucun' || (!etapes.length && !attaches.length)) return;
    const col = couleurDe(id), pts = etapes.map((x) => proj(x.lon, x.lat));
    const ancreId = lieuDe(id, null), ancrePt = pts[0] || (ancreId ? proj(point(ancreId).lon, point(ancreId).lat) : null);
    c.lineCap = 'round';
    if (ancrePt && attaches.length) {
      for (const a of attaches) {
        const p = proj(a.lon, a.lat), q = courbe(ancrePt, p);
        c.beginPath(); fil(c, q); c.strokeStyle = coul.carte; c.lineWidth = 4.5; c.stroke();
        c.strokeStyle = coul.texte; c.lineWidth = 1.6; if (a.tirete) c.setLineDash([4, 4]); c.globalAlpha = a.tirete ? 0.72 : 0.85; c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      }
    }
    for (let i = 1; i < etapes.length; i++) if (kmEntre(etapes[i].lat, etapes[i].lon, etapes[i - 1].lat, etapes[i - 1].lon) > 0.1) {
      const q = courbe(pts[i - 1], pts[i]); c.beginPath(); fil(c, q); c.strokeStyle = coul.carte; c.lineWidth = 5.5; c.stroke(); c.strokeStyle = coul.texte; c.lineWidth = 2; c.stroke();
      const m = bezier(q, 0.55), n = bezier(q, 0.6), an = Math.atan2(n.y - m.y, n.x - m.x); // la pointe dit le sens
      c.beginPath(); c.moveTo(m.x + Math.cos(an) * 6, m.y + Math.sin(an) * 6); c.lineTo(m.x + Math.cos(an + 2.5) * 6, m.y + Math.sin(an + 2.5) * 6); c.lineTo(m.x + Math.cos(an - 2.5) * 6, m.y + Math.sin(an - 2.5) * 6); c.closePath(); c.fillStyle = coul.texte; c.fill();
    }
    const MOTS = { naissance: 'Naissance', mariage: 'Mariage', residence: 'Adresse', deces: 'Décès', habite: 'Habitait', 'propriétaire': 'Propriétaire', seigneurie: 'Seigneur' };
    const poserEtiquette = (p, mot, creux = false) => {
      c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fillStyle = creux ? coul.carte : col; c.fill(); c.lineWidth = 2; c.strokeStyle = creux ? col : coul.carte; c.stroke();
      c.font = `500 11.5px ${coul.police}`; const w = c.measureText(mot).width / 2 + 8, x0 = Math.max(w + 4, Math.min(G.l - w - 4, p.x));
      const places = [[x0, p.y + 26], [x0, p.y - 26], [x0, p.y + 44], [x0, p.y - 44], [p.x + w + 22, p.y], [p.x - w - 22, p.y], [x0, p.y + 62], [x0, p.y - 62]];
      const [x, y] = places.find(([qx, qy]) => qx - w >= 4 && qx + w <= G.l - 4 && qy - 10 >= 4 && qy + 10 <= G.h - 4 && !prises.some((b) => croise(b, [qx - w, qy - 10, qx + w, qy + 10]))) || [x0, p.y + 26];
      prises.push([x - w, y - 9, x + w, y + 9]); c.beginPath(); c.roundRect(x - w, y - 9, 2 * w, 18, 6); c.fillStyle = coul.carte; c.fill(); c.lineWidth = 1; c.strokeStyle = coul.texte; c.globalAlpha = 0.25; c.stroke(); c.globalAlpha = 1; c.fillStyle = coul.texte; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(mot, x, y + 0.5);
    };
    const par = d3.group(etapes.map((x, i) => ({ ...x, p: pts[i], cle: `${x.lat.toFixed(3)},${x.lon.toFixed(3)}` })), (x) => x.cle);
    for (const p of pts) prises.push([p.x - 7, p.y - 7, p.x + 7, p.y + 7]);
    for (const a of attaches) { const p = proj(a.lon, a.lat); prises.push([p.x - 7, p.y - 7, p.x + 7, p.y + 7]); }
    for (const l of par.values()) {
      const p = l[0].p, m = l.find((x) => x.maison)?.maison;
      const base = l.map((x) => `${x.maison && x.k === 'residence' ? 'Habitait' : MOTS[x.k]}${x.date ? ` ${x.date}` : ''}`).filter((x, i, a) => a.indexOf(x) === i).join(' · ');
      poserEtiquette(p, m ? `${base} · ${Maisons.court(m.nom)}` : base);
    }
    for (const a of attaches) {
      const p = proj(a.lon, a.lat), mot = `${MOTS[a.lien] || maj(a.lien)}${a.date ? ` ${a.date}` : ''} · ${Maisons.court(a.maison.nom)}`;
      poserEtiquette(p, mot, a.tirete);
    }
  }

  /* ---------- Toucher la carte ---------- */

  function viser({ x, y }, doigt) {
    const dans = ([a, b, d, e]) => x >= a && x <= d && y >= b && y <= e, marge = doigt ? 10 : 3;
    const a = G.adresses.find((q) => dans(q.boite)); if (a) return { adresse: a };
    if (aPart()) { // le centre le plus proche l'emporte : un petit point sur un gros reste atteignable
      let o = null, d = Infinity; for (const q of G.disques) { const e = Math.hypot(q.x - x, q.y - y); if (e < d && e < (doigt ? Math.max(q.R, 16) : q.R + 3)) { d = e; o = q; } }
      if (o) return { groupe: o.g };
    }
    let id = null, d = Infinity; for (const q of aPart() ? [] : G.touches) { const e = Math.hypot(q.x - x, q.y - y) - q.r; if (e < marge && e < d) { d = e; id = q; } }
    if (id) return { id: id.id, q: id };
    const n = G.noms.find((q) => dans(q.boite)); if (n) return { groupe: n.g, ecu: x < n.boite[0] + 23 && n.ecu };
    const o = !aPart() && G.disques.find((q) => Math.hypot(q.x - x, q.y - y) < Math.max(q.R, doigt ? 14 : 8)); if (o) return { groupe: o.g };
    const r = window.Regions?.sous(G.map.unproject([x, y])) ?? null; return r === null ? null : { region: r }; // là où il n'y a personne sous le doigt : la région
  }
  const nomDuGroupe = (g) => { const t = point(g.tete); return `${t.nom}${g.lieux.length > 1 ? ` et ${g.lieux.length - 1} ${g.lieux.length > 2 ? 'lieux voisins' : 'lieu voisin'}` : ''}`; };
  function bulleGroupe(g) { return `<b>${html(nomDuGroupe(g))}</b><br>${g.titres ? `<span>${g.titres.mots.map(html).join(', ')}</span><br>` : ''}<span>${pluriel(g.gens.length, 'personne')}</span>${g.noms.length ? `<br><span>${g.noms.slice(0, 4).map(([n, k]) => `${html(nomAffiche(n))} ${k}`).join(', ')}${g.noms.length > 4 ? ' …' : ''}</span>` : ''}`; }
  function motDeduit(id) {
    const d = !G.vies.has(id) && G.deduits.get(id); if (!d) return '';
    return `Placé ici d’après sa famille : ${nomComplet(d.source)}`;
  }
  function survoler(e) {
    if (e.originalEvent.target.closest('.maison-r') || e.originalEvent.pointerType === 'touch' || TACTILE.matches) return;
    const v = viser(e.point), b = $('#bulle2'); G.map.getCanvas().style.cursor = v ? 'pointer' : '';
    const id = v?.id || (aPart() && v?.groupe?.gens[0]) || null; if (id !== G.survol) { G.survol = id; demander(); }
    if (!v) { if (!Terres.survoler(e, b)) { b.hidden = true; G.bulleCle = ''; } return; }
    const q = v.q, nom = v.ecu || (monde.opt.blasons && avecNoms() && q?.b.visage && Math.hypot(e.point.x - q.x - q.r * 0.85, e.point.y - q.y - q.r * 0.45) < Math.min(9.5, q.r * 0.65) && P.get(id).nom);
    const armes = nom && armesDe(nom).length, cle = armes ? `ecu:${nom}` : v.id || v.groupe?.tete || v.adresse?.id || `region-${v.region}-${Regions.compte(v.region).n}`;
    if (G.bulleCle !== cle || b.hidden) { G.bulleCle = cle; b.innerHTML = armes ? bulleArmes(nom) : v.id ? `${bullePersonne(id)}${motDeduit(id) ? `<br><span class="deduit">${html(motDeduit(id))}</span>` : ''}` : v.groupe ? bulleGroupe(v.groupe) : v.region != null ? Regions.bulle(v.region) : `<b>${html(point(v.adresse.id).nom)}</b><br><span>${pluriel(v.adresse.gens.length, 'personne')}</span>`; }
    b.hidden = false; const r = section.getBoundingClientRect(), X = r.left + e.point.x, Y = r.top + e.point.y;
    b.style.transform = `translate(${Math.max(8, X + 16 + b.offsetWidth > innerWidth - 8 ? X - 16 - b.offsetWidth : X + 16)}px,${Math.max(8, Math.min(Y + 14, innerHeight - b.offsetHeight - 8))}px)`;
  }
  function cliquer(e) {
    if (e.originalEvent.target.closest('.maison-r')) return;
    const doigt = e.originalEvent.pointerType === 'touch' || TACTILE.matches, v = viser(e.point, doigt); $('#bulle2').hidden = true;
    if (!v && Terres.cliquer(e)) return;
    Terres.fermer();
    if (Maisons.choisi()) Maisons.reculer();
    if (!v) { if (G.lieu) { G.lieu = null; colonneEnPlace(); ecrire(); } else eteindre(); return; }
    if (v.adresse) { ouvrirLieu([v.adresse.id], v.adresse.gens); return; }
    if (v.region != null) { ouvrirRegion(v.region); return; }
    // De loin, un point est trop petit pour désigner quelqu'un : on ouvre son lieu.
    if (v.id && (v.q.r >= (doigt ? 7 : 2.9) || v.q.b.g?.gens.length === 1)) { choisirIci(v.id); return; }
    const g = v.groupe || v.q.b.g;
    ouvrirLieu(g.lieux);
    if (g.lieux.length > 1) cadrer(g.lieux, { zMax: Math.min(13, G.map.getZoom() + 3.5) });
    else if (G.map.getZoom() < 7.5) G.map.easeTo({ center: [g.lon, g.lat], zoom: Math.min(9, G.map.getZoom() + 2.2), duration: CALME.matches ? 0 : 800, padding: marges() });
  }
  const ouvrirRegion = (i) => ouvrirLieu(Regions.lieux(i), null, Regions.nom(i)); // ses personnes, comme pour un lieu
  function ouvrirLieu(lieux, gens = null, region = null) { G.lieu = { lieux, gens, region }; if (etat.choisi || etat.nom) { etat.choisi = etat.nom = null; eclairer(); } colonneEnPlace(); boutons(); ecrire(); if (petit()) volet(true); }
  function colonneEnPlace() { remplir(); contenu.scrollTop = 0; }
  function choisirIci(id, vers = true) {
    if (!P.has(id)) return;
    G.lieu = null; etat.choisi = id; etat.nom = null; eclairer(); remplir(); boutons(); ecrire(); if (petit()) volet(false); preparerTraits(); demander();
    if (vers) montrerPersonne(id);
  }
  function montrerPersonne(id) { // on ne bouge la carte que si la personne n'est pas visible et lisible
    if (!G.map || !aSurCarte(id)) return;
    const pts = [...new Set([...(G.vies.get(id) || []).map((e) => e.id), lieuDe(id, null)].filter(Boolean))].map(point).filter(Boolean);
    for (const { c } of window.Maisons?.de?.(id) || []) if (c.lat != null) pts.push({ lat: c.lat, lon: c.lon });
    if (!pts.length) return;
    const m = marges(), vus = pts.every((q) => { const p = G.map.project([q.lon, q.lat]); return p.x > 20 && p.x < G.l - 20 && p.y > 80 && p.y < G.h - m.bottom; });
    if (pts.length > 1) {
      const ps = pts.map((q) => G.map.project([q.lon, q.lat])), etendue = Math.max(d3.max(ps, (p) => p.x) - d3.min(ps, (p) => p.x), d3.max(ps, (p) => p.y) - d3.min(ps, (p) => p.y));
      if (!vus || etendue < 180) G.map.fitBounds([[d3.min(pts, (q) => q.lon), d3.min(pts, (q) => q.lat)], [d3.max(pts, (q) => q.lon), d3.max(pts, (q) => q.lat)]], { padding: m, maxZoom: 9, duration: CALME.matches ? 0 : 900, essential: true });
      return;
    }
    const q = pts[0]; if (!vus || G.map.getZoom() < 7) G.map.flyTo({ center: [q.lon, q.lat], zoom: Math.max(8, Math.min(11, G.map.getZoom())), padding: m, duration: CALME.matches ? 0 : 1400, essential: true });
  }

  // Sa naissance, sinon son mariage, sa demeure, sa mort ; à défaut, le lieu deviné ou sa maison de famille.
  function sonLieu(id) { const x = G.vies && lieuDe(id, null); return x ? point(x) : window.Maisons?.de?.(id)?.find(({ c }) => c.lat != null)?.c || null; }
  function situer(id) {
    const q = G.map && sonLieu(id); if (!q) return;
    // Le cercle se pose sur son point, qui s'écarte du lieu quand d'autres le partagent.
    G.map.once('moveend', () => setTimeout(() => { if (etat.vue !== 'carte' || etat.choisi !== id) return; const p = G.touches.find((t) => t.id === id) || G.map.project([q.lon, q.lat]), r = section.getBoundingClientRect(); eclat(r.left + p.x, r.top + p.y); }, 350));
    G.map.flyTo({ center: [q.lon, q.lat], zoom: Math.max(G.map.getZoom(), ['adresse', 'lieu-dit'].includes(q.precision) ? 13.5 : 11), padding: marges(), duration: CALME.matches ? 0 : 1400, essential: true });
  }

  /* ---------- La colonne ---------- */

  const annee1 = (e) => e.date || String(Math.round(e.an / 10) * 10);
  function sousLigne(id, lieux) { // pourquoi cette personne est là
    const e = (G.vies.get(id) || []).filter((x) => lieux.has(x.id)), p = P.get(id), f = p.sexe === 'F';
    if (e.length) return e.slice(0, 2).map((x) => ({ naissance: `${f ? 'née' : 'né'} ici`, mariage: `${f ? 'mariée' : 'marié'} ici`, residence: 'habitait ici', deces: `${f ? 'morte' : 'mort'} ici` })[x.k] + (x.date ? ` en ${html(x.date)}` : '')).join(', ');
    const d = G.deduits.get(id), ans = /\d/.test(annees(p)) ? annees(p) : ''; return d ? `d’après sa famille${ans ? `, ${html(ans)}` : ''}` : html(ans);
  }
  function colonneLieu() {
    const lieux = new Set(G.lieu.lieux), s = montres(), ok = retenu();
    const tous = [...s].filter((id) => !ok || ok(id)), gens = G.lieu.gens || tous.filter((id) => lieux.has(lieuDe(id)));
    // Placés ailleurs, mais mariés, installés ou morts ici.
    const passes = G.lieu.gens || G.an != null ? [] : tous.filter((id) => !lieux.has(lieuDe(id)) && G.vies.get(id)?.some((e) => lieux.has(e.id)));
    const reg = G.lieu.region, tete = reg ? { nom: reg, departement: reg, pays: 'France' } : G.lieu.lieux.map(point).filter(Boolean)[0]; if (!tete) return colonneEnsemble();
    const familles = d3.groups(gens.map((id) => P.get(id)).sort((a, b) => G.vies.has(b.id) - G.vies.has(a.id) || yDe(a) - yDe(b)), /* le lieu connu d'abord */ (p) => (p.nom ? chefDe(p.nom) : '')).sort((a, b) => b[1].length - a[1].length);
    const doutes = Object.entries(G.donnees.lieux).filter(([, v]) => lieux.has(v.id) && v.incertain);
    const precision = { adresse: 'À l’adresse', 'lieu-dit': 'Au lieu-dit', commune: 'Au centre de la commune', region: 'Région seulement : position approchée' }[tete.precision];
    let montre = 0; const LIMITE = 120;
    const ou = [tete.departement !== tete.nom ? tete.departement : '', tete.pays !== 'France' && tete.pays !== tete.nom ? tete.pays : ''].filter(Boolean).map(html).join(', '), ici = new Set(gens.map((id) => lieuDe(id))).size, voisins = reg ? `Région de France, ${pluriel(ici, 'lieu').replace('lieus', 'lieux')}` : lieux.size > 1 ? `avec ${lieux.size - 1} ${lieux.size > 2 ? 'lieux voisins' : 'lieu voisin'}` : '';
    return `${retour()}<div class="chapeau"><h2>${html(tete.nom)}</h2><p>${maj([ou, voisins].filter(Boolean).join(', '))}</p><p>${pluriel(gens.length, 'personne')}${lieux.size === 1 && !reg ? `<br><span class="precision">${precision}</span>` : ''}</p></div>
      ${doutes.length && lieux.size === 1 ? `<p class="avert">Lieu à confirmer : ${doutes.slice(0, 2).map(([t, v]) => `« ${html(t)} », ${html(v.incertain.replace(/^./, (x) => x.toLowerCase()))}`).join(' ; ')}.</p>` : ''}
      ${familles.map(([nom, l]) => { if (montre >= LIMITE) return ''; const v = l.slice(0, LIMITE - montre); montre += v.length; return `<h3>${nom ? html(nomAffiche(nom)) : 'Nom inconnu'} <span>${l.length}</span></h3>${v.map((p) => ligne(p.id, sousLigne(p.id, lieux))).join('')}`; }).join('')}
      ${gens.length > montre ? `<p class="note">Et ${nombre(gens.length - montre)} autres. Cherchez un nom ou approchez-vous.</p>` : ''}
      ${passes.length ? `<details><summary>${passes.length > 1 ? `${nombre(passes.length)} autres y sont passés` : 'Une autre personne y est passée'}</summary>${passes.slice(0, LIMITE).map((id) => ligne(id, sousLigne(id, lieux))).join('')}</details>` : ''}`;
  }
  function compter() {
    const s = montres(), ok = retenu(), lieux = new Set(); let places = 0, connus = 0, rien = 0;
    for (const id of s) { if (ok && !ok(id)) continue; const x = lieuDe(id); if (x) { places++; lieux.add(x); if (G.vies.has(id)) connus++; } else if (!G.vies.has(id) && !G.deduits.has(id)) rien++; }
    return { places, connus, rien, lieux };
  }
  const phraseCompte = (places, lieux) => `<b>${pluriel(places, 'personne')}</b>${G.an == null ? '' : ` en vie en ${G.an}, dans`}${G.an == null ? ' en' : ''} ${pluriel(lieux.size, 'lieu').replace('lieus', 'lieux')}.`;
  function colonneEnsemble() {
    const { places, rien, lieux } = compter();
    const aSituer = [...G.aSituer].sort((a, b) => b[1] - a[1]);
    return `<div class="chapeau"><h2>Sur la carte</h2><p id="compte">${phraseCompte(places, lieux)}</p></div>
      
      <div id="ici"></div>
      ${rien ? `<p class="note">${rien > 1 ? `${nombre(rien)} personnes n’ont aucun lieu connu, ni chez leurs proches.` : 'Une personne n’a aucun lieu connu, ni chez ses proches.'}</p>` : ''}
      ${aSituer.length ? `<details><summary>${pluriel(aSituer.length, 'lieu').replace('lieus', 'lieux')} à situer</summary><ul class="a-situer">${aSituer.map(([t, n]) => `<li>${html(t)} <small>${n}</small></li>`).join('')}</ul></details>` : ''}
      ${G.sansFond ? '<p class="note">Contours des régions françaises. Pour le fond détaillé hors-ligne (rues et reliefs), exécutez <code>scripts/cartes.sh</code>.</p>' : ''}`;
  }
  function majVue() { // les familles et les lieux de ce qu'on voit
    legender(); const z = $('#ici'); if (!z || !G.map) return;
    const noms = new Map(), lieux = [], rangs = new Map(), gensDe = new Map();
    for (const d of G.disques) { if (d.x < 0 || d.x > G.l || d.y < 0 || d.y > G.h) continue; for (const [n, k, r = 99] of d.g.noms) { noms.set(n, (noms.get(n) || 0) + k); if (r < (rangs.get(n) ?? 99)) rangs.set(n, r); } lieux.push(d.g);
      if (Titres.actif()) for (const id of d.g.gens) { const x = P.get(id).nom; if (x) (gensDe.get(chefDe(x)) || gensDe.set(chefDe(x), []).get(chefDe(x))).push(id); } }
    const titre = (n) => Titres.grands(gensDe.get(n) || [], 1)?.mots[0];
    const tri = [...noms].sort((a, b) => (rangs.get(a[0]) ?? 99) - (rangs.get(b[0]) ?? 99) || b[1] - a[1]).slice(0, Titres.actif() ? 20 : 14);
    z.innerHTML = `${tri.length ? `<h3>Les familles, dans cette vue</h3><div class="nuage">${tri.map(([n, k]) => `<button type="button" data-nom="${html(n)}">${monde.opt.blasons ? ecu(n, 'petit') : ''}${html(nomAffiche(n))} ${titre(n) ? `<small class="titre-mot">${html(titre(n))}</small>` : `<small>${k}</small>`}</button>`).join('')}</div>` : '<p class="note">Personne dans cette vue.</p>'}${lieux.length ? `<h3>Les lieux les plus peuplés ici</h3><div class="lieux-ici">${lieux.sort((a, b) => b.gens.length - a.gens.length).slice(0, 6).map((g) => `<button type="button" data-points="${html(g.lieux.join(' '))}"><span>${html(nomDuGroupe(g))}</span><small>${nombre(g.gens.length)}</small></button>`).join('')}</div>` : ''}`;
  }
  function blocPersonne(id) { // dans la fiche : où l'on a vécu, et les trajets à montrer
    const e = G.vies.get(id), d = G.deduits.get(id), p = P.get(id), f = p.sexe === 'F';
    const MOTS = { naissance: f ? 'Née à' : 'Né à', mariage: f ? 'Mariée à' : 'Marié à', residence: 'Habitait', deces: f ? 'Morte à' : 'Mort à' };
    const etapes = (e || []).map((x) => `<li><button type="button" data-etape="${html(x.id)}"><small>${html(annee1(x))}</small><span>${MOTS[x.k]} ${html(point(x.id).nom)}</span></button></li>`).join('');
    const quoi = e ? `<ol class="etapes">${etapes}</ol>` : d ? `<p class="note">Aucun lieu noté pour ${f ? 'elle' : 'lui'}. ${f ? 'Placée' : 'Placé'} à ${html(point(d.id).nom)} d’après <button type="button" class="cestmoi en-ligne" data-id="${d.source}">${html(nomComplet(d.source))}</button>.</p>` : '<p class="note">Aucun lieu connu, ni chez ses proches.</p>';
    return `<div class="sur-carte"><h3>Sur la carte</h3>${quoi}${e || d ? `<div class="groupe trajets" role="group" aria-label="Trajets montrés">${[['vie', 'Sa vie'], ['ancetres', 'Ses ancêtres'], ['aucun', 'Aucun trajet']].map(([k, t]) => `<button type="button" data-trajets="${k}" aria-pressed="${G.trajets === k}">${t}</button>`).join('')}</div>` : ''}</div>`;
  }
  function completerColonne() { // app.js a écrit la colonne : on y ajoute ce qui est propre à la carte
    if (!G.vies) return;
    const id = etat.choisi;
    if (!id) return; $('.actes', contenu)?.insertAdjacentHTML('afterend', blocPersonne(id));
    const b = $('[data-situer]', contenu); if (b && !sonLieu(id)) { b.disabled = true; b.title = `Aucun lieu connu pour ${prenomDe(id)}`; }
  }
  const colonne = () => { if (!G.vies) return '<div class="chapeau"><h2>Sur la carte</h2></div>'; return G.lieu ? colonneLieu() : Maisons.ouvert() ? Maisons.colonne() : colonneEnsemble(); };

  /* ---------- Le temps ---------- */

  // La glissière avance plus vite dans les siècles peu peuplés.
  const REPERES = [[0, 1000], [0.14, 1400], [0.28, 1600], [0.5, 1750], [0.7, 1850], [0.86, 1930], [1, ANS]];
  const anDe = (u) => { const i = Math.max(1, REPERES.findIndex((r) => r[0] >= u)), [a, x] = REPERES[i - 1], [b, y] = REPERES[i]; return Math.round(x + (y - x) * (u - a) / (b - a)); };
  const uDe = (an) => { const i = Math.max(1, REPERES.findIndex((r) => r[1] >= an)), [a, x] = REPERES[i - 1], [b, y] = REPERES[i]; return Math.max(0, Math.min(1, a + (b - a) * (an - x) / (y - x))); };
  function regler(an, { anime = true } = {}) {
    const avant = G.an; G.an = an == null ? null : Math.max(1000, Math.min(ANS, Math.round(an)));
    if (G.an != null && avant != null && G.an > avant && G.an - avant < 30 && !CALME.matches) { // ceux qui déménagent laissent une trace
      const s = montres(), ok = retenu(), t = performance.now(); let n = 0;
      for (const id of s) { if (n > 140) break; if (ok && !ok(id)) continue; const a = lieuDe(id, avant), b = lieuDe(id, G.an); if (a && b && a !== b) { n++; G.sillages.push({ a, b, t: t + Math.random() * 200, c: couleurDe(id) }); } }
      if (G.sillages.length > 260) G.sillages.splice(0, G.sillages.length - 260);
    }
    ecrireTemps(); disposerTout(anime); preparerTraits(); if (Maisons.ouvert()) Maisons.peindre(); if (G.lieu || (Maisons.ouvert() && !etat.choisi && !etat.nom)) remplir(); else if ($('#compte')) { const q = compter(); $('#compte').innerHTML = phraseCompte(q.places, q.lieux); }
  }
  function ecrireTemps() {
    const z = $('.epoques'), r = $('#an');
    z.classList.toggle('arrete', G.an == null);
    r.value = Math.round(1000 * (G.an == null ? 1 : uDe(G.an))); r.style.setProperty('--fait', `${r.value / 10}%`);
    $('#an-lu').textContent = G.an == null ? 'Toutes les époques' : G.an; r.setAttribute('aria-valuetext', G.an == null ? 'Toutes les époques' : `En ${G.an}`);
    $('#b-jouer').setAttribute('aria-pressed', Boolean(G.joue)); $('#b-jouer').setAttribute('aria-label', G.joue ? 'Arrêter le temps' : 'Faire passer le temps');
    titrer();
  }
  function titrer() {
    if (!G.vies) return;
    if (Maisons.choisi()) { const [t, s] = Maisons.titre(); $('.sujet-carte h2').textContent = t; $('.sujet-carte p').textContent = s; auSurvol('.sujet-carte'); return; }
    $('.sujet-carte h2').textContent = etat.nom ? `${nomAffiche(etat.seul ? etat.nom : chefDe(etat.nom))}` : titreDeVue();
    const s = montres(), ok = retenu(); let n = 0; for (const id of s) if ((!ok || ok(id)) && lieuDe(id)) n++;
    $('.sujet-carte p').textContent = G.an == null ? `${pluriel(n, 'personne')} sur la carte` : `${pluriel(n, 'personne')} en vie en ${G.an}`;
    auSurvol('.sujet-carte'); if (etat.vue === 'carte') peindreVues();
  }
  function premiereAnnee() {
    const s = montres(), ok = retenu(); let m = ANS;
    for (const id of s) if ((!ok || ok(id)) && lieuDe(id, null)) { const y = yDe(P.get(id)); if (y < m) m = y; }
    return Math.max(1000, Math.min(ANS - 10, m < ANS ? m - 5 : 1250));
  }
  function arreter() { if (!G.joue) return; cancelAnimationFrame(G.joue); G.joue = 0; ecrireTemps(); ecrireVue(); }
  function jouer() {
    if (G.joue) { arreter(); return; }
    let u = G.an == null || G.an >= ANS ? uDe(premiereAnnee()) : uDe(G.an), dernier = performance.now(), prochain = 0;
    const pas = (t) => {
      u = Math.min(1, u + Math.min(100, t - dernier) / 48000); dernier = t;
      if (t > prochain) { prochain = t + 240; const an = anDe(u); if (an !== G.an) regler(an); else ecrireTemps(); }
      if (u >= 1) { G.joue = 0; regler(ANS); ecrireTemps(); return; }
      G.joue = requestAnimationFrame(pas);
    };
    G.joue = requestAnimationFrame(pas); regler(anDe(u));
  }

  /* ---------- Suivre l'application ---------- */

  function suivre() { // à chaque changement de l'arbre : filtres, couleurs, personne, thème
    if (etat.vue !== 'carte' || !G.map || !G.vies) return;
    if (habiller()) G.signe = '';
    const s = signature(), ch = `${etat.choisi}/${G.trajets}`;
    if (s !== G.signe) {
      if ($('#carte-vide')) $('#carte-vide').hidden = true;
      const e = ensemble(), recadrer = G.ensemble && e !== G.ensemble; G.signe = s; G.ensemble = e; G.lieu = recadrer ? null : G.lieu;
      disposerTout(); preparerTraits(); Maisons.peindre(); if (!monde.apercu) { titrer(); colonneEnPlace2(); } if (recadrer && !etat.choisi) { if (!Maisons.ouvert() || !Maisons.cadrer()) toutVoir(); }
    } else if (ch !== G.ch) { preparerTraits(); demander(); }
    G.ch = ch;
  }
  // L'arbre a été modifié : on relit les lieux, et la carte suit si elle est ouverte.
  document.addEventListener('genealogie:donnees', async () => {
    if (!G.vies) return; G.vies = null; preparerVies(); await situerNouveaux(); if (G.lieu) G.lieu.gens = G.lieu.gens?.filter((id) => P.has(id)) || null; G.signe = ''; suivre();
  });
  const colonneEnPlace2 = () => { if (!contenu.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') { const d = contenu.scrollTop; remplir(); contenu.scrollTop = d; } majVue(); };
  function habiller() { // le thème a changé, sur la carte ou pendant qu'on était ailleurs
    if (G.theme === theme2()) return false; G.theme = theme2();
    if (G.index) G.map.setStyle(styleDeCarte(G.theme, G.index, location.origin)); else G.map.setPaintProperty('mer', 'background-color', TEINTES_CARTE[G.theme].terre);
    return true;
  }
  async function entrer() {
    await lues;
    if (!G.donnees) {
      section = $('#carte');
      if (section) {
        const vide = $('#carte-vide');
        if (vide) vide.hidden = true;
        for (const q of ['.zoom-carte', '.epoques', '#legende-carte', '.osm']) { const el = $(q, section); if (el) el.hidden = true; }
      }
      if (contenu) contenu.innerHTML = '<div class="chapeau"><h2>Carte géographique</h2><p class="doux">Les lieux de votre arbre ne sont pas encore géocodés.</p><p class="note">Exécutez <code>python3 maquettes/outils/carte.py --repertoires ./repertoires-geo --telecharger</code> puis rechargez la page : aucun lieu n’est envoyé en ligne.</p></div>';
      ecrire();
      return false;
    }
    if (section) {
      for (const q of ['.zoom-carte', '.epoques', '#legende-carte']) { const el = $(q, section); if (el) el.hidden = false; }
    }
    await bibliotheques(); if (etat.vue !== 'carte') return false;
    preparerVies(); await situerNouveaux(); if (etat.vue !== 'carte') return false; const neuf = !G.map; creer(); habiller(); G.map.resize(); tailler();
    const premier = neuf && !relire(CLE)?.vue;
    G.signe = signature(); G.ensemble = ensemble(); ecrireTemps();
    const d = G.demande; G.demande = null;
    if (d) appliquer(d, neuf); else if (premier) toutVoir(0);
    disposerTout(false); preparerTraits(); Maisons.peindre(); titrer(); remplir(); majVue(); return true;
  }
  // Une adresse : /carte, /carte/personne/…, /carte/nom/…, /carte/lieu/…, avec l'année et l'endroit regardé.
  function appliquer({ x, y, q }, neuf) {
    const an = Math.round(Number(q.get('an'))); G.an = an >= 1000 && an <= ANS ? an : null; ecrireTemps();
    const region = q.get('region'); if (region) Regions.charger().then(() => { const i = Regions.indice(region); if (i >= 0 && etat.vue === 'carte') ouvrirRegion(i); });
    if (x === 'maisons' || x === 'maison') { Maisons.poser(y); Maisons.peindre(); } else Maisons.quitter();
    const v = q.get('v')?.split('/').map(Number), connu = (l) => Object.hasOwn(G.donnees.points, l);
    let entier = false; // l'adresse dit tous les lieux : on ne les devine pas
    if (x === 'lieu' && connu(y)) {
      const autres = (q.get('lieux') || '').split('*').filter(connu).slice(0, 40); entier = autres.length > 0;
      G.lieu = { lieux: [y, ...autres], gens: q.has('residents') ? [...new Set(G.donnees.residences.filter((r) => r.id === y && P.has(r.personne) && montres().has(r.personne)).map((r) => r.personne))] : null };
    }
    if (v?.length >= 3 && v.every(Number.isFinite) && Math.abs(v[1]) <= 85) {
      const r = v[3] > 0 ? G.l / v[3] : 1; // bien plus étroit que chez celui qui envoie : on recule un peu, le centre reste
      G.map.jumpTo({ center: [((v[2] + 180) % 360 + 360) % 360 - 180, v[1]], zoom: Math.max(1.2, Math.min(17.5, v[0] + (r < 0.7 ? Math.log2(Math.max(r, 0.5)) : 0))), padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    } else if (Maisons.ouvert()) Maisons.cadre();
    else if (G.lieu) cadrer(G.lieu.lieux, { ms: 0, zMax: 9 });
    else if (etat.choisi) montrerPersonne(etat.choisi);
    else if (neuf) toutVoir(0);
    if (G.lieu && !entier) { disposerTout(false); const g = G.groupes.find((q) => q.lieux.includes(G.lieu.lieux[0])); if (g?.tete === G.lieu.lieux[0]) G.lieu.lieux = [...g.lieux]; }
  }
  function adresse(chemin, q) { // app.js y ajoute les filtres et d'où l'on regarde
    let c; const d = G.demande; // lue dans l'adresse, et que la carte n'a pas encore montrée : on ne la perd pas
    if (etat.choisi) c = chemin('carte', 'personne', etat.choisi); else if (etat.nom) c = chemin('carte', 'nom', etat.nom); else if (/^(lieu|maison)/.test(d?.x)) c = chemin('carte', d.x, d.y); else if (!G.lieu && window.Maisons?.ouvert()) c = Maisons.choisi() ? chemin('carte', 'maison', Maisons.choisi()) : '/carte/maisons'; else if (G.lieu && !G.lieu.region) c = chemin('carte', 'lieu', G.lieu.lieux[0]); else c = '/carte';
    if (G.lieu?.region && !etat.choisi && !etat.nom) q.set('region', G.lieu.region);
    if (etat.nom && etat.seul) q.set('seul', '1');
    if (G.an != null) q.set('an', G.an);
    if (d) for (const k of ['v', 'an', 'lieux', 'residents', 'region']) { const x = d.q.get(k); if (x) q.set(k, x); }
    else if (G.map) { // le milieu de la fenêtre, pas celui des marges : un autre écran retrouve le même
      const z = G.map.getContainer(), l = z.clientWidth, m = G.map.unproject([l / 2, z.clientHeight / 2]); q.set('v', `${G.map.getZoom().toFixed(2)}/${m.lat.toFixed(5)}/${m.lng.toFixed(5)}/${l}`);
    }
    return c;
  }
  // Bouger la carte ne fait pas une page de plus dans l'historique : on corrige l'adresse sur place.
  function ecrireVue() { if (etat.vue === 'carte' && G.map && !G.joue) ecrire(); }

  /* ---------- Le passage de l'arbre à la carte ---------- */

  // Les fiches visibles, ou les places de l'éventail, rétrécissent en points, décollent sur des courbes légères et se posent sur leur ville pendant que la carte paraît ;
  // au retour, chacune reprend sa place exacte. Le dessin est dans envol.js.
  function places() { // où chacun se pose sur la carte
    const r = new Map(), proj = projeter();
    for (const [id, b] of G.apres) { const p = proj(b.lon, b.lat), x = p.x + b.ox, y = p.y + b.oy; r.set(id, { x, y, r: b.visage ? b.r : Math.max(1.4, b.r), c: b.c, connu: b.connu, vu: x > -20 && x < G.l + 20 && y > -20 && y < G.h + 20 }); }
    return r;
  }
  const { doux, sCourbe } = Envol, dessous = (v) => $({ ancetres: '#eventail', stats: '#stats .cadre-eventail' }[v.autre] || '#toile'), PARTAGE = ['arbre', 'stats', 'ancetres']; // d'où l'on vole vers la carte, et où l'on en revient
  const parDessus = (v, oui) => { if (v.autre !== 'stats') return; $('main').classList.toggle('vole-page', oui); const s = $('#stats'); s.hidden = !oui && etat.vue !== 'stats'; if (!oui) { $('#cote').style.opacity = ''; if (s.hidden) PageAncetres.partir(); } }; // la page des ancêtres couvre tout : la carte et sa colonne passent devant
  function montrerVol(p) {
    const fondu = CALME.matches ? p : sCourbe(doux((p - 0.1) / 0.62));
    section.style.opacity = fondu; const d = dessous(G.vol); if (d) d.style.opacity = CALME.matches ? 1 : 1 - doux(p / 0.16); if (G.vol.autre === 'stats' && !PageAncetres.ouvert()) $('#cote').style.opacity = fondu;
    for (const t of [toileP, toileT]) t.style.opacity = CALME.matches ? 1 : doux((p - 0.985) / 0.015);
    for (const s of ['.outils-carte', '.epoques', '.zoom-carte', '.osm', '#legende-carte']) $(s, section).style.opacity = sCourbe(doux((p - 0.5) / 0.5));
  }
  function quitter() { $('#carte').hidden = true; for (const t of [toileP, toileT]) if (t) t.width = t.height = 0; } // « tailler » leur rend leur taille au retour
  function finirVol() {
    const v = G.vol; G.vol = null; monde.instantane = false; if (!v) return;
    cancelAnimationFrame(v.image); Envol.fermer(toileV); section.style.opacity = ''; const d = dessous(v); if (d) d.style.opacity = ''; section.classList.remove('vole'); parDessus(v, false);
    for (const t of [toileP, toileT]) t.style.opacity = ''; for (const s of ['.outils-carte', '.epoques', '.zoom-carte', '.osm', '#legende-carte']) $(s, section).style.opacity = '';
    if (etat.vue === 'carte') { section.hidden = false; dessiner(); placerNomsDuFond(); majVue(); preparerTraits(); ecrireVue(); } else quitter();
  }
  function commencer(sens, autre) { // « autre » : l'arbre ou les ancêtres, sous la carte
    const v = G.vol = { sens, autre, p: sens > 0 ? 0 : 1, parts: [], seuls: [] }, l = autre === 'stats' ? $('main').clientWidth : G.l, peindre = (p) => { if (!CALME.matches) Envol.peindre(cV, v, p, l, G.h, G.dpr); };
    section.hidden = false; section.classList.add('vole'); parDessus(v, true);
    if (!CALME.matches) { Object.assign(v, Envol.preparer(autre === 'arbre' ? Envol.fiches() : Ancetres.fiches(), places(), l, G.h)); Envol.ouvrir(toileV, l, G.h, G.dpr); peindre(v.p); }
    montrerVol(v.p); Envol.lancer(v, () => G.vol === v, (p) => { montrerVol(p); peindre(p); }, finirVol);
  }
  // app.js a changé de vue : d'où l'on vient, où l'on va.
  function passage(de1, vers) {
    if (G.vol && (vers === G.vol.autre || vers === 'carte')) { // on rebrousse chemin en plein vol
      G.vol.sens = vers === 'carte' ? 1 : -1; monde.instantane = vers !== 'carte'; section.hidden = false; if (G.vol.autre === 'stats') $('#stats').hidden = false; return;
    }
    if (G.vol) finirVol();
    if (vers === 'carte') {
      const depuis = PARTAGE.includes(de1) && monde.d && !(de1 === 'arbre' && monde.attente) && G.donnees && !document.hidden; let dite = false; // l'adresse dit où regarder : on n'y touche pas
      section = $('#carte'); if (depuis) section.style.opacity = 0;
      section.hidden = false; // la carte a besoin de sa taille avant de se cadrer
      if (de1 === 'carte' && G.map) return;
      Promise.resolve().then(() => { dite = Boolean(G.demande?.q.get('v')); return entrer(); }).then((ok) => {
        if (!ok) return;
        if (depuis && etat.vue === 'carte') { if (etat.choisi && !dite) montrerChoisiSansVol(); disposerTout(false); commencer(1, de1); } else { section.style.opacity = ''; }
      });
      return;
    }
    if (de1 !== 'carte') return;
    arreter(); $('#bulle2').hidden = true; if (imageT) { cancelAnimationFrame(imageT); imageT = 0; } G.sillages = []; G.liensMaison = []; window.Maisons?.desurvoler?.();
    if (!PARTAGE.includes(vers) || (vers === 'arbre' && monde.attente) || !G.map || !G.vies || document.hidden) { quitter(); return; }
    // Vers l'arbre ou les ancêtres : ce qu'on y fait maintenant (se placer, choisir) se fait d'un coup, puis les points rentrent dans leurs fiches.
    monde.instantane = true; section.hidden = false;
    requestAnimationFrame(() => { if (etat.vue !== vers) { monde.instantane = false; $('#carte').hidden = etat.vue !== 'carte'; return; } if (vers === 'arbre') marges1(); commencer(-1, vers); });
  }
  const marges1 = () => { window.marges(); monde.mesurer(); };
  function montrerChoisiSansVol() { const lieux = (G.vies.get(etat.choisi) || []).map((e) => e.id).concat(lieuDe(etat.choisi, null) || []); if (lieux.length) cadrer([...new Set(lieux)], { ms: 0, zMax: 8.5 }); }

  /* ---------- Les commandes ---------- */

  function brancher() {
    const z = $('#carte');
    z.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.id === 'k-plus') G.map?.zoomIn(); else if (b.id === 'k-moins') G.map?.zoomOut();
      else if (b.id === 'k-tout') { if (!Maisons.ouvert() || !Maisons.cadrer()) toutVoir(); } else if (b.id === 'k-moi') { arreter(); if (G.an != null) regler(null); if (etat.moi) choisirIci(etat.moi); }
      else if (b.id === 'b-jouer') jouer(); else if (b.id === 'b-epoques') { arreter(); regler(null); ecrireVue(); }
    });
    $('#an').addEventListener('input', (e) => { arreter(); regler(anDe(e.target.value / 1000), { anime: true }); });
    $('#an').addEventListener('change', ecrireVue);
    contenu.addEventListener('click', (e) => {
      if (etat.vue !== 'carte') return; const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if (x.points) { const l = x.points.split(' '); ouvrirLieu(l); cadrer(l, { zMax: Math.min(12, Math.max(G.map.getZoom(), 8.5)) }); }
      else if (x.etape) { const q = point(x.etape); G.map.flyTo({ center: [q.lon, q.lat], zoom: ['adresse', 'lieu-dit'].includes(q.precision) ? 13.5 : 10, padding: marges(), duration: CALME.matches ? 0 : 1200, essential: true }); if (petit()) volet(false); }
      else if (x.trajets) { G.trajets = x.trajets; for (const k of b.parentNode.children) k.setAttribute('aria-pressed', k === b); preparerTraits(); demander(); if (G.trajets === 'ancetres') cadrer(G.liste.flatMap((f) => [f.a, f.b]), { zMax: 9, coeur: true }); }
    });
    addEventListener('keydown', (e) => {
      if (etat.vue !== 'carte' || e.defaultPrevented || e.target.matches('input:not([type="range"]),textarea') || $('#visionneuse').open) return;
      if (e.key === 'Escape' && !reculer() && Maisons.ouvert()) Affichage.changer('maisons', false);
    });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && vivant() && !imageT) imageT = requestAnimationFrame(couler); });
    // Tout changement de l'arbre passe par là : la carte suit.
    const demande = monde.demander.bind(monde); monde.demander = () => { demande(); if (etat.vue === 'carte' && !G.vol) queueMicrotask(suivre); };
    const aller = monde.aller.bind(monde); monde.aller = (t, ms) => aller(t, monde.instantane ? 0 : ms);
  }
  function choisirArbre(id) { montrer('arbre'); window.marges(); monde.mesurer(); if (id) choisir(id, { anime: false }); else { remplir(); ecrire(); } }
  brancher();
  // La bibliothèque se prépare tranquillement, pour que le premier passage soit immédiat.
  lues.then((d) => { if (d) setTimeout(() => (window.requestIdleCallback || setTimeout)(() => bibliotheques().catch(() => {})), 1500); });

  // Ce que règlent « Qui » et « Apparence ».
  function connus(oui) { // seulement ceux qu'on place par un lieu connu, pas d'après leur famille
    G.seulConnus = G.connusLecteur = Boolean(oui); retenirVue(); if (etat.vue !== 'carte' || !G.map || !G.donnees) return;
    const d = contenu.scrollTop; G.signe = signature(); disposerTout(); preparerTraits(); titrer(); remplir(); contenu.scrollTop = d; majVue(); if (window.suivreAdresse) suivreAdresse();
  }
  const annee = (an) => { arreter(); if (etat.vue !== 'carte' || !G.donnees) G.an = an; else { regler(an); ecrireVue(); } }; // null : toutes les époques
  const compte = (garde) => (G.vies ? [...montres()].filter((id) => (!monde.opt.personnalites || VIP.has(id)) && lieuDe(id) && garde(id)).length : 0); // ceux que la carte place

  return {
    echelle: { anDe, uDe }, G, marges, titrer, demander, connus, annee, compte, montres, retenu, majMaisons, enAnnee: (id) => Boolean(lieuDe(id)), redessiner() { G.signe = ''; suivre(); }, passage, adresse, colonne, completer: completerColonne, choisir: choisirIci, voirArbre: choisirArbre, aSurCarte, situer,
    nommer() { G.lieu = null; const ok = retenu(), l = []; if (ok && G.vies) for (const id of montres()) if (ok(id)) { const x = lieuDe(id); if (x) l.push(x); } cadrer(l, { zMax: 9 }); },
    voirReperes() { toutVoir(); },
    // Ce qui se trouve sous le pointeur, pour le menu du clic droit.
    cible(x, y, doigt) {
      const r = section.getBoundingClientRect(), v = G.map && viser({ x: x - r.left, y: y - r.top }, doigt); if (!v || v.bouton) return { sorte: 'carte' };
      if (v.id) return { sorte: 'personne', id: v.id, sur: 'carte' };
      return { sorte: 'endroit', lieux: v.adresse ? [v.adresse.id] : v.groupe.lieux, gens: v.adresse ? v.adresse.gens : v.groupe.gens.map((g) => g.id || g), nom: v.adresse ? point(v.adresse.id).nom : nomDuGroupe(v.groupe) };
    },
    connait: (lieu) => Boolean(G.donnees?.lieux[lieu]?.id),
    async montrerLieux(lieux, gens = null) { if (etat.vue !== 'carte') { G.lieu = { lieux, gens }; etat.choisi = etat.nom = null; montrer('carte'); remplir(); ecrire(); for (let i = 0; i < 100 && !G.map; i++) await new Promise((ok) => setTimeout(ok, 50)); } ouvrirLieu(lieux, gens); cadrer(lieux, { zMax: 11 }); },
    montrerEcrit(lieu) { return this.montrerLieux([G.donnees.lieux[lieu].id]); },
    toutVoir: () => toutVoir(),
    panneau() { // le lieu ou la maison que montre la colonne : sa clé et son nom, voir liens.js
      if (!G.demande && G.lieu?.region) return { cle: `r.${G.lieu.region}`, mot: G.lieu.region };
      const d = G.demande, l = d ? d.x === 'lieu' && d.y : G.lieu?.lieux[0], m = !l && (d ? d.x === 'maison' && d.y : Maisons.ouvert() && Maisons.choisi());
      return l || m ? { cle: `${l ? 'l' : 'm'}.${l || m}`, mot: (l ? G.donnees?.points[l]?.nom : VIES.maisons?.find((c) => c.id === m)?.nom) || pasIci().mot } : null;
    },
    refermer() { // le lieu et la maison s'en vont ; une personne ou un nom, c'est eteindre() qui s'en charge
      if (!G.lieu && !Maisons.choisi()) return false; G.lieu = null; Maisons.quitter(); Maisons.peindre(); if (!etat.choisi && !etat.nom) { titrer(); colonneEnPlace(); majVue(); ecrire(); } return true;
    },
    async voirGens(ids) { if (etat.vue !== 'carte') { montrer('carte'); remplir(); ecrire(); for (let i = 0; i < 100 && !G.map; i++) await new Promise((ok) => setTimeout(ok, 50)); } if (G.map) cadrer([...new Set(ids.map((id) => lieuDe(id)).filter(Boolean))], { zMax: 10 }); },
    replacer() { placerNomsDuFond(); dessiner(); }, // la légende a changé de taille
    lire(x, y, q) { G.demande = { x, y, q }; if (etat.vue === 'carte' && G.map) { const d = G.demande; G.demande = null; G.lieu = null; appliquer(d, false); disposerTout(); preparerTraits(); remplir(); majVue(); } },
  };
})();

/* ---------- Le clic droit ---------- */

ajouterActions('personne', ({ id, sur }) => [
  { groupe: 'ouvrir', texte: 'Voir sur la carte', icone: 'lieu', faire: () => (etat.vue === 'carte' ? choisir(id) : allerVoir('carte', id)), si: sur !== 'carte' && LaCarte.aSurCarte(id) },
]);
ajouterActions('lieu', ({ lieu }) => [{ groupe: 'ouvrir', texte: 'Voir sur la carte', icone: 'lieu', faire: () => LaCarte.montrerEcrit(lieu), si: LaCarte.connait(lieu) }]);
ajouterActions('endroit', ({ lieux, gens, nom }) => [
  { groupe: 'ouvrir', texte: 'Voir les personnes', icone: 'famille', raccourci: '↵', faire: () => LaCarte.montrerLieux(lieux, null) },
  { groupe: 'marquer', texte: 'Surligner ces personnes', icone: 'surligner', faire: () => surligner(`e.${lieux[0]}`, nom, gens) },
  { groupe: 'montrer', texte: 'Chiffres de ce lieu', icone: 'chiffres', faire: () => ouvrirChiffres(null, { titre: nom, ids: new Set(gens) }) },
  { groupe: 'copier', texte: 'Copier le nom du lieu', icone: 'copier', faire: () => copier(nom, 'Lieu copié') },
]);
ajouterActions('carte', () => [
  { groupe: 'montrer', texte: 'Tout voir', icone: 'cadre', faire: () => LaCarte.toutVoir() },
  { groupe: 'montrer', texte: 'Retirer les filtres', icone: 'retirer', faire: () => toutAfficher(), si: filtre() },
  { groupe: 'ouvrir', texte: 'Revenir à l’arbre', icone: 'famille', faire: () => LaCarte.voirArbre(etat.choisi) },
  { groupe: 'copier', texte: 'Copier le lien de cette vue', icone: 'web', faire: () => copierLienVue() },
]);
