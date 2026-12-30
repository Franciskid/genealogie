(() => {
  const f = document.getElementById('f');
  const ez = document.getElementById('err-zone');
  if (!f) return;
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    ez.innerHTML = '';
    const btn = f.querySelector('button[type="submit"]');
    const txt = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Connexion…';
    const body = Object.fromEntries(new FormData(f).entries());
    try {
      const r = await fetch(f.dataset.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Genealogie': '1' },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        const div = document.createElement('div');
        div.className = 'err';
        div.setAttribute('role', 'alert');
        div.textContent = d.erreur || 'Erreur lors de la connexion.';
        ez.replaceChildren(div);
        btn.disabled = false;
        btn.textContent = txt;
        return;
      }
      if (d.doit_changer) {
        location.assign('/login?changer=1&next=' + encodeURIComponent(f.dataset.next || '/'));
        return;
      }
      location.assign(f.dataset.next || '/');
    } catch {
      const div = document.createElement('div');
      div.className = 'err';
      div.setAttribute('role', 'alert');
      div.textContent = 'Le serveur ne répond pas.';
      ez.replaceChildren(div);
      btn.disabled = false;
      btn.textContent = txt;
    }
  });
  f.querySelector('input')?.focus();
})();
