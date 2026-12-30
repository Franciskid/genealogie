// L'envol : d'une vue à l'autre, chacun quitte sa place et se pose à la suivante. Le même dessin sert entre l'arbre, la carte et les ancêtres.
// Un départ est une fiche { x, y, w, h, a (opacité), rr (coins), carte (son fond) }, une arrivée un point { x, y, r, c, connu, vu }.

const Envol = (() => {
  const CALME = matchMedia('(prefers-reduced-motion: reduce)');
  const lisse = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2), doux = (t) => Math.max(0, Math.min(1, t)), sCourbe = (t) => t * t * (3 - 2 * t);
  const hasard = (id, k) => { let h = k; for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0; return (h % 1000) / 1000; };
  function fiches() { // chaque fiche de l'arbre visible, en pixels de la scène, avec sa teinte
    const r = new Map(), d = monde.d; if (!d) return r;
    const { x: tx, y: ty, k } = monde.v, css = getComputedStyle(document.documentElement), carteCol = css.getPropertyValue('--carte').trim(), pres = Math.min(1, Math.max(0, (k - 0.26) / 0.24));
    for (const g of d.pos.values()) {
      const x = tx + g.x * k, y = ty + g.y * k, w = g.w * k, h = g.h * k; if (x > monde.l || x + w < 0 || y > monde.h || y + h < 0) continue;
      const role = monde.chemins.get(g.id)?.role, fort = role === 'direct' || role === 'moi', loin = fort ? 1 : role === 'sang' ? 0.84 : 0.36, proche = role === 'moi' ? 1 : role === 'direct' ? 0.34 : role === 'sang' ? 0.17 : 0.05;
      r.set(g.id, { x: x + w / 2, y: y + h / 2, w: Math.max(1.5, w - 2 * k), h: Math.max(1.5, h - k), a: Math.max(0.05, loin + (proche - loin) * pres), rr: (k < 0.2 ? 5 : 7) * k, carte: carteCol });
    }
    return r;
  }
  function preparer(A, B, l, h) {
    const parts = [], c = [l / 2, h / 2], R = Math.hypot(...c) || 1;
    for (const [id, a] of A) {
      const b = B.get(id), col = b?.c || couleurDe(id);
      if (!b || !b.vu) { parts.push({ a, b: null, c: col }); continue; }
      const dx = b.x - a.x, dy = b.y - a.y, dist = Math.hypot(dx, dy), s = (hasard(id, 7) - 0.5) * 0.34;
      // un point de contrôle de côté : des trajectoires qui ne se suivent pas en rang
      parts.push({ a, b, c: col, mx: (a.x + b.x) / 2 - dy * s, my: (a.y + b.y) / 2 + dx * s - dist * 0.08, d: 0.17 * Math.min(1, Math.hypot(a.x - c[0], a.y - c[1]) / R) + 0.07 * hasard(id, 13) });
    }
    return { parts, seuls: [...B].filter(([id, b]) => b.vu && !A.has(id)).map(([, b]) => b) };
  }
  function peindre(c, v, p, l, h, dpr) {
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, l, h);
    const fonds = new Map(), teintes = new Map(), anneaux = new Map(), lot = (m, k) => { let x = m.get(k); if (!x) m.set(k, (x = new Path2D())); return x; };
    const sillages = new Map(), peu = v.parts.length < 200 ? 3.5 : v.parts.length < 900 ? 1.8 : 0.6; // peu de fiches : des points plus gros en vol
    const ou = (q, u) => ({ x: (1 - u) ** 2 * q.a.x + 2 * (1 - u) * u * q.mx + u * u * q.b.x, y: (1 - u) ** 2 * q.a.y + 2 * (1 - u) * u * q.my + u * u * q.b.y });
    const trajet = (q, t) => lisse(doux((t - q.d) / 0.76));
    const forme = (path, x, y, w, h2, rr) => { if (w < 7 && h2 < 7) { path.moveTo(x + w / 2, y); path.arc(x, y, w / 2, 0, 7); } else path.roundRect(x - w / 2, y - h2 / 2, w, h2, Math.min(rr, w / 2, h2 / 2)); };
    for (const q of v.parts) {
      const { a, b } = q;
      if (!b) { const al = doux(1 - p * 2.4); if (al > 0.02) { forme(lot(fonds, `${a.carte}|${al.toFixed(1)}`), a.x, a.y, a.w, a.h, a.rr); forme(lot(teintes, `${q.c}|${(al * a.a).toFixed(1)}`), a.x, a.y, a.w, a.h, a.rr); } continue; }
      const u = trajet(q, p), s = sCourbe(doux((p - q.d) * 3.4)); // la fiche se ramasse en point d'abord, puis file
      const { x, y } = ou(q, u), elan = 2 * peu * Math.sin(Math.PI * u);
      const w = a.w + (2 * b.r - a.w) * s + elan, h2 = a.h + (2 * b.r - a.h) * s + elan, rr = a.rr + (b.r + peu - a.rr) * s;
      if (u > 0.03 && u < 0.985) { const d = ou(q, trajet(q, p - 0.075 * v.sens)), path = lot(sillages, q.c); path.moveTo(d.x, d.y); path.lineTo(x, y); }
      if (s < 1) forme(lot(fonds, `${a.carte}|${(1 - s).toFixed(1)}`), x, y, w, h2, rr);
      const al = a.a + (1 - a.a) * s;
      if (!b.connu && s > 0.99) forme(lot(anneaux, b.c), x, y, w - 1, h2 - 1, rr); else forme(lot(teintes, `${q.c}|${(Math.round(al * 8) / 8 * (b.connu ? 1 : 1 - 0.4 * s)).toFixed(2)}`), x, y, w, h2, rr);
    }
    c.lineCap = 'round'; c.lineWidth = 1 + peu * 0.5; c.globalAlpha = 0.3; for (const [col, path] of sillages) { c.strokeStyle = col; c.stroke(path); }
    for (const [k, path] of fonds) { const [col, al] = k.split('|'); c.globalAlpha = +al; c.fillStyle = col; c.fill(path); }
    for (const [k, path] of teintes) { const [col, al] = k.split('|'); c.globalAlpha = +al; c.fillStyle = col; c.fill(path); }
    c.lineWidth = 1.2; c.globalAlpha = 0.85; for (const [col, path] of anneaux) { c.strokeStyle = col; c.stroke(path); }
    const al = doux((p - 0.62) / 0.36); if (al > 0.01) { const m = new Map(); for (const b of v.seuls) { const x = lot(m, `${b.c}|${b.connu ? 1 : 0.5}`); x.moveTo(b.x + b.r, b.y); x.arc(b.x, b.y, b.r, 0, 7); } for (const [k, path] of m) { const [col, a2] = k.split('|'); c.globalAlpha = al * a2; c.fillStyle = col; c.fill(path); } }
    c.globalAlpha = 1;
  }
  function ouvrir(toile, l, h, dpr) { toile.width = Math.round(l * dpr); toile.height = Math.round(h * dpr); toile.style.width = `${l}px`; toile.style.height = `${h}px`; toile.hidden = false; }
  function fermer(toile) { toile.hidden = true; toile.width = toile.height = 0; } // une toile de la taille de l'écran pèse des mégaoctets
  // Le temps du vol : « montrer(p) » à chaque image, de 0 (départ) à 1 (arrivée), puis « finir ». v.ms : combien il dure. Changer v.sens en route fait rebrousser chemin.
  function lancer(v, encore, montrer, finir) {
    let dernier = null;
    const pas = (t) => {
      if (!encore()) return;
      const dt = dernier == null ? 0 : Math.min(48, t - dernier); dernier = t;
      v.p = doux(v.p + v.sens * dt / (CALME.matches ? 180 : v.ms || 1150)); montrer(v.p);
      if ((v.sens > 0 && v.p >= 1) || (v.sens < 0 && v.p <= 0)) { finir(); return; }
      v.image = requestAnimationFrame(pas);
    };
    v.image = requestAnimationFrame(pas);
  }
  return { CALME, lisse, doux, sCourbe, fiches, preparer, peindre, ouvrir, fermer, lancer };
})();
