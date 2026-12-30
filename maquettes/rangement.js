// L'arbre se range ici, à côté de la page (un « worker ») : elle reste vive pendant ce temps. Ni nom, ni date, ni récit : seulement qui descend de qui, et l'année qui sert à ranger.
// Reçoit { gens } puis { n, … } (voir « arranger » dans monde.js) ; une nouvelle demande remplace la précédente. Rend { n, part } pour la barre, { n, recette, fini } quand un arbre est prêt.
importScripts('/vendor/d3.min.js', '/parente.js', '/monde.js');
var P = new Map(), F = [];
let ids = [], n = 0, travail = null, dit = 0;
const TRANCHE = 60;

onmessage = ({ data }) => {
  if (data.gens) { ({ P, F } = deplierGens(data.gens)); ids = data.gens.ids; travail = dernier = null; Object.assign(recherches, { cle: null, c: null, fin: null }); calculerChemins.dernier = null; return; }
  const libre = !travail; n = data.n; travail = arranger({ ...data, S: ensemble(data.S) }); if (libre) pas();
};
let dernier = null; // le même ensemble deux fois de suite garde ce qu'on en a déjà calculé
const ensemble = (l) => { const m = l.join(); if (dernier?.m !== m) dernier = { m, S: new Set(Array.from(l, (i) => ids[i])) }; return dernier.S; };
function pas() {
  const t = performance.now();
  while (travail && performance.now() - t < TRANCHE) {
    const { value: v, done } = travail.next(); if (done) { travail = null; break; }
    if (v.part == null) postMessage({ n, ...v }); else if (performance.now() - dit > 100) { dit = performance.now(); postMessage({ n, part: v.part }); }
  }
  if (travail) setTimeout(pas); // une demande arrivée entre-temps passe d'abord
}
