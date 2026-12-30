// « Régions de France », en option sur la carte : les dix-huit régions d'aujourd'hui, chacune teintée du mélange des couleurs de ceux qui y sont,
// plus fort quand ils sont nombreux. Les aplats sont posés sur le fond de carte, sous les gens ; les noms, sur la toile, cèdent la place à tout le reste.
// Les contours viennent de carte/regions.json (Contours administratifs d'Etalab, d'après IGN Admin Express, Licence Ouverte), servis par nous.
// carte.js s'en sert : compter (à chaque disposition), dessiner, boites, sous (ce qui est sous le pointeur), bulle et lieux.

var Regions = (() => {
  const G = () => LaCarte.G, PRES = 6; // km : un lieu de la côte qui tombe juste en dehors va à la région la plus proche
  let liste = null, demande = null, comptes = [], plein = null, pleinDe = null, carte = null, teintes = '', noms = [];
  const de = new Map(); // la région de chaque lieu, cherchée une fois
  const actif = () => Boolean((monde.opt.regions || (G().sansFond && !window.Terres?.actif?.())) && etat.vue === 'carte');
  const morceaux = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

  function charger() {
    demande ||= fetch('/carte/regions.json').then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((j) => { liste = j.features.map((f) => ({ nom: f.properties.nom, g: f.geometry })); de.clear(); LaCarte.redessiner(); }).catch(() => { demande = null; });
    return demande;
  }

  /* ---------- Où est chaque lieu ---------- */

  function kmDuBord(g, lon, lat) { // la distance au contour, à plat : assez juste à l'échelle d'une région
    const kx = 111.32 * Math.cos((lat * Math.PI) / 180), ky = 111.2; let min = Infinity;
    for (const poly of morceaux(g)) for (const r of poly) for (let i = 1; i < r.length; i++) {
      const ax = (r[i - 1][0] - lon) * kx, ay = (r[i - 1][1] - lat) * ky, bx = (r[i][0] - lon) * kx - ax, by = (r[i][1] - lat) * ky - ay;
      const t = Math.max(0, Math.min(1, -(ax * bx + ay * by) / (bx * bx + by * by || 1))), d = Math.hypot(ax + t * bx, ay + t * by); if (d < min) min = d;
    }
    return min;
  }
  function deLieu(q) { // l'indice de la région d'un point { lat, lon, pays }, ou -1 : à l'étranger, en mer
    let i = liste.findIndex((r) => Terres.dedans(r.g, q.lon, q.lat));
    if (i < 0) { let pres = PRES; liste.forEach((r, k) => { if (q.pays && q.pays !== 'France' && q.pays !== r.nom) return; const d = kmDuBord(r.g, q.lon, q.lat); if (d < pres) { pres = d; i = k; } }); }
    return i;
  }
  function region(id) { let i = de.get(id); if (i == null) de.set(id, (i = deLieu(G().donnees.points[id]))); return i; }

  /* ---------- Qui y est, et de quelle couleur ---------- */

  // Chacun compte une fois, là où est son point ; qui tient de plusieurs branches compte à parts égales dans chacune.
  function compter(parLieu) {
    comptes = []; if (!actif() || !liste) return;
    for (const [lieu, ids] of parLieu) {
      const i = region(lieu); if (i < 0) continue;
      const r = (comptes[i] ||= { n: 0, parts: new Map() }); r.n += ids.length;
      for (const id of ids) {
        const k = monde.chemins.get(id), m = melange(k, etat.niveau);
        for (const [c] of m || [[k?.des ? k.des[0][0] : k?.c]]) {
          const col = m ? rgba(teinte(c, etat.niveau, monde.sombre)) : couleurDe(id), p = r.parts.get(col) || { c, col, w: 0 };
          p.w += 1 / (m?.length || 1); r.parts.set(col, p);
        }
      }
    }
    if (pleinDe !== G().vies) { // l'échelle : la région la plus peuplée de tout l'arbre, quels que soient les filtres
      const n = []; for (const id of P.keys()) { const e = G().vies.get(id), x = e ? principal(e).id : G().deduits.get(id)?.id; const i = x ? region(x) : -1; if (i >= 0) n[i] = (n[i] || 0) + 1; }
      plein = Math.max(2, ...n.filter(Boolean)); pleinDe = G().vies;
    }
  }

  // Le mélange, dans un espace fait pour l'œil (OKLab) : la moyenne des teintes, les plus présentes comptant un peu plus, et la vivacité gardée
  // (une moyenne toute nue de teintes opposées donne du brun). Une seule branche : exactement sa couleur.
  const lineaire = (x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), affichee = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
  function versLab(rgb) {
    const [r, g, b] = rgb.map((v) => lineaire(v / 255)), l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  }
  function deLab([L, a, b]) {
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map((v) => Math.round(255 * affichee(Math.max(0, Math.min(1, v)))));
  }
  function melanger(parts) { // [[rvb, poids]] -> rvb
    if (parts.length === 1) return parts[0][0];
    let W = 0, L = 0, a = 0, b = 0, C = 0;
    for (const [rgb, w] of parts) { const [l, x, y] = versLab(rgb), p = w ** 1.5; W += p; L += l * p; a += x * p; b += y * p; C += Math.hypot(x, y) * p; }
    const c = Math.hypot(a, b) / W, voulu = Math.sqrt(c * (C / W)), k = c > 1e-6 ? voulu / c / W : 0;
    return deLab([L / W, a * k, b * k]);
  }
  const lues = (col) => col.match(/\d+/g).slice(0, 3).map(Number);
  const couleur = (r) => melanger([...r.parts.values()].map((p) => [lues(p.col), p.w]));
  // Presque le gris du fond où il y a peu de monde, franc seulement où la famille est nombreuse : la force suit presque le nombre,
  // et la couleur elle-même se grise quand ils sont rares.
  const part = (n) => Math.min(1, n / plein) ** 0.8;
  const force = (n) => (monde.sombre ? 0.04 + 0.62 * part(n) : 0.03 + 0.69 * part(n));
  function aplat(r) { const [L, a, b] = versLab(couleur(r)), k = 0.3 + 0.7 * Math.sqrt(part(r.n)); return deLab([L, a * k, b * k]); }

  /* ---------- Les aplats et les contours, sur le fond de carte ---------- */

  function poser(map) {
    if (map.getSource('regions')) return true;
    const style = map.getStyle(); if (!style?.layers) return false;
    const avant = style.layers.find((c) => c.type === 'symbol' && c.id !== 'places-gens')?.id;
    try {
      map.addSource('regions', { type: 'geojson', data: { type: 'FeatureCollection', features: liste.map((r, i) => ({ type: 'Feature', properties: { i }, geometry: r.g })) } });
      liste.forEach((r, i) => map.addLayer({ id: `region-${i}`, type: 'fill', source: 'regions', filter: ['==', ['get', 'i'], i], paint: { 'fill-opacity': 0, 'fill-opacity-transition': { duration: 450 }, 'fill-color-transition': { duration: 450 } } }, avant));
      map.addLayer({ id: 'regions-trait', type: 'line', source: 'regions', layout: { 'line-join': 'round' }, paint: { 'line-width': 0.9 } }, avant);
    } catch { return false; } // le fond change d'habit : on repassera
    teintes = ''; return true;
  }
  function retirer(map) {
    if (!map.getSource('regions')) return;
    liste.forEach((r, i) => map.removeLayer(`region-${i}`)); map.removeLayer('regions-trait'); map.removeSource('regions'); teintes = '';
  }
  function peindre() {
    const map = G().map; if (!map) return;
    if (map !== carte) { carte = map; map.on('style.load', () => requestAnimationFrame(peindre)); map.on('styledata', () => { if (actif() && liste && !map.getSource('regions')) requestAnimationFrame(peindre); }); }
    const on = actif(); if (on && !liste) { charger(); return; }
    // Le fond nomme déjà les régions (une couche par fichier de carte) : quand les nôtres sont là, il se tait.
    for (let i = 0; i < 12; i++) { const id = `f${i}-nom-region`; if (map.getLayer(id) && (map.getLayoutProperty(id, 'visibility') === 'none') !== on) map.setLayoutProperty(id, 'visibility', on ? 'none' : 'visible'); }
    const osm = $('#carte .osm'), mot = `${G().sansFond ? '' : '© OpenStreetMap'}${on ? `${G().sansFond ? '' : ' · '}Régions : IGN, Licence Ouverte` : ''}`; if (osm.textContent !== mot) osm.textContent = mot; osm.hidden = !mot;
    if (!on) { if (liste) retirer(map); return; }
    if (!poser(map)) return;
    const k = JSON.stringify([monde.sombre, liste.map((r, i) => (comptes[i] ? [aplat(comptes[i]), force(comptes[i].n).toFixed(3)] : 0))]); if (k === teintes) return; teintes = k;
    // De près, une région remplit tout l'écran : elle s'efface pour laisser lire les lieux.
    const selonLaVue = (a) => ['interpolate', ['linear'], ['zoom'], 6.5, a, 9, a * 0.35];
    liste.forEach((r, i) => { const x = comptes[i]; if (x) map.setPaintProperty(`region-${i}`, 'fill-color', rgba(aplat(x))); map.setPaintProperty(`region-${i}`, 'fill-opacity', x ? selonLaVue(force(x.n)) : 0); });
    map.setPaintProperty('regions-trait', 'line-color', monde.sombre ? 'rgba(244,245,246,.2)' : 'rgba(16,18,20,.17)');
  }

  /* ---------- Les noms, là où il y a le plus de place ---------- */

  // Quelques points bien à l'intérieur du plus grand morceau, les plus loin du bord d'abord : on les cherche une fois.
  function coeurs(r) {
    if (r.coeurs) return r.coeurs;
    const aire = (a) => Math.abs(d3.sum(a, (p, i) => (p[0] - a[i ? i - 1 : a.length - 1][0]) * (p[1] + a[i ? i - 1 : a.length - 1][1]))), poly = morceaux(r.g).reduce((m, p) => (aire(p[0]) > aire(m[0]) ? p : m)), g = { type: 'Polygon', coordinates: poly };
    const [x0, x1] = d3.extent(poly[0], (p) => p[0]), [y0, y1] = d3.extent(poly[0], (p) => p[1]), tous = [];
    for (let i = 1; i < 24; i++) for (let j = 1; j < 24; j++) { const lon = x0 + ((x1 - x0) * i) / 24, lat = y0 + ((y1 - y0) * j) / 24; if (Terres.dedans(g, lon, lat)) tous.push({ lon, lat, km: kmDuBord(g, lon, lat) }); }
    tous.sort((a, b) => b.km - a.km); const garde = [];
    for (const p of tous) { if (garde.length < 14 && garde.every((q) => Math.hypot(p.lon - q.lon, (p.lat - q.lat) * 1.4) > Math.hypot(x1 - x0, y1 - y0) / 9)) garde.push(p); }
    return (r.coeurs = garde.length ? garde : [{ lon: (x0 + x1) / 2, lat: (y0 + y1) / 2, km: 0 }]);
  }
  const croise = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function ecrire(c, coul, boites) {
    const map = G().map, z = map.getZoom(), marge = LaCarte.marges(), points = G().disques.filter((d) => d.R > 2);
    let reste = z < 5 ? (petit() ? 5 : 8) : 18;
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const [i, x] of comptes.map((x, i) => [i, x]).filter((e) => e[1]).sort((a, b) => b[1].n - a[1].n)) {
      if (!reste) break;
      const r = liste[i], mot = r.nom.toUpperCase(), sous = pluriel(x.n, 'personne'), corps = petit() ? 10.5 : 11.5;
      c.font = `600 ${corps}px ${coul.police}`; c.letterSpacing = '1.6px'; const w1 = c.measureText(mot).width; c.letterSpacing = '0px'; c.font = `500 10.5px ${coul.police}`; const w = Math.max(w1, c.measureText(sous).width) / 2 + 4, H = corps + 15;
      let mieux = null;
      for (const p of coeurs(r)) {
        const q = map.project([p.lon, p.lat]), b = [q.x - w, q.y - H / 2, q.x + w, q.y + H / 2];
        if (b[0] < 4 || b[2] > G().l - 4 || b[1] < marge.top - 30 || b[3] > G().h - (petit() ? marge.bottom - 30 : 30) || boites.some((o) => croise(o, b))) continue;
        const km = 40075 * Math.cos((p.lat * Math.PI) / 180) / (512 * 2 ** z); if (p.km / km < H / 3) continue; // trop à l'étroit pour se lire
        const gene = d3.sum(points, (d) => (croise([d.x - d.R, d.y - d.R, d.x + d.R, d.y + d.R], b) ? d.R * d.R : 0));
        if (!mieux || gene < mieux.gene - 20) mieux = { q, b, gene };
        if (!gene) break;
      }
      if (!mieux) continue;
      const { q, b } = mieux; boites.push(b); noms.push(b); reste--;
      c.strokeStyle = coul.fond; c.lineWidth = 3.5; c.fillStyle = coul.texte;
      c.font = `600 ${corps}px ${coul.police}`; c.letterSpacing = '1.6px'; c.strokeText(mot, q.x, b[1] + corps / 2 + 1); c.globalAlpha = 0.82; c.fillText(mot, q.x, b[1] + corps / 2 + 1); c.globalAlpha = 1; c.letterSpacing = '0px';
      c.font = `500 10.5px ${coul.police}`; c.strokeText(sous, q.x, b[3] - 6); c.fillStyle = coul.doux; c.fillText(sous, q.x, b[3] - 6);
    }
    c.restore();
  }
  function dessiner(c, coul, boites) { noms = []; peindre(); if (boites && actif() && liste) ecrire(c, coul, boites); }

  /* ---------- Sous le pointeur ---------- */

  function sous(lngLat) { // la région peuplée à cet endroit, ou null
    if (!actif() || !liste) return null;
    const lon = (((lngLat.lng + 180) % 360) + 360) % 360 - 180, i = liste.findIndex((r) => Terres.dedans(r.g, lon, lngLat.lat)); return i >= 0 && comptes[i] ? i : null;
  }
  function branche(c) { // le nom de la branche d'une couleur, comme la légende la dit
    if (c?.branche != null) { const e = descendance?.enfants[c.branche]; return e ? nomComplet(e) : 'Descendants'; }
    if (c == null) return 'Sans lien connu';
    const s = c.slice(0, etat.niveau); if (!s) return nomComplet(etat.moi);
    const l = branchesDe(s.length === etat.niveau ? s.length : s.length + 1).filter((x) => x.c.startsWith(s));
    return l.length ? l.map((x) => nomComplet(x.id)).join(' et ') : 'Sans lien connu';
  }
  function parts(i) { // les branches principales et leur part : [[nom, pour cent]]
    const x = comptes[i]; if (!x) return [];
    const m = new Map(); for (const p of x.parts.values()) { const n = branche(p.c); m.set(n, (m.get(n) || 0) + p.w); }
    return [...m].sort((a, b) => b[1] - a[1]).map(([n, w]) => [n, Math.round((100 * w) / x.n)]);
  }
  const bulle = (i) => `<b>${html(liste[i].nom)}</b><br><span>${pluriel(comptes[i].n, 'personne')}</span>${(etat.moi ? parts(i) : []).filter((p) => p[1] >= 1).slice(0, 4).map(([n, k]) => `<br><span>${html(n)} ${k} %</span>`).join('')}`;
  const lieux = (i) => Object.keys(G().donnees.points).filter((id) => region(id) === i);

  return { actif, compter, dessiner, sous, bulle, lieux, parts, region, deLieu, melanger, force, charger, nom: (i) => liste?.[i]?.nom, indice: (nom) => (liste ? liste.findIndex((r) => r.nom === nom) : -1), boites: () => (actif() ? noms : []), compte: (i) => comptes[i], couleur: (i) => comptes[i] && couleur(comptes[i]) };
})();
