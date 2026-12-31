// L'application s'installe : une icône sur l'écran d'accueil, et le site en plein écran (voir manifest.webmanifest et sw.js).
(() => {
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('/sw.js?v=20261231a').catch(() => {});

  // La barre du téléphone prend la couleur du thème choisi sur le site.
  const barre = document.querySelector('meta[name="theme-color"]');
  const teinter = () => { barre.content = getComputedStyle(document.documentElement).getPropertyValue('--fond').trim() || '#f7f7f8'; };
  new MutationObserver(teinter).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); teinter();

  const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const pomme = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let invite = null, mot = null;
  const possible = () => !installee() && Boolean(invite || pomme);

  function fermer() { mot?.remove(); mot = null; try { localStorage.setItem('genealogie-installer', 'vu'); } catch {} }
  function proposer() {
    if (mot || !possible()) return;
    mot = document.createElement('div'); mot.id = 'installer'; mot.setAttribute('role', 'status');
    mot.innerHTML = invite ? '<img src="/icone-192.png" alt="" width="40" height="40"><p><b>Installer l’application</b><span>L’arbre s’ouvre depuis votre écran d’accueil.</span></p><button type="button" class="fort" data-oui>Installer</button><button type="button" data-non aria-label="Fermer">×</button>'
      : '<img src="/icone-192.png" alt="" width="40" height="40"><p><b>Installer l’application</b><span>Dans Safari, touchez <svg viewBox="0 0 16 16" role="img" aria-label="Partager"><path d="M8 10V1.800M5.200 4.400 8 1.700l2.800 2.700M5 7H3.200v7.200h9.600V7H11"/></svg> puis « Sur l’écran d’accueil ».</span></p><button type="button" data-non aria-label="Fermer">×</button>';
    mot.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if ('oui' in b.dataset) demander(); else fermer(); });
    document.body.append(mot);
  }
  async function demander() { const i = invite; invite = null; fermer(); if (i) { i.prompt(); await i.userChoice.catch(() => {}); } }

  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); invite = e; uneFois(); });
  addEventListener('appinstalled', () => { invite = null; fermer(); });
  // Sur un téléphone, on le propose une seule fois ; ensuite, c'est dans le menu.
  let pret = false;
  function uneFois() { let vu = null; try { vu = localStorage.getItem('genealogie-installer'); } catch { vu = 'vu'; } if (pret && !vu && matchMedia('(pointer: coarse)').matches) proposer(); }
  document.addEventListener('genealogie:pret', () => setTimeout(() => { pret = true; uneFois(); }, 8000), { once: true });

  const faire = () => (invite ? demander() : proposer());
  window.Installation = { possible, faire }; // la feuille « Plus » du téléphone s’en sert aussi
  const action = () => [{ groupe: 'plus', texte: 'Installer l’application', icone: 'M8 2v7.500M5 6.800 8 9.800l3-3M2.800 11v2.700h10.400V11', si: possible, faire }];
  ajouterActions('toile', action); ajouterActions('page', action);
})();
