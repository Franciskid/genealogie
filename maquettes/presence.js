// Dit au serveur qu'on est toujours là : on se promène dans l'arbre sans rien lui demander, et une visite paraîtrait durer un instant.
// Part au plus une fois par minute, et seulement quand on a fait quelque chose. Avec un nombre de pages ouvertes, jamais lesquelles.
(() => {
  const CADENCE = 60000;
  let vues = 1, actif = false, parti = 0, chemin = location.pathname;
  function envoyer() {
    if (!actif && !vues) return;
    const corps = JSON.stringify({ vues }); vues = 0; actif = false; parti = Date.now();
    fetch('/api/presence', { method: 'POST', keepalive: true, redirect: 'manual', headers: { 'Content-Type': 'application/json', 'X-Genealogie': '1' }, body: corps }).catch(() => {});
  }
  const bouge = () => { actif = true; if (Date.now() - parti >= CADENCE) envoyer(); };
  for (const e of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(e, bouge, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') envoyer(); else bouge(); });
  setInterval(() => { if (actif && Date.now() - parti >= CADENCE) envoyer(); }, CADENCE / 4);
  // Une autre personne ou une autre page : le titre change avec l'adresse.
  new MutationObserver(() => { if (location.pathname !== chemin) { chemin = location.pathname; vues++; bouge(); } }).observe(document.querySelector('title'), { childList: true });
  document.addEventListener('genealogie:pret', envoyer, { once: true });
})();
