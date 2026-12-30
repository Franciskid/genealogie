// Les deux habits de la carte, clair et sombre, dans les gris de l'application : la terre calme, l'eau douce, des frontières fines.
// Les tuiles sont celles de Protomaps (données © OpenStreetMap) ; l'index dit quels fichiers empiler, du plus grossier au plus fin.

const TEINTES_CARTE = {
  clair: {
    terre: '#f6f5f2', eau: '#d7e2e8', vert: '#e8ebe2', ville: '#efeeeb', sable: '#f1ede2', bati: '#e6e4e0',
    route: '#ffffff', bord: '#e2e0db', grande: '#ffffff', bordGrande: '#d3d0ca', sentier: '#dedbd5', rail: '#d5d2cc',
    frontiere: '#bdbab3', region: '#d3d0ca', nom: '#565a61', petit: '#7d8188', rue: '#8b8e94', nomEau: '#7e95a3', halo: '#f6f5f2',
  },
  sombre: {
    terre: '#18191c', eau: '#0b1015', vert: '#1a1f1d', ville: '#1c1d21', sable: '#1e1d1a', bati: '#222428',
    route: '#2a2d32', bord: '#141518', grande: '#363a41', bordGrande: '#141518', sentier: '#26282d', rail: '#2c2e33',
    frontiere: '#4a4f57', region: '#30333a', nom: '#a7acb5', petit: '#7f858e', rue: '#6c727b', nomEau: '#4f6778', halo: '#18191c',
  },
};

// Le nom en français quand la carte le connaît.
const NOM_CARTE = ['coalesce', ['get', 'name:fr'], ['get', 'name:en'], ['get', 'name']];

function couchesDeFond(n, fond, T) { // les surfaces et les traits d'un fichier ; les suivants, plus fins, les recouvrent
  const s = `f${n}`, z = fond.minzoom > 0 && n > 0 ? { minzoom: fond.minzoom } : {};
  const c = (id, type, couche, paint, filter, plus = {}) => ({ id: `${s}-${id}`, type, source: s, 'source-layer': couche, ...z, ...(filter ? { filter } : {}), paint, ...plus });
  const sorte = (...k) => ['match', ['get', 'kind'], k, true, false];
  const largeur = (...stops) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops];
  const ligne = (id, filter, couleur, stops, plus = {}) => c(id, 'line', 'roads', { 'line-color': couleur, 'line-width': largeur(...stops) }, filter, { layout: { 'line-cap': 'round', 'line-join': 'round' }, ...plus });
  return [
    c('terre', 'fill', 'earth', { 'fill-color': T.terre }, ['==', ['geometry-type'], 'Polygon']),
    c('couvert', 'fill', 'landcover', { 'fill-color': ['match', ['get', 'kind'], ['forest', 'wood', 'grassland', 'scrub'], T.vert, ['barren', 'sand'], T.sable, T.terre], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 5, 0.75, 8, 0] }),
    c('sols', 'fill', 'landuse', { 'fill-color': ['match', ['get', 'kind'], ['park', 'forest', 'wood', 'nature_reserve', 'grass', 'meadow', 'golf_course', 'cemetery', 'garden', 'village_green', 'recreation_ground'], T.vert, ['beach', 'sand'], T.sable, ['residential', 'urban_area', 'industrial', 'commercial'], T.ville, T.terre], 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0, 9, 0.9] }),
    c('eau', 'fill', 'water', { 'fill-color': T.eau }, ['==', ['geometry-type'], 'Polygon']),
    c('riviere', 'line', 'water', { 'line-color': T.eau, 'line-width': largeur(6, 0.4, 10, 1.1, 15, 4) }, ['all', ['==', ['geometry-type'], 'LineString'], sorte('river', 'canal', 'stream')]),
    c('bati', 'fill', 'buildings', { 'fill-color': T.bati, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13.5, 0, 15, 1] }, null, { minzoom: 13.5 }),
    ligne('sentier', sorte('path'), T.sentier, [13, 0.5, 18, 3], { minzoom: 13 }),
    ligne('rail', sorte('rail'), T.rail, [8, 0.4, 14, 1.2, 18, 3], { minzoom: 9 }),
    ligne('bord-rue', sorte('minor_road'), T.bord, [13, 1, 15, 5, 18, 20], { minzoom: 13 }),
    ligne('bord-route', sorte('major_road'), T.bord, [9, 1, 12, 3.6, 15, 9, 18, 30], { minzoom: 9 }),
    ligne('bord-grande', sorte('highway'), T.bordGrande, [6, 0.9, 9, 2.4, 12, 4.6, 15, 12, 18, 34], { minzoom: 6 }),
    ligne('rue', sorte('minor_road'), T.route, [11, 0.3, 13, 0.6, 15, 3.4, 18, 17], { minzoom: 11.5 }),
    ligne('route', sorte('major_road'), T.route, [7, 0.3, 9, 0.6, 12, 2.2, 15, 7, 18, 26], { minzoom: 7 }),
    ligne('grande', sorte('highway'), T.grande, [5, 0.3, 9, 1.3, 12, 3, 15, 9.5, 18, 30], { minzoom: 5 }),
    c('frontiere-region', 'line', 'boundaries', { 'line-color': T.region, 'line-width': largeur(5, 0.6, 12, 1.2), 'line-dasharray': [3, 2] }, sorte('region'), { minzoom: Math.max(5, fond.minzoom) }),
    c('frontiere', 'line', 'boundaries', { 'line-color': T.frontiere, 'line-width': largeur(2, 0.5, 6, 1, 12, 1.8) }, sorte('country')),
  ];
}

function couchesDeNoms(n, fond, T, ailleurs) { // les noms d'un fichier, sauf là où un fichier plus fin les écrit déjà
  const s = `f${n}`, hors = (f) => (ailleurs ? ['all', f, ['step', ['zoom'], true, ailleurs.zoom, ['!', ['within', ailleurs.zone]]]] : f);
  const nom = (id, couche, filtre, layout, paint, plus = {}) => ({ id: `${s}-nom-${id}`, type: 'symbol', source: s, 'source-layer': couche, filter: filtre, ...(n > 0 && fond.minzoom ? { minzoom: Math.max(fond.minzoom, plus.minzoom || 0) } : plus), ...(plus.maxzoom ? { maxzoom: plus.maxzoom } : {}),
    layout: { 'text-field': NOM_CARTE, 'text-font': ['Geist-Regular'], 'text-padding': 6, 'text-max-width': 8, ...layout }, paint: { 'text-halo-color': T.halo, 'text-halo-width': 1.4, ...paint } });
  const taille = (...s2) => ['interpolate', ['linear'], ['zoom'], ...s2];
  const lieu = (id, detail, rang, layout, paint, plus) => nom(id, 'places', hors(['all', ['==', ['get', 'kind'], 'locality'], ['match', ['get', 'kind_detail'], detail, true, false], ...rang]), { 'symbol-sort-key': ['-', 0, ['coalesce', ['get', 'population_rank'], 0]], ...layout }, paint, plus);
  return [
    nom('rue', 'roads', hors(['match', ['get', 'kind'], ['major_road', 'minor_road', 'highway'], true, false]), { 'symbol-placement': 'line', 'text-size': taille(14, 10, 18, 13) }, { 'text-color': T.rue }, { minzoom: 14 }),
    nom('eau', 'water', ['all', ['match', ['get', 'kind'], ['ocean', 'sea', 'lake', 'water', 'river'], true, false], ['==', ['geometry-type'], 'Point']], { 'text-size': taille(3, 11, 10, 13), 'text-letter-spacing': 0.12 }, { 'text-color': T.nomEau, 'text-halo-width': 0 }),
    lieu('hameau', ['hamlet', 'isolated_dwelling'], [], { 'text-size': 11 }, { 'text-color': T.petit }, { minzoom: 13 }),
    lieu('village', ['village'], [], { 'text-size': taille(10, 10.5, 15, 14) }, { 'text-color': T.petit }, { minzoom: 10.5 }),
    lieu('ville', ['town'], [], { 'text-size': taille(8, 11, 14, 16) }, { 'text-color': T.nom }, { minzoom: 8 }),
    lieu('grande-ville', ['city'], [['>', ['coalesce', ['get', 'population_rank'], 0], 0]], { 'text-size': taille(4, ['match', ['step', ['coalesce', ['get', 'population_rank'], 0], 0, 11, 1], 1, 12, 10.5], 10, 17), 'text-font': ['Geist-SemiBold'] }, { 'text-color': T.nom }, { minzoom: 3.5 }),
    nom('region', 'places', hors(['==', ['get', 'kind'], 'region']), { 'text-size': 10.5, 'text-transform': 'uppercase', 'text-letter-spacing': 0.14 }, { 'text-color': T.petit }, { minzoom: 5, maxzoom: 7.5 }),
    nom('pays', 'places', hors(['==', ['get', 'kind'], 'country']), { 'text-size': taille(2, 10, 6, 14), 'text-transform': 'uppercase', 'text-letter-spacing': 0.16, 'text-font': ['Geist-SemiBold'] }, { 'text-color': T.petit }, { maxzoom: 6.5 }),
  ];
}

// L'emprise d'un fichier, en polygones, pour que les fichiers plus grossiers n'y écrivent plus leurs noms.
const zoneDe = (f) => f.zone || { type: 'Polygon', coordinates: [[[f.bbox[0], f.bbox[1]], [f.bbox[2], f.bbox[1]], [f.bbox[2], f.bbox[3]], [f.bbox[0], f.bbox[3]], [f.bbox[0], f.bbox[1]]]] };
const polygones = (g) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]);

function styleDeCarte(theme, index, base) {
  const T = TEINTES_CARTE[theme], fonds = index.fonds, sources = {};
  fonds.forEach((f, n) => { sources[`f${n}`] = { type: 'vector', url: `pmtiles://${base}/cartes/${f.fichier}`, ...(n > 0 ? { bounds: f.bbox } : {}) }; });
  const noms = fonds.map((f, n) => {
    const fins = fonds.slice(n + 1); // ceux qui passent par-dessus
    const ailleurs = fins.length ? { zoom: Math.max(1, Math.min(...fins.map((x) => x.minzoom))), zone: { type: 'MultiPolygon', coordinates: fins.flatMap((x) => polygones(zoneDe(x))) } } : null;
    return couchesDeNoms(n, f, T, ailleurs);
  });
  return { version: 8, glyphs: `${base}/carte/polices/{fontstack}/{range}.pbf`, sources,
    layers: [{ id: 'mer', type: 'background', paint: { 'background-color': T.eau } }, ...fonds.flatMap((f, n) => couchesDeFond(n, f, T)), ...noms.flat()] };
}
