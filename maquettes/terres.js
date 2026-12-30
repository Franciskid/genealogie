// Les terres d'Ancien Régime, en option sur la carte (désactivée par défaut).
// Des aplats calmes posés au-dessus du fond de carte, les plus grands derrière ; les petits en approchant. La glissière des années les gouverne.
// Les tracés sont lourds : donnees/terres.json n'est lu qu'une fois l'option allumée ; vies.json dit seulement combien il y en a. carte.js s'en sert : interrupteur, dessiner (et les noms), survoler, cliquer.

var Terres = (() => {
  const CLE = 'genealogie-terres', G = () => LaCarte.G, liste = () => lues || [];
  // Le rang dit l'ordre et à partir de quel zoom la terre paraît ; au-delà de LOIN, seul le trait reste.
  const NIVEAU = { royaume: 0, duché: 1, principauté: 1, comté: 2, marquisat: 3, vicomté: 3, baronnie: 4, seigneurie: 5 };
  const SEUIL = [0, 3.8, 5.4, 6.4, 7.6, 8.4];
  const LOIN = [6.6, 8.2, 9.8, 11.4, 13, 14.5];
  let lecteur = Boolean(relire(CLE)), montre = lecteur;
  let choisie = null, survolee = null, point = null, ici = [], tout = false, cle = '', vues = [], noms = [], carte = null, feuille = null;

  let lues = null, demande = null;
  function charger() { // une fois ; en cas d'échec, on réessaie au prochain allumage
    demande ||= fetch('/donnees/terres.json', { cache: 'no-cache' }).then((x) => (x.ok ? x.json() : Promise.reject(x.status)))
      .then((l) => { lues = l.map((t) => ({ ...t, gens: t.gens.filter((g) => P.has(g.id)) })).filter((t) => t.gens.length); cle = ''; if (actif()) LaCarte.redessiner(); }).catch(() => { demande = null; });
  }
  const connus = () => VIES.terres > 0;
  const actif = () => Boolean(montre && !monde.opt.regions && connus() && etat.vue === 'carte'); // « Régions de France » et les terres ne se mêlent pas
  const bornes = (g) => [g.debut ?? (g.fin != null ? g.fin - 30 : null), g.fin ?? (g.debut != null ? g.debut + 30 : null)];
  const tenait = (g, an) => { const [a, b] = bornes(g); return a != null && a <= an && an <= b; };
  const tenue = (t, an) => an == null || t.gens.some((g) => tenait(g, an));
  function periode(t, an) { // le tracé du temps choisi ; sans année, le plus connu
    const l = t.periodes; if (an == null) return l[t.connue || 0] || l[0];
    const loin = (p) => (an < (p.debut ?? an) ? p.debut - an : an > (p.fin ?? an) ? an - p.fin : 0);
    return l.reduce((m, p) => (loin(p) < loin(m) ? p : m), l[0]);
  }
  const morceaux = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
  const etendue = (g) => { let a = 180, b = 90, c = -180, d = -90; for (const [r] of morceaux(g)) for (const [x, y] of r) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
  const dansAnneau = (r, x, y) => { let oui = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) oui = !oui; return oui; };
  const dedans = (g, x, y) => morceaux(g).some(([ext, ...trous]) => dansAnneau(ext, x, y) && !trous.some((t) => dansAnneau(t, x, y)));

  // Ce qu'on montre maintenant : tenu à l'époque, par quelqu'un qu'on montre, assez grand à ce zoom. Celles de la personne choisie toujours.
  function choix() {
    if (!actif()) return [];
    const z = G().map.getZoom(), an = G().an, s = LaCarte.montres(), ok = LaCarte.retenu();
    const candidates = [];
    for (const t of liste()) {
      const sienne = Boolean(etat.choisi) && t.gens.some((g) => g.id === etat.choisi && (an == null || tenait(g, an)));
      const aNous = t.gens.some((g) => P.has(g.id) && s.has(g.id) && (!ok || ok(g.id)) && (an == null || tenait(g, an)));
      if (!sienne && !aNous) continue;
      const vive = sienne || t.id === choisie || t.id === survolee;
      const p = periode(t, an); if (!p?.geometrie) continue;
      candidates.push({ t, p, n: NIVEAU[t.genre] ?? 5, sienne, vive, geo: p.geometrie });
    }
    // Aux siècles tardifs (XVIIe–XVIIIe), les grands fiefs médiévaux ne sont plus tenus : on abaisse le seuil d'apparition.
    const grandes = candidates.filter((v) => v.n <= 2).length;
    const ecart = an != null && grandes < 6 ? 1.4 : 0;
    return candidates
      .filter((v) => v.vive || z >= SEUIL[v.n] - ecart)
      .sort((a, b) => a.n - b.n || b.p.rayon_km - a.p.rayon_km);
  }

  /* ---------- Sur le fond de carte, sous les gens : les aplats et les frontières ---------- */

  function poser(map) {
    if (map.getSource('terres')) return true;
    const style = map.getStyle(); if (!style?.layers) return false;
    const avant = style.layers.find((c) => c.type === 'symbol')?.id, encre = Titres.encre();
    try {
      map.addSource('terres', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'terres-fond', type: 'fill', source: 'terres', paint: { 'fill-color': encre, 'fill-opacity': ['get', 'f'] } }, avant);
      map.addLayer({ id: 'terres-trait', type: 'line', source: 'terres', filter: ['!', ['get', 'v']], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': encre, 'line-opacity': ['get', 'l'], 'line-width': ['get', 'w'] } }, avant);
      map.addLayer({ id: 'terres-vif', type: 'line', source: 'terres', filter: ['get', 'v'], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': encre, 'line-opacity': 0.95, 'line-width': 2.2 } }, avant);
    } catch { return false; } // le fond change d'habit : on repassera
    cle = ''; return true;
  }
  function teindre(map) {
    const encre = Titres.encre();
    if (map.getLayer('terres-fond')) map.setPaintProperty('terres-fond', 'fill-color', encre);
    if (map.getLayer('terres-trait')) map.setPaintProperty('terres-trait', 'line-color', encre);
    if (map.getLayer('terres-vif')) map.setPaintProperty('terres-vif', 'line-color', encre);
  }
  function peindre() {
    const map = G().map; if (!map) return;
    if (map !== carte) { carte = map; cle = ''; map.on('style.load', () => { cle = ''; requestAnimationFrame(peindre); }); map.on('styledata', () => { if (actif() && !map.getSource('terres')) requestAnimationFrame(peindre); }); }
    const on = actif(); if (on && !lues) charger(); if (!on) { if (choisie) fermer(false); vues = []; if (map.getSource('terres') && cle !== 'rien') { map.getSource('terres').setData({ type: 'FeatureCollection', features: [] }); cle = 'rien'; } return; }
    vues = choix(); if (choisie && !vues.some((v) => v.t.id === choisie)) fermer(false); if (!poser(map)) return;
    const z = map.getZoom(), sombre = monde.sombre, dense = vues.length > 36 ? 0.65 : 1;
    const k = JSON.stringify([sombre, G().an, dense, vues.map((v) => [v.t.id, v.p.debut, v.vive ? 1 : 0, z > LOIN[v.n] ? 1 : 0])]);
    if (k === cle) return;
    cle = k; teindre(map);
    const features = vues.map((v) => {
      const voile = z > LOIN[v.n] ? 0 : 1;
      const base = v.n === 0 ? 0.045 : v.n === 1 ? 0.065 : v.n === 2 ? 0.075 : v.n === 3 ? 0.095 : 0.12;
      const f = v.vive ? (v.n < 2 && z > LOIN[v.n] ? 0.09 : 0.2) : base * dense * voile;
      const l = v.vive ? 0.95 : (voile ? (v.n === 0 ? 0.58 : v.n <= 2 ? 0.5 : 0.56) : 0.3) * (dense < 1 ? 0.85 : 1);
      const w = v.n === 0 ? 1.35 : v.n <= 2 ? 1.05 : 0.95;
      return { type: 'Feature', geometry: v.geo, properties: { v: v.vive, f: +(f * (sombre ? 1.25 : 1)).toFixed(3), l: +l.toFixed(2), w } };
    });
    map.getSource('terres').setData({ type: 'FeatureCollection', features });
  }

  /* ---------- Les noms, dans le caractère des titres, là où il reste de la place ---------- */

  const libelle = (t) => {
    const n = t.nom;
    let m = n.match(/^(\S+) (de |d’|du |des )(.+?), puis (\S+)$/); if (m) return `${maj(m[4])} ${m[2]}${m[3]}`;
    m = n.match(/^(\S+) .+?, puis (de |d’)(.+)$/); if (m) return `${m[1]} ${m[2]}${m[3]}`;
    m = n.match(/^.+?, puis (\S+) (.*)$/); return m ? `${maj(m[1])} ${m[2]}` : n;
  };
  function ecrire(c, coul, boites) {
    noms = []; if (!vues.length) return;
    const map = G().map, z = map.getZoom(), croise = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    let reste = petit() ? 9 : 26; const marge = LaCarte.marges();
    const ordre = [...vues].sort((a, b) => b.vive - a.vive || a.n - b.n || b.t.gens.length - a.t.gens.length);
    const dits = LaCarte.G.noms.map((n) => (Titres.actif() && !n.g.visages && n.g.titres?.mots[0]) || '').join(' · ');
    c.save(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const v of ordre) {
      if (!reste && !v.vive) continue;
      const taille = Math.max(12, (petit() ? 13.5 : 14.5) - v.n * 0.55); c.font = `italic ${v.vive ? 600 : 400} ${taille}px ${coul.titrePolice}`;
      const mot = libelle(v.t), propre = mot.replace(/^\S+ (?:de |d’|du |des )?/, '');
      if (!v.vive && dits.includes(propre)) continue; // le nuage voisin le dit déjà
      const w = c.measureText(mot).width / 2 + 3, H = taille + 2;
      const [x0, y0, x1, y1] = etendue(v.geo), a = map.project([x0, y1]), b = map.project([x1, y0]), large = b.x - a.x, haut = b.y - a.y;
      const petite = v.p.rayon_km <= 12;
      if (!v.vive && (petite ? large < 14 : large < w * 1.35 || (z > LOIN[v.n] + 1.5 && v.n < 3))) continue;
      const q = map.project(v.p.point);
      const essais = petite
        ? [[q.x, b.y + H / 2 + 2], [q.x, a.y - H / 2 - 2], [b.x + w + 3, q.y], [a.x - w - 3, q.y]]
        : [[q.x, q.y], [q.x, q.y - haut * 0.18], [q.x, q.y + haut * 0.18], [q.x - large * 0.16, q.y], [q.x + large * 0.16, q.y], [q.x, q.y - haut * 0.32], [q.x, q.y + haut * 0.32]];
      for (const [x, y] of essais) {
        const r = [x - w, y - H / 2, x + w, y + H / 2];
        if (r[0] < 4 || r[2] > G().l - 4 || r[1] < marge.top - 30 || r[3] > G().h - (petit() ? marge.bottom - 30 : 60) || boites.some((o) => croise(o, r))) continue;
        boites.push(r); noms.push({ boite: r, id: v.t.id }); reste = Math.max(0, reste - 1);
        c.globalAlpha = v.vive ? 1 : 0.82; c.strokeStyle = coul.fond; c.lineWidth = 3.5; c.strokeText(mot, x, y); c.fillStyle = coul.titre; c.fillText(mot, x, y);
        break;
      }
    }
    c.restore();
  }
  function dessiner(c, coul, boites) { peindre(); if (boites && actif()) ecrire(c, coul, boites); else noms = []; if (feuille && !actif()) fermer(false); }

  /* ---------- Désigner une terre ---------- */

  const de1 = (id) => liste().find((t) => t.id === id);
  function sous(p) { // toutes celles qui sont sous le doigt, la plus précise d'abord
    const n = noms.find((x) => p.x >= x.boite[0] - 4 && p.x <= x.boite[2] + 4 && p.y >= x.boite[1] - 5 && p.y <= x.boite[3] + 5), m = G().map.unproject(p);
    const l = vues.filter((v) => dedans(v.geo, m.lng, m.lat)).sort((a, b) => a.p.rayon_km - b.p.rayon_km).map((v) => v.t.id);
    return n ? [n.id, ...l.filter((id) => id !== n.id)] : l;
  }
  const annees = (t, an) => {
    if (an != null) { const p = periode(t, an); if (p.geometrie && p.debut && p.fin) return `Tracé des années ${p.debut} à ${p.fin}`; }
    const d = t.gens.map((g) => g.debut).filter(Boolean), f = t.gens.map((g) => g.fin).filter(Boolean); if (!d.length) return 'Dates inconnues';
    const a = Math.min(...d), b = Math.max(...f, ...d), vague = t.gens.some((g) => g.approx && (g.debut === a || g.fin === b));
    return `Aux nôtres ${vague ? 'vers ' : 'de '}${a}${b > a ? `${vague ? ' – ' : ' à '}${b}` : ''}`;
  };
  const trace = (t) => (t.precision === 'approché' ? 'Tracé approché' : 'Limites historiques');

  function survoler(e, bulle) {
    if (!actif()) return false;
    const id = sous(e.point)[0] || null; if (id !== survolee) { survolee = id; LaCarte.G.map.triggerRepaint(); }
    if (!id) return false;
    const t = de1(id); G().map.getCanvas().style.cursor = 'pointer';
    if (G().bulleCle !== `t-${id}` || bulle.hidden) { G().bulleCle = `t-${id}`; bulle.innerHTML = `<b class="titre-mot">${html(libelle(t))}</b><br><span>${html(annees(t, G().an))}</span><br><span>${trace(t)}</span>`; }
    bulle.hidden = false; const r = $('#carte').getBoundingClientRect(), X = r.left + e.point.x, Y = r.top + e.point.y;
    bulle.style.transform = `translate(${Math.max(8, X + 16 + bulle.offsetWidth > innerWidth - 8 ? X - 16 - bulle.offsetWidth : X + 16)}px,${Math.max(8, Math.min(Y + 14, innerHeight - bulle.offsetHeight - 8))}px)`;
    return true;
  }
  function cliquer(e) {
    if (!actif()) return false;
    const l = sous(e.point); if (!l.length) { if (!choisie) return false; fermer(); return true; }
    point = { x: e.point.x, y: e.point.y }; ici = l; ouvrir(l[0]); return true;
  }
  function fiche(t) {
    const an = G().an, gens = t.gens.filter((g) => P.has(g.id)).sort((a, b) => (an != null ? tenait(b, an) - tenait(a, an) : 0) || (a.debut || 9999) - (b.debut || 9999));
    const vus = tout ? gens : gens.slice(0, 4), autres = ici.filter((id) => id !== t.id).map(de1).filter(Boolean).slice(0, 4);
    const quand = (g) => { const x = g.debut && g.fin && g.fin !== g.debut ? `${g.debut}–${g.fin}` : String(g.debut || g.fin || ''); return `${x && g.approx ? 'vers ' : ''}${x}${an != null && tenait(g, an) ? `${x ? ', ' : ''}la tenait en ${an}` : ''}`; };
    const src = sourcesHtml(t.sources);
    return `<button type="button" class="t-fermer" aria-label="Fermer"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg></button>
      <h2 class="titre-mot">${html(libelle(t))}</h2><p class="t-dates">${html(annees(t, null))} · ${trace(t).toLowerCase()}</p>
      <p class="t-resume">${typo(t.resume)}${t.confiance === 'possible' ? ' <em>Rattachement à confirmer.</em>' : ''}</p>
      <h3>${gens.length > 1 ? 'Qui l’a tenue' : 'Tenue par'}${gens.length > 1 ? ` <span>${gens.length}</span>` : ''}</h3>
      <div class="t-gens">${vus.map((g) => ligne(g.id, html(quand(g)))).join('')}</div>
      ${gens.length > vus.length ? `<button type="button" class="t-plus">Voir les ${gens.length}</button>` : ''}
      ${autres.length ? `<p class="t-aussi">Aussi ici ${autres.map((x) => `<button type="button" data-terre="${html(x.id)}">${html(libelle(x))}</button>`).join('')}</p>` : ''}
      ${src ? `<details><summary>Les sources</summary><ul class="h-sources">${src}</ul></details>` : ''}`;
  }
  function placer() { // près de l'endroit touché ; au téléphone, en haut, le volet restant en bas
    if (!feuille) return;
    if (petit()) { feuille.style.cssText = ''; feuille.style.top = `${LaCarte.marges().top - 14}px`; return; }
    const l = G().l, h = G().h, w = feuille.offsetWidth, H = feuille.offsetHeight, x = point.x + 22 + w > l - 70 ? point.x - 22 - w : point.x + 22;
    feuille.style.left = `${Math.max(12, x)}px`; feuille.style.top = `${Math.max(76, Math.min(point.y - 60, h - H - 84))}px`;
  }
  function ouvrir(id) {
    const t = de1(id); if (!t) return; if (window.Maisons?.choisi()) Maisons.reculer(); if (petit() && $('#cote')?.classList.contains('haut')) volet(false);
    choisie = id; tout = false; $('#bulle2').hidden = true;
    if (!feuille) {
      feuille = document.createElement('div'); feuille.className = 'carte-terre'; feuille.setAttribute('role', 'dialog'); $('#carte').append(feuille);
      feuille.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.classList.contains('t-fermer')) fermer(); else if (b.classList.contains('t-plus')) { tout = true; montrer1(); } else if (b.dataset.terre) { choisie = b.dataset.terre; tout = false; montrer1(); G().map.triggerRepaint(); }
        else if (b.dataset.id) { const x = b.dataset.id; fermer(); LaCarte.choisir(x); }
      });
    }
    montrer1(); G().map.triggerRepaint();
  }
  function montrer1() { const t = de1(choisie); feuille.setAttribute('aria-label', t.nom); feuille.innerHTML = fiche(t); feuille.scrollTop = 0; placer(); }
  function fermer(redessine = true) { choisie = survolee = null; feuille?.remove(); feuille = null; if (redessine) G().map?.triggerRepaint(); }

  /* ---------- L'option sur la carte (désactivée par défaut) ---------- */

  function regler1(oui) {
    montre = lecteur = Boolean(oui); retenir(CLE, lecteur);
    if (!montre) fermer(false);
    LaCarte.redessiner();
    if (window.suivreAdresse) suivreAdresse();
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && feuille && actif()) { e.stopPropagation(); e.preventDefault(); fermer(); } }, true);

  if (typeof PARAMETRES_VUE !== 'undefined') PARAMETRES_VUE.push({
    ecrire(q, c) {
      if (etat.vue !== 'carte') return;
      if (montre || (!c.copie && lecteur)) q.set('terres', montre ? '1' : '0');
    },
    lire(q, c) {
      const v = q.get('terres'), lu = v === '1' ? true : v === '0' ? false : null;
      montre = lu == null ? (!c.exact && lecteur) : lu;
      if (!montre) fermer(false);
    },
  });

  return { dedans, actif, connus, montre: () => montre, regler: regler1, dessiner, survoler, cliquer, fermer, voir: (id) => { const t = de1(id); if (!t || !actif()) return; point = G().map.project(periode(t, G().an).point); ici = [id]; ouvrir(id); } };
})();
