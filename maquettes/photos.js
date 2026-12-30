// Les photos des personnes. Chacun peut les regarder ; seule la personne qui administre en ajoute, les recadre ou les masque.
// Une photo n'est jamais supprimée : on la masque, et les portraits d'origine (personnalités, familles) restent dans la galerie.

const urlPhoto = (f, petit = false) => `/donnees/photos/${petit ? 'petit/' : ''}${f}`;
function poserPhotos() { // après les autres portraits : la photo choisie passe devant
  for (const [id, l] of Object.entries(chargerFamille.lu?.photos || {})) {
    const p = P.get(id); if (!p || !l.length) continue; const m = l.find((x) => x.principale) || l.at(-1);
    p.photos = l; p.photo = p.photoGrande = urlPhoto(m.fichier, true); p.photoAjoutee = true; // la vignette est le portrait recadré
  }
}
const imagesCarte = new Map(); // sur l'arbre, la photo ajoutée se voit sur la fiche
monde.vignette = (p) => {
  if (!p.photoAjoutee || (modeCelebres() && VIP.has(p.id))) return null; let i = imagesCarte.get(p.photo);
  if (!i) { i = new Image(); i.onload = () => monde.demander(); i.src = p.photo; imagesCarte.set(p.photo, i); }
  return i.complete && i.naturalWidth ? i : null;
};
function portraitsOrigine(id) {
  const r = [], v = VIP.get(id)?.portrait;
  if (v) r.push({ grand: photoDe(id), petit: photoDe(id, true), legende: v.legende || 'Portrait', credit: [v.auteur, v.licence].filter(Boolean).join(', '), page: v.page, origine: true });
  for (const x of chargerArmes.lu?.portraits || []) if (x.id === id) r.push({ grand: imageArmes(x.fichier), petit: imageArmes(x.fichier), legende: x.legende || 'Portrait de famille', credit: x.source || '', origine: true });
  return r;
}
const reprise = (id, o) => (P.get(id)?.photos || []).some((x) => (x.legende || '') === o.legende && (x.source || '') === o.credit); // déjà reprise en photo : pas deux fois
const imagesDe = (id, masquees = []) => [
  ...[...(P.get(id)?.photos || [])].sort((a, b) => Boolean(b.principale) - Boolean(a.principale)).map((x) => ({ ...x, grand: urlPhoto(x.fichier), petit: urlPhoto(x.fichier, true) })),
  ...portraitsOrigine(id).filter((o) => !reprise(id, o)), ...masquees.map((x) => ({ ...x, grand: urlPhoto(x.fichier), petit: urlPhoto(x.fichier, true), masquee: true }))];

/* ---------- La galerie ---------- */

const chevrons = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const fenetre = (id, nom) => { let d = $(`#${id}`); if (!d) { d = document.createElement('dialog'); d.id = id; d.tabIndex = -1; d.setAttribute('aria-label', nom); d.addEventListener('keydown', (e) => e.stopPropagation()); d.addEventListener('close', () => { const t = $('#toast', d); if (t) document.body.append(t); }); document.body.append(d); } return d; };
const galerie = { id: null, cle: null, masquees: [], voir: false, legende: false };
async function ouvrirGalerie(id, cle = null) {
  const d = fenetre('galerie', 'Photos'); Object.assign(galerie, { id, cle, masquees: [], voir: false, legende: false }); peindreGalerie(); if (!d.open) d.showModal();
  if (ED.admin) { await chargerMasquees(); peindreGalerie(); }
}
async function chargerMasquees() {
  if (ED.propose) return; // les photos masquées ne sont données qu'à qui administre
  const r = await api(`/api/photos?id=${encodeURIComponent(galerie.id)}`); galerie.masquees = (r.photos || []).filter((x) => x.masquee);
}
const cleImage = (x) => x.fichier || x.grand;
function peindreGalerie() {
  const d = $('#galerie'), { id, masquees, voir } = galerie; if (!d || !P.has(id)) return;
  const l = imagesDe(id, voir ? masquees : []); if (!l.length && !masquees.length) { d.close(); return; }
  let i = Math.max(0, l.findIndex((x) => cleImage(x) === galerie.cle)); const x = l[i]; galerie.cle = x ? cleImage(x) : null; galerie.liste = l;
  const bouton = (g, t, plus = '') => `<button type="button" data-g="${g}"${plus}>${t}</button>`;
  const actes = !ED.admin ? '' : !x ? '' : x.masquee ? bouton('remettre', 'Remettre sur la fiche')
    : x.origine ? bouton('reprendre', P.get(id).photoAjoutee ? 'En faire le portrait' : 'Recadrer')
      : `${x.principale ? '<span class="g-etat">Portrait principal</span>' : bouton('principale', 'En faire le portrait')}${bouton('legender', 'Légende', ` aria-expanded="${galerie.legende}"`)}${bouton('recadrer', 'Recadrer')}${bouton('masquer', 'Masquer')}`;
  const sous = x ? [x.annee, x.source, x.credit].filter(Boolean).map((t) => html(t)).join(', ') : '';
  d.innerHTML = `<div class="g-tete"><div><b>${html(nomComplet(id))}</b><span>${x ? (l.length > 1 ? `${i + 1} sur ${l.length}` : x.origine ? 'Portrait d’origine' : '') : ''}</span></div>${ED.admin ? `<button type="button" class="bouton" data-g="ajouter">Ajouter</button>` : ''}<button type="button" class="g-clore" data-g="fermer" aria-label="Fermer">${chevrons('m4 4 8 8M12 4l-8 8')}</button></div>
    <div class="g-scene">${l.length > 1 ? `<button type="button" class="g-fleche" data-g="prec" aria-label="Photo précédente">${chevrons('M10 3 5 8l5 5')}</button>` : ''}${x ? `<img src="${x.grand}" alt="${html(x.legende || `Photo ${de(nomComplet(id))}`)}">` : '<p>Toutes les photos sont masquées.</p>'}${l.length > 1 ? `<button type="button" class="g-fleche" data-g="suiv" aria-label="Photo suivante">${chevrons('m6 3 5 5-5 5')}</button>` : ''}</div>
    <div class="g-pied">${galerie.legende && x && !x.origine ? `<form class="g-form"><label>Légende<input name="legende" value="${html(x.legende || '')}"></label><label>Année<input name="annee" value="${html(x.annee || '')}" inputmode="numeric"></label><label>Source<input name="source" value="${html(x.source || '')}"></label><button type="submit" class="fort">Enregistrer</button></form>`
      : `<p class="g-legende">${x?.legende ? `<b>${typo(x.legende)}</b>` : ''}${sous ? `<span>${sous}${x.page ? `, <a href="${html(x.page)}" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>` : ''}</span>` : ''}</p>`}
      <div class="g-actes">${actes}${ED.admin && masquees.length ? bouton('voir', `${voir ? 'Cacher' : 'Voir'} les masquées <small>${masquees.length}</small>`, ` class="g-voir" aria-pressed="${voir}"`) : ''}</div>
      ${l.length > 1 ? `<div class="g-bande">${l.map((y, j) => `<button type="button" data-g-i="${j}" aria-label="Photo ${j + 1}" aria-current="${j === i}" class="${y.masquee ? 'masquee' : ''}"><img src="${y.petit}" alt=""></button>`).join('')}</div>` : ''}</div>`;
  if (d.open && !d.contains(document.activeElement)) d.focus({ preventScroll: true }); // sinon Échap agirait sur la page derrière
}
function allerGalerie(pas) { const l = galerie.liste, i = l.findIndex((x) => cleImage(x) === galerie.cle); galerie.cle = cleImage(l[(i + pas + l.length) % l.length]); galerie.legende = false; peindreGalerie(); }
async function gesteGalerie(action, champs, plus) { // un geste sur la photo regardée, puis on repeint
  const r = await sauver([{ g: 'photo', id: galerie.id, action, fichier: galerie.cle, ...(champs && { champs }), ...plus }]);
  if (r.ok) { repeindrePanneau(); galerie.legende = false; await chargerMasquees(); peindreGalerie(); }
}
document.addEventListener('click', async (e) => {
  const d = $('#galerie'); if (!d?.open || !d.contains(e.target)) return;
  if (e.target === d || e.target.classList.contains('g-scene')) { d.close(); return; }
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.gI) { galerie.cle = cleImage(galerie.liste[+b.dataset.gI]); galerie.legende = false; peindreGalerie(); return; }
  const g = b.dataset.g, x = galerie.liste.find((y) => cleImage(y) === galerie.cle), focus = () => $(`#galerie [data-g="${g}"]`)?.focus();
  if (g === 'fermer') d.close(); else if (g === 'prec') { allerGalerie(-1); focus(); } else if (g === 'suiv') { allerGalerie(1); focus(); }
  else if (g === 'voir') { galerie.voir = !galerie.voir; peindreGalerie(); focus(); }
  else if (g === 'legender') { galerie.legende = !galerie.legende; peindreGalerie(); $('#galerie .g-form input')?.focus(); }
  else if (g === 'principale' || g === 'masquer') gesteGalerie(g);
  else if (g === 'remettre') gesteGalerie('ajouter', null, { principale: false });
  else if (g === 'ajouter') choisirPhotos(galerie.id);
  else if (g === 'recadrer' || g === 'reprendre') recadrerExistante(galerie.id, x);
});
document.addEventListener('submit', (e) => { const f = e.target.closest('#galerie .g-form'); if (!f) return; e.preventDefault(); gesteGalerie('legender', Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, v.trim() || null]))); });
{ let x0 = null; // on feuillette aussi du doigt
  document.addEventListener('pointerdown', (e) => { x0 = e.pointerType !== 'mouse' && e.target.closest?.('#galerie .g-scene') ? e.clientX : null; });
  document.addEventListener('pointerup', (e) => { if (x0 != null && Math.abs(e.clientX - x0) > 40 && galerie.liste?.length > 1) allerGalerie(e.clientX < x0 ? 1 : -1); x0 = null; });
  document.addEventListener('keydown', (e) => { if (!$('#galerie')?.open || e.target.matches('input')) return; if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); allerGalerie(e.key === 'ArrowLeft' ? -1 : 1); } }, true); }

/* ---------- Sur la fiche ---------- */

function decorerPhotos() {
  const qui = $('#contenu .qui'), id = etat.choisi; if (!qui || !id || qui.dataset.photos || !P.has(id)) return; qui.dataset.photos = 1;
  const l = imagesDe(id), img = qui.querySelector(':scope > img.portrait');
  if (img && l.length) { img.tabIndex = 0; img.setAttribute('role', 'button'); img.setAttribute('aria-label', l.length > 1 ? `Voir les ${l.length} photos` : 'Voir la photo'); img.dataset.galerie = id; }
  if (l.length > 1) qui.insertAdjacentHTML('afterend', `<div class="ph-bande">${l.slice(0, 5).map((x, i) => `<button type="button" data-galerie="${html(id)}" data-image="${i}" aria-label="Photo ${i + 1}"><img src="${x.petit}" alt="" loading="lazy"></button>`).join('')}<button type="button" class="ph-toutes" data-galerie="${html(id)}">${l.length > 5 ? `Les ${l.length} photos` : 'Voir'}</button></div>`);
}
contenu.addEventListener('click', (e) => { const c = e.target.closest('[data-galerie]'); if (!c) return; const id = c.dataset.galerie, x = imagesDe(id)[+(c.dataset.image || 0)]; ouvrirGalerie(id, x && cleImage(x)); });
contenu.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('img[data-galerie]')) { e.preventDefault(); e.stopPropagation(); ouvrirGalerie(e.target.dataset.galerie); } });
new MutationObserver(decorerPhotos).observe(contenu, { childList: true, subtree: true });

/* ---------- Ajouter : choisir, redresser, recadrer, envoyer ---------- */

function choisirPhotos(id, appareil = false) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*,.heic,.heif'; if (appareil) i.capture = 'environment'; else i.multiple = true;
  i.onchange = () => ajouterPhotos(id, i.files); i.click();
}
async function lireImage(blob) { // le navigateur applique l'orientation de l'appareil ; le reste des données de prise de vue se perd au réencodage
  try { return await createImageBitmap(blob, { imageOrientation: 'from-image' }); } catch {}
  const url = URL.createObjectURL(blob);
  try { const i = new Image(); i.src = url; await i.decode(); return await createImageBitmap(i); } finally { URL.revokeObjectURL(url); }
}
async function ajouterPhotos(id, fichiers) {
  const l = [...fichiers].filter((f) => f.type.startsWith('image/') || /\.(heic|heif|jpe?g|png|webp|gif)$/i.test(f.name)); if (!ED.admin || !P.has(id)) return;
  if (!l.length) { avertir('Ce fichier n’est pas une image.', { erreur: true }); return; }
  const pretes = [], illisibles = [];
  for (const [i, f] of l.entries()) {
    let image; try { image = await lireImage(f); } catch { illisibles.push(f.name); continue; }
    const r = await recadrage(image, { id, rang: i + 1, total: l.length, deja: Boolean(P.get(id).photoAjoutee) || pretes.length > 0 });
    if (r === 'arreter') break; if (r) pretes.push(r);
  }
  if (illisibles.length) avertir(`Ce navigateur ne sait pas lire « ${illisibles.join(' », « ')} » (souvent le format HEIC). Exportez en JPEG puis recommencez.`, { erreur: true });
  if (pretes.length) await envoyerPhotos(id, pretes);
}
async function envoyerPhotos(id, pretes) {
  for (const [i, x] of pretes.entries()) {
    if (x.fichier) continue; avertir(pretes.length > 1 ? `Envoi de la photo ${i + 1} sur ${pretes.length}…` : 'Envoi de la photo…', { duree: 60000 });
    const g = await api('/api/photos', x.grande, { type: x.grande.type, entetes: { 'X-Taille': 'grande' } });
    const p = g.fichier ? await api('/api/photos', x.petite, { type: x.petite.type, entetes: { 'X-Taille': 'petite', 'X-Pour': g.fichier } }) : g;
    if (!p.fichier) { avertir(p.erreur, { erreur: true, action: 'Réessayer', faire: () => envoyerPhotos(id, pretes), duree: 600000 }); return; }
    x.fichier = g.fichier;
  }
  const r = await sauver(pretes.map((x) => ({ g: 'photo', id, action: 'ajouter', fichier: x.fichier, champs: x.champs, principale: x.principale })));
  if (r.ok) repeindrePanneau();
  if (r.ok && $('#galerie')?.open) { galerie.cle = pretes.find((x) => x.principale)?.fichier || pretes[0].fichier; peindreGalerie(); }
}
async function recadrerExistante(id, x) { // une nouvelle version, l'ancienne reste dans les masquées
  let image; try { image = await lireImage(await (await fetch(x.grand)).blob()); } catch { avertir('Cette image ne peut pas être relue.', { erreur: true }); return; }
  const r = await recadrage(image, { id, champs: { legende: x.legende, annee: x.annee || null, source: x.origine ? x.credit : x.source }, principale: x.origine || x.principale, remplace: !x.origine });
  if (!r || r === 'arreter') return;
  avertir('Envoi de la photo…', { duree: 60000 });
  let g, essai = 0; // le serveur nomme une image par son contenu : il faut une grande différente pour une vignette différente
  do {
    g = await api('/api/photos', essai ? await encoder(r.toile, 0.86 - essai / 100) : r.grande, { type: 'image/jpeg', entetes: { 'X-Taille': 'grande' } });
  } while (g.fichier === x.fichier && ++essai < 4);
  const p = g.fichier ? await api('/api/photos', r.petite, { type: 'image/jpeg', entetes: { 'X-Taille': 'petite', 'X-Pour': g.fichier } }) : g;
  if (!p.fichier) { avertir(p.erreur, { erreur: true }); return; }
  const rep = await sauver([{ g: 'photo', id, action: 'ajouter', fichier: g.fichier, champs: r.champs, principale: Boolean(r.principale) },
    ...(x.origine ? [] : [{ g: 'photo', id, action: 'masquer', fichier: x.fichier }])]);
  if (rep.ok) repeindrePanneau();
  if (rep.ok && $('#galerie')?.open) { galerie.cle = g.fichier; await chargerMasquees(); peindreGalerie(); }
}
const encoder = (toile, qualite) => new Promise((ok) => toile.toBlob(ok, 'image/jpeg', qualite));
function redresser(image, angle) { // au plus 2000 px de côté, tournée
  const k = Math.min(1, 2000 / Math.max(image.width, image.height)), w = Math.round(image.width * k), h = Math.round(image.height * k), t = document.createElement('canvas'), c = t.getContext('2d');
  t.width = angle % 180 ? h : w; t.height = angle % 180 ? w : h; c.fillStyle = '#fff'; c.fillRect(0, 0, t.width, t.height); c.translate(t.width / 2, t.height / 2); c.rotate(angle * Math.PI / 180); c.imageSmoothingQuality = 'high'; c.drawImage(image, -w / 2, -h / 2, w, h);
  return t;
}
// Le cadrage du portrait rond : glisser, molette ou pincer, tourner. La photo entière est gardée à part.
function recadrage(image, { id, rang = 1, total = 1, deja = true, champs = {}, principale = null, remplace = false }) {
  const d = fenetre('recadrage', 'Cadrer la photo'), dejaPrincipale = principale ?? !deja;
  d.innerHTML = `<div class="g-tete"><div><b>Cadrer le portrait</b><span>${html(nomComplet(id))}${total > 1 ? `, photo ${rang} sur ${total}` : ''}</span></div><button type="button" class="g-clore" data-r="arreter" aria-label="Fermer sans ajouter">${chevrons('m4 4 8 8M12 4l-8 8')}</button></div>
    <div class="r-corps"><div class="r-cadre"><canvas tabindex="0" aria-label="Cadrage du portrait. Flèches pour déplacer, plus et moins pour zoomer."></canvas></div>
      <div class="r-outils"><button type="button" data-r="gauche" aria-label="Tourner à gauche" title="Tourner à gauche">${chevrons('M3.500 3v3.500H7M3.700 6.200A4.800 4.800 0 1 1 3.500 9.500')}</button><input type="range" min="1" max="6" step="0.01" value="1" aria-label="Zoom"><button type="button" data-r="droite" aria-label="Tourner à droite" title="Tourner à droite">${chevrons('M12.500 3v3.500H9M12.300 6.200A4.800 4.800 0 1 0 12.500 9.500')}</button></div>
      <form><label>Légende<input name="legende" value="${html(champs.legende || '')}" placeholder="Communion, vers 1930…"></label><div class="r-deux"><label>Année<input name="annee" inputmode="numeric" value="${html(champs.annee || '')}"></label><label>Source<input name="source" value="${html(champs.source || '')}" placeholder="Album de famille"></label></div>
      ${deja ? `<label class="coche"><input type="checkbox" name="principale"${dejaPrincipale ? ' checked' : ''}>En faire le portrait principal</label>` : ''}
      <div class="r-fin">${total > 1 ? '<button type="button" class="bouton" data-r="passer">Passer</button>' : ''}<button type="submit" class="fort">${ED.propose ? (remplace ? 'Proposer le cadrage' : 'Proposer la photo') : remplace ? 'Enregistrer le cadrage' : 'Ajouter la photo'}</button></div></form></div>`;
  const toile = $('canvas', d), c = toile.getContext('2d'), zoom = $('input[type="range"]', d), cote = Math.min(300, innerWidth - 72), dpr = Math.min(3, devicePixelRatio || 1);
  toile.width = toile.height = cote * dpr; toile.style.width = toile.style.height = `${cote}px`;
  let angle = 0, src = redresser(image, 0), z = 1, cx = src.width / 2, cy = src.height > src.width ? src.height * 0.42 : src.height / 2;
  const s = () => Math.min(src.width, src.height) / z; // le côté du carré gardé
  const peindre = () => {
    const c2 = s(); cx = Math.max(c2 / 2, Math.min(src.width - c2 / 2, cx)); cy = Math.max(c2 / 2, Math.min(src.height - c2 / 2, cy));
    c.clearRect(0, 0, toile.width, toile.height); c.imageSmoothingQuality = 'high'; c.drawImage(src, cx - c2 / 2, cy - c2 / 2, c2, c2, 0, 0, toile.width, toile.height);
    c.beginPath(); c.rect(0, 0, toile.width, toile.height); c.moveTo(toile.width - 1, toile.height / 2); c.arc(toile.width / 2, toile.height / 2, toile.width / 2 - 1, 0, 2 * Math.PI); c.fillStyle = 'rgba(0,0,0,.52)'; c.fill('evenodd');
    c.beginPath(); c.arc(toile.width / 2, toile.height / 2, toile.width / 2 - 1, 0, 7); c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 1.5 * dpr; c.stroke(); zoom.value = z;
  };
  const zoomer = (f) => { z = Math.max(1, Math.min(6, z * f)); peindre(); };
  const deplacer = (dx, dy) => { const k = s() / cote; cx -= dx * k; cy -= dy * k; peindre(); };
  const doigts = new Map();
  toile.onpointerdown = (e) => { toile.setPointerCapture(e.pointerId); doigts.set(e.pointerId, [e.clientX, e.clientY]); };
  toile.onpointermove = (e) => {
    const a = doigts.get(e.pointerId); if (!a) return; const autre = [...doigts].find(([k]) => k !== e.pointerId)?.[1];
    if (autre) zoomer(Math.hypot(e.clientX - autre[0], e.clientY - autre[1]) / Math.max(1, Math.hypot(a[0] - autre[0], a[1] - autre[1]))); else deplacer(e.clientX - a[0], e.clientY - a[1]);
    doigts.set(e.pointerId, [e.clientX, e.clientY]);
  };
  toile.onpointerup = toile.onpointercancel = (e) => doigts.delete(e.pointerId);
  toile.onwheel = (e) => { e.preventDefault(); zoomer(Math.exp(-e.deltaY * 0.0025)); };
  toile.onkeydown = (e) => { const p = { ArrowLeft: [12, 0], ArrowRight: [-12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]; if (p) deplacer(...p); else if (e.key === '+' || e.key === '=') zoomer(1.15); else if (e.key === '-') zoomer(1 / 1.15); else return; e.preventDefault(); };
  zoom.oninput = () => { z = +zoom.value; peindre(); };
  peindre(); d.returnValue = ''; d.showModal(); $('[type="submit"]', d).focus({ preventScroll: true });
  return new Promise((finir) => {
    let rendu = false; const rendre = (r) => { if (rendu) return; rendu = true; d.close(); finir(r); };
    d.onclose = () => { if (!d.open) rendre('arreter'); }; // la fermeture de la photo d’avant arrive en retard
    d.onclick = (e) => {
      const b = e.target.closest('[data-r]'); if (!b) return; const g = b.dataset.r;
      if (g === 'arreter') rendre('arreter'); else if (g === 'passer') rendre(null);
      else { angle = (angle + (g === 'droite' ? 90 : 270)) % 360; src = redresser(image, angle); [cx, cy] = [src.width / 2, src.height / 2]; peindre(); }
    };
    $('form', d).onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target), c2 = s(), petit = document.createElement('canvas'), x = petit.getContext('2d'), n = Math.round(Math.min(320, Math.max(64, c2)));
      petit.width = petit.height = n; x.imageSmoothingQuality = 'high'; x.drawImage(src, cx - c2 / 2, cy - c2 / 2, c2, c2, 0, 0, n, n);
      const grande = await encoder(src, 0.86), petite = await encoder(petit, 0.86);
      rendre({ grande, petite, toile: src, champs: { legende: f.get('legende').trim() || null, annee: f.get('annee').trim() || null, source: f.get('source').trim() || null }, principale: deja ? f.has('principale') : true });
    };
  });
}

// Déposer une image sur la fiche, ou la coller, l'ajoute à la personne qu'on regarde.
const visee = () => (!ED.admin ? null : $('#galerie')?.open ? galerie.id : ED.vue?.sorte === 'personne' ? ED.vue.id : etat.vue === 'arbre' ? etat.choisi : null);
const aDesFichiers = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
let depot = 0;
function montrerDepot(id) {
  let z = $('#depot'); if (!id) { z?.remove(); return; }
  if (!z) { z = document.createElement('div'); z.id = 'depot'; document.body.append(z); }
  z.textContent = `Déposer pour ajouter à la fiche ${de(nomComplet(id))}`;
}
addEventListener('dragenter', (e) => { if (ED.admin && aDesFichiers(e)) { depot++; montrerDepot(visee()); } });
addEventListener('dragleave', (e) => { if (ED.admin && aDesFichiers(e) && --depot <= 0) { depot = 0; montrerDepot(null); } });
addEventListener('dragover', (e) => { if (ED.admin && aDesFichiers(e)) { e.preventDefault(); e.dataTransfer.dropEffect = visee() ? 'copy' : 'none'; } });
addEventListener('drop', (e) => { if (!ED.admin || !aDesFichiers(e)) return; e.preventDefault(); depot = 0; montrerDepot(null); const id = visee(); if (id) ajouterPhotos(id, e.dataTransfer.files); });
addEventListener('paste', (e) => { const id = visee(), f = [...(e.clipboardData?.files || [])].filter((x) => x.type.startsWith('image/')); if (!id || !f.length || $('#recadrage')?.open) return; e.preventDefault(); ajouterPhotos(id, f); });
