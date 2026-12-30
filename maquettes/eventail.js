// Sur l'éventail, faire défiler à deux doigts ou à la molette rapproche vers le pointeur, comme pincer. Ailleurs, la page défile.
// Un geste appartient à un seul : commencé sur la page, il la fait défiler même si l'éventail passe sous le pointeur ;
// commencé sur l'éventail, il ne fait pas partir la page avec son élan. Tout vu, un nouveau geste vers le bas revient à la page.
const EVENTAIL = { e: null, aQui: null, dernier: -1e9, vise: null, point: null, image: 0, trop: 0, k0: 1, max: 9 }; // max : jusqu'où s'approcher, plus loin quand on montre plus de générations (ancetres-page.js)
const echelleEventail = () => d3.zoomTransform(EVENTAIL.e.noeud).k, bornerZoom = (k) => Math.max(1, Math.min(EVENTAIL.max, k));
function poserZoom(k) { const { svg, zoom, limites } = EVENTAIL.e; zoom.translateExtent(limites()); svg.interrupt().call(zoom.scaleTo, k, EVENTAIL.point); }
function glisserZoom() { // un cran de molette est grand : on y va en quelques images
  const E = EVENTAIL; E.image = 0; if (E.vise == null || !E.e.noeud.isConnected) return;
  const a = echelleEventail(), b = Math.abs(Math.log(E.vise / a)) < 0.006 ? E.vise : a * (E.vise / a) ** 0.28;
  poserZoom(b); if (b === E.vise) E.vise = null; else E.image = requestAnimationFrame(glisserZoom);
}
// Ce geste est-il pour l'éventail ? Pincer, toujours ; défiler, tant qu'il reste quelque chose à y faire.
function pourEventail(ev, dx, dy) {
  const { zone, plein } = EVENTAIL.e; if (ev.ctrlKey || ev.metaKey || plein()) return true;
  const pres = echelleEventail() > 1.01 || (EVENTAIL.vise ?? 1) > 1.01;
  if (Math.abs(dx) > Math.abs(dy)) return pres;
  if (dy > 0) return pres;
  const page = $('#stats'); return pres || page.scrollTop < 1 || zone.getBoundingClientRect().top >= page.getBoundingClientRect().top - 24; // l'éventail caché à moitié : on remonte d'abord jusqu'à lui
}
$('#stats').addEventListener('wheel', (ev) => {
  const E = EVENTAIL; if (!E.e?.noeud.isConnected) return;
  const unite = ev.deltaMode === 1 ? 36 : ev.deltaMode ? innerHeight * 0.8 : 1, dx = ev.deltaX * unite, dy = ev.deltaY * unite, dedans = Boolean(ev.target.closest?.('.cadre-eventail'));
  if (ev.timeStamp - E.dernier > 180) { E.aQui = null; E.trop = 0; } E.dernier = ev.timeStamp;
  if (!E.aQui && (dx || dy)) E.aQui = dedans && pourEventail(ev, dx, dy) ? 'eventail' : 'page';
  if (dedans && (ev.ctrlKey || ev.metaKey)) E.aQui = 'eventail'; // pincer n'est jamais un défilement
  if (E.aQui !== 'eventail' || (!dedans && !E.e.plein())) { if (E.aQui === 'eventail' && ev.cancelable) ev.preventDefault(); return; }
  ev.preventDefault();
  const k = E.vise ?? echelleEventail(), pince = ev.ctrlKey || ev.metaKey;
  if (!pince && Math.abs(dx) > Math.abs(dy)) { const u = 1 / E.e.noeud.getScreenCTM().a, t = echelleEventail(); E.e.zoom.translateExtent(E.e.limites()); E.e.svg.call(E.e.zoom.translateBy, (-dx * u) / t, (-dy * u) / t); return; }
  if (!pince && dy > 0 && k <= 1.001) { // il continue vers le bas, bien après que tout est vu : la page suit
    E.trop += dy; if (E.trop > 420 && !E.e.plein()) $('#stats').scrollTop += dy; return;
  }
  E.trop = 0; E.point = d3.pointer(ev, E.e.noeud);
  const but = bornerZoom(k * 2 ** (-Math.max(-240, Math.min(240, dy)) * (pince ? 0.012 : 0.0032)));
  if (Math.abs(dy) >= 50 && !monde.calme.matches) { E.vise = but; E.image ||= requestAnimationFrame(glisserZoom); } else { E.vise = null; poserZoom(but); }
}, { passive: false, capture: true });

// Safari, sur Mac, dit le pincement du pavé tactile par des gestes, pas par la molette. Au doigt, d3 s'en charge.
function brancherEventail(e) {
  EVENTAIL.e = e; EVENTAIL.vise = null;
  const pince = (ev) => {
    if (TACTILE.matches) return; ev.preventDefault();
    if (ev.type === 'gesturestart') EVENTAIL.k0 = echelleEventail(); else if (ev.type === 'gesturechange') { EVENTAIL.vise = null; EVENTAIL.point = d3.pointer(ev, e.noeud); poserZoom(bornerZoom(EVENTAIL.k0 * ev.scale)); }
  };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) e.noeud.addEventListener(t, pince);
}
