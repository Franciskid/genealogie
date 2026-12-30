// La page « Visites » : l'activité des 90 derniers jours, chacun, puis visite par visite.
// Les données viennent de /api/visites (visites.py) ; « o », ce que la page d'administration prête (voir admin.js).

const dureeDe = (secondes) => { const min = Math.round(secondes / 60); return min < 1 ? 'moins d’une minute' : min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`; };
const dureeVisite = (v) => dureeDe((new Date(v.fin) - new Date(v.debut)) / 1000);
const appareilsDe = (v) => v.appareils.join(' puis ');

function vueVisites(o) {
  const V = { liste: [], suite: false, total: 0, personnes: [], debuts: [], enregistre: true, qui: '', tour: 0, lu: false };

  async function lire(plus) {
    const tour = ++V.tour, q = new URLSearchParams({ nombre: 50 });
    if (V.qui) q.set('qui', V.qui);
    if (plus) q.set('avant', V.liste.at(-1).n); else q.set('graphe', '1');
    const d = await o.api(`/api/visites?${q}`); if (tour !== V.tour) return false;
    V.liste = plus ? [...V.liste, ...d.visites] : d.visites;
    Object.assign(V, { suite: d.suite, total: d.total, personnes: d.personnes, enregistre: d.enregistre, lu: true }, d.debuts && { debuts: d.debuts });
    return true;
  }

  /* ---------- L'activité jour par jour ---------- */

  const jours = () => { // les 90 derniers jours, aujourd'hui compris
    const compte = new Map(); for (const x of V.debuts) { const k = new Date(x).toDateString(); compte.set(k, (compte.get(k) || 0) + 1); }
    return Array.from({ length: 90 }, (_, i) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 89 + i); return { d, n: compte.get(d.toDateString()) || 0 }; });
  };
  const leJour = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  function graphe() {
    const l = jours(), maxi = Math.max(1, ...l.map((j) => j.n)), somme = l.reduce((s, j) => s + j.n, 0), dit = somme ? `${pluriel(somme, 'visite')} en 90 jours, au plus ${maxi} en un jour` : 'Aucune visite en 90 jours';
    const mois = l.map((j, i) => (j.d.getDate() === 1 && i < 84 ? `<span style="left:${(i / 90) * 100}%">${j.d.toLocaleDateString('fr-FR', { month: 'short' })}</span>` : '')).join('');
    return `<figure class="graphe"><figcaption data-lu="${html(dit)}">${html(dit)}</figcaption>
      <svg viewBox="0 0 900 72" preserveAspectRatio="none" role="img" aria-label="${html(dit)}">${l.map((j, i) => (j.n ? `<rect x="${i * 10 + 1}" width="8" y="${72 - Math.max(3, (j.n / maxi) * 70)}" height="${Math.max(3, (j.n / maxi) * 70)}" rx="1.500"/>` : '')).join('')}</svg>
      <div class="mois" aria-hidden="true">${mois}</div></figure>`;
  }
  function viser(e) { // sous le pointeur ou le doigt : quel jour, combien
    const svg = e.target.closest('.graphe svg'), fig = e.currentTarget.querySelector('figcaption'); if (!fig) return;
    if (!svg) { if (e.type === 'pointermove') fig.textContent = fig.dataset.lu; return; }
    const r = svg.getBoundingClientRect(), j = jours()[Math.max(0, Math.min(89, Math.floor(((e.clientX - r.left) / r.width) * 90)))];
    fig.textContent = `${maj(leJour(j.d))} : ${j.n ? pluriel(j.n, 'visite') : 'aucune visite'}`;
  }

  /* ---------- Chacun ---------- */

  const venu = (p) => `Dernière visite ${o.moment(p.derniere)}`;
  function chacun() {
    const connus = new Set(V.personnes.map((p) => p.qui.toLowerCase())), jamais = (o.comptes()?.comptes || []).filter((c) => !connus.has((c.identifiant || '').toLowerCase()));
    const rangs = V.personnes.map((p) => `<li><button type="button" data-qui="${html(p.qui)}" aria-pressed="${V.qui === p.qui}"><b>${html(o.nomCompte(p.qui, p.nom))}</b><span>${venu(p)}</span><span>${pluriel(p.visites, 'visite')}, ${dureeDe(p.duree)} en tout, la première le ${new Date(p.premiere).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span></button></li>`)
      .concat(jamais.map((c) => `<li class="jamais"><div><b>${html(o.nomCompte(c.identifiant))}</b><span>Aucune visite pour l’instant</span></div></li>`));
    return rangs.length ? `<ul class="personnes">${rangs.join('')}</ul>` : '<p class="vide">Personne n’est encore venu.</p>';
  }

  /* ---------- Une par une ---------- */

  const ligne = (v) => `<li><time datetime="${html(v.debut)}">${o.heure(v.debut)}</time><b>${html(o.nomCompte(v.qui, v.nom))}</b><span>${dureeVisite(v)}${v.vues ? `, ${pluriel(v.vues, 'page')}` : ''}</span><span>${html(appareilsDe(v))}</span></li>`;
  function liste() {
    const jours2 = d3.groups(V.liste, (v) => o.jour(v.debut));
    return `${V.qui ? `<p class="cible">Les visites de <b>${html(o.nomCompte(V.qui, V.personnes.find((p) => p.qui === V.qui)?.nom))}</b> <button type="button" class="bouton" data-qui="">Tout le monde</button></p>` : ''}
      ${jours2.length ? jours2.map(([j, l]) => `<div class="jour"><h4>${j}</h4><ul class="venues">${l.map(ligne).join('')}</ul></div>`).join('') : '<p class="vide">Aucune visite pour l’instant. Chaque venue sur le site apparaîtra ici.</p>'}
      ${V.suite ? '<button type="button" class="bouton plus-visites" data-plus-visites>Voir les visites plus anciennes</button>' : ''}`;
  }

  function dessiner(z) {
    z.innerHTML = `${V.enregistre ? '' : '<p class="avis">Ici, sur l’ordinateur, les visites ne s’enregistrent pas : voici celles qui ont été rapportées du site.</p>'}
      ${graphe()}<div class="deux"><section class="colonne" aria-labelledby="v-qui"><h3 id="v-qui">Qui est venu</h3><div class="chacun">${chacun()}</div></section><section class="colonne" aria-labelledby="v-liste"><h3 id="v-liste">Les visites${V.total ? ` <span>${nombre(V.total)}</span>` : ''}</h3><div class="liste-visites">${liste()}</div></section></div>`;
  }

  async function peindre(corps) {
    const z = document.createElement('div'); corps.replaceChildren(z);
    const rendre = async (plus, garde) => {
      try { if (!await lire(plus)) return; } catch (e) { if (z.isConnected) o.rate(z, e); return; }
      if (!z.isConnected) return; dessiner(z); if (garde) z.querySelector(garde)?.focus({ preventScroll: true });
    };
    z.addEventListener('pointermove', viser); z.addEventListener('pointerdown', viser);
    z.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if ('qui' in b.dataset) { const q = b.dataset.qui; V.qui = V.qui === q ? '' : q; rendre(false, V.qui ? `[data-qui="${CSS.escape(V.qui)}"]` : `[data-qui="${CSS.escape(q)}"]`); }
      else if ('plusVisites' in b.dataset) { b.disabled = true; rendre(true); }
    });
    if (V.lu) dessiner(z); else z.innerHTML = '<p class="attend">Lecture des visites…</p>';
    await Promise.all([rendre(), o.lireComptes().then(() => { if (z.isConnected && V.lu) dessiner(z); }, () => {})]);
  }

  return { peindre, deQui: (q) => { if (V.qui !== q) Object.assign(V, { qui: q, lu: false }); } };
}
