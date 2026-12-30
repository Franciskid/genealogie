// Les titres : roi, duc, marquis, comte, vicomte, baron, seigneur… Un réglage les écrit à côté des noms, partout : l'arbre, la carte, les ancêtres, les fiches, les listes.
// Sur la carte, vue de loin, ils passent devant : les nuages se nomment par leurs plus grands titres, et les familles se rangent par titre plutôt que par nombre.
// Tout vient de « titres » dans donnees/vies.json. Sans eux, le réglage reste caché.

var Titres = (() => {
  const RANGS = ['empereur', 'roi', 'prince', 'souverain', 'duc', 'marquis', 'comte', 'vicomte', 'baron', 'seigneur', 'chevalier', 'ecuyer', 'sieur']; // un comte souverain (Toulouse, Flandre) passe avant un duc
  const GRANDS = RANGS.indexOf('seigneur'), RIEN = 99;
  const de1 = (id) => VIES.titres?.[id], actif = () => Boolean(monde.opt.titres && VIES.titres), connus = () => Boolean(VIES.titres && Object.keys(VIES.titres).length);
  const rang = (id) => { const t = de1(id); if (!t) return RIEN; const i = RANGS.indexOf(t.souverain && t.rang === 'comte' ? 'souverain' : t.rang); return i < 0 ? RIEN : i; };
  const lisible = (t) => t && (etat.vue !== 'carte' || t.terre);
  const mot = (id) => (actif() && lisible(de1(id)) ? maj(de1(id).titre) : ''); // « Duc de Bourbon », ou rien
  const doux = (id) => { const t = mot(id); return t ? `<em class="titre">${html(t)}</em>` : ''; };
  // En tête d'une case ou d'une fiche, le titre prend la place du nom. « court » : abrégé, pour les cases étroites ; « nom » : à redire seulement si la terre ne le dit pas.
  const COURTS = { comte: 'Cte', comtesse: 'Ctesse', marquis: 'Mis', marquise: 'Mise', vicomte: 'Vte', vicomtesse: 'Vtesse', baron: 'Bon', baronne: 'Bonne', seigneur: 'Sgr', coseigneur: 'Cosgr', duc: 'Dc', duchesse: 'Dsse', prince: 'Pce', princesse: 'Pcesse', chevalier: 'Chr', sieur: 'Sr' };
  const enMots = (s) => ` ${String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;
  function tete(id) { // null : pas de titre, ou un titre sans terre, qui ne remplace pas un nom
    const long = mot(id), t = long && de1(id); if (!t?.terre) return null;
    const nom = P.get(id).nom, court = long.replace(/^\S+/, (x) => COURTS[x.toLowerCase()] || x);
    return { long, court, nom: nom && !enMots(t.titre).includes(enMots(sansParticule(nom))) ? nomAffiche(nom) : '' };
  }
  // Dans la fiche : le titre, ses années, les autres titres, et s'il reste à confirmer.
  function fiche(id) {
    if (!actif()) return '';
    const p = P.get(id), pere = p.famille?.pere, a = de1(pere), t = de1(id);
    if (!t && p.sexe === 'M' && estDecede(p) && p.vivant !== true && lisible(a)) {
      const mort = p.mort && P.get(pere).mort && p.mort < P.get(pere).mort;
      const autre = enfantsDe(pere).find((x) => x !== id && P.get(x)?.sexe === 'M' && lisible(de1(x)));
      const frere = autre && `Son frère${p.ne && P.get(autre).ne && P.get(autre).ne < p.ne ? ' aîné' : ''}, ${nomComplet(autre)}, ${['déduit', 'probable', 'possible'].includes(de1(autre).confiance) ? 'aurait porté' : 'portait'} le titre de ${de1(autre).titre}.`;
      const raison = [mort && 'Il est mort avant son père.', a.succession?.[id] || frere].filter(Boolean).join(' ') || 'Transmission non établie, raison inconnue.';
      return `<p class="titre-noble"><small>Son père portait le titre de ${html(a.titre)}. ${raison}</small></p>`;
    }
    if (!lisible(t)) return '';
    const debut = t.debut, fin = t.fin, ans = debut && fin ? `de ${debut} à ${fin}` : debut ? `depuis ${debut}` : fin ? `jusqu’en ${fin}` : '';
    const origine = t.confiance === 'déduit' ? 'Titre déduit de la filiation, sans source directe' : t.confiance === 'possible' ? 'Titre à confirmer' : '';
    const changement = lisible(a) && a.titre !== t.titre && t.par !== 'mariage' ? `Son père portait le titre de ${a.titre}. ` : '';
    const pourquoi = changement + (t.pourquoi || ''), suite = [ans, origine].filter(Boolean).join(' · ');
    return `<p class="titre-noble">${html(maj(t.titre))}${suite ? ` <small>${html(suite)}</small>` : ''}${pourquoi ? `<small class="transmission">${html(pourquoi)}</small>` : ''}${t.autres?.length && etat.vue !== 'carte' ? `<small class="autres">Aussi ${html(t.autres.slice(0, 4).join(', '))}</small>` : ''}</p>`;
  }
  // Les plus grands titres d'un groupe, réunis quand plusieurs l'ont porté : « Ducs de Bourbon ». Jamais sans le « de quoi », ni par seul mariage.
  function grands(ids, n = 2) {
    const par = new Map();
    for (const id of ids) { const r = rang(id), t = de1(id); if (r > GRANDS || !t.terre || t.par === 'mariage') continue; const cle = `${t.rang}|${t.terre}`, x = par.get(cle) || { r, t, l: [] }; x.l.push(id); par.set(cle, x); }
    if (!par.size) return null; const l = [...par.values()].sort((a, b) => a.r - b.r || b.l.length - a.l.length);
    return { rang: l[0].r, mots: l.slice(0, n).map((x) => maj(x.l.length > 1 && x.t.pluriel ? x.t.pluriel : x.t.titre)), gens: l[0].l };
  }
  // Les noms de famille d'un groupe, du plus titré au moins titré ; à titre égal, le plus porté.
  function rangerNoms(ids, noms) {
    const r = new Map(); for (const id of ids) { const n = P.get(id).nom, t = de1(id); if (!n || !t?.terre || t.par === 'mariage') continue; const c = chefDe(n), x = rang(id); if (x < (r.get(c) ?? RIEN)) r.set(c, x); }
    return [...noms].sort((a, b) => (r.get(a[0]) ?? RIEN) - (r.get(b[0]) ?? RIEN) || b[1] - a[1]).map(([n, k]) => [n, k, r.get(n) ?? RIEN]);
  }
  // Leur encre et leur caractère, réglés dans style.css. La toile les relit à chaque changement de thème.
  const lu = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(); let face = '';
  const police = () => face || (face = lu('--titre-police') || 'Georgia, serif'), encre = () => lu('--titre-c');
  // Sur une case de couleur : un ton crème ou brun, rapproché de l'encre des noms jusqu'à se lire (4,5 pour 1).
  const clarte = (c) => c.map((v) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0), contraste = (a, b) => { const x = clarte(a), y = clarte(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  function surCase(fond) {
    const clair = 0.299 * fond[0] + 0.587 * fond[1] + 0.114 * fond[2] > 158, but = clair ? [16, 18, 20] : [255, 255, 255], ton = clair ? [72, 47, 8] : [255, 232, 180]; let c = ton;
    for (let t = 0.2; t <= 1 && contraste(c, fond) < 4.5; t += 0.2) c = ton.map((v, i) => Math.round(v + (but[i] - v) * t));
    return `rgb(${c.join(',')})`;
  }

  monde.titreDe = mot; monde.teteDe = tete; // la fiche de l'arbre
  return { actif, connus, rang, mot, tete, doux, fiche, grands, rangerNoms, police, encre, surCase, RIEN };
})();
