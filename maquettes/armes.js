// Les armoiries des familles, à côté de leur nom, et quelques portraits de famille.
// Tout vient de donnees/armes.json. Sans ce fichier, l'application marche comme avant.

const ARMES = new Map(); // nom exact -> ses blasons, le plus proche de la famille d'abord
async function chargerArmes() {
  try { const r = await fetch('/donnees/armes.json', { cache: 'no-store' }); if (r.ok) chargerArmes.lu = await r.json(); } catch {}
}
const imageArmes = (fichier) => `/donnees/armes/${encodeURIComponent(fichier)}`;
function poserArmes({ armes = [], portraits = [] } = chargerArmes.lu || {}) {
  ARMES.clear(); ecusPeints.clear(); for (const a of armes) if (a?.nom && a.fichier) ARMES.set(a.nom, [...(ARMES.get(a.nom) || []), a]);
  for (const x of portraits) { const p = P.get(x.id); if (p && !p.photo) p.photo = p.photoGrande = imageArmes(x.fichier); }
}
// Celles du nom, sinon celles d'un autre nom de la même famille. Jamais celles d'un nom qui lui ressemble ailleurs.
const armesDe = (nom) => ARMES.get(nom) || maisonDe(nom).map((n) => ARMES.get(n)).find(Boolean) || [];
const ecu = (nom, classe = '') => { const a = armesDe(nom)[0]; return a ? `<img data-ecu="${html(a.nom)}" class="ecu${classe ? ` ${classe}` : ''}" src="${imageArmes(a.fichier)}" alt="Armes ${html(de(nomAffiche(a.nom)))}" loading="lazy">` : ''; };
// Le blason et son histoire ont la même légende dans la fiche et au survol.
function noticeArmes(a) {
  if (!a) return '';
  const texte = [a.legende, a.histoire].map((s) => s?.trim()).filter(Boolean);
  return texte.map((s) => `<span>${html(s)}</span>`).join('') + (a.confiance === 'probable' ? '<small>Probable</small>' : '');
}
function armesPersonne(nom) {
  const mots = nom && noticeArmes(armesDe(nom)[0]);
  return mots ? `<h3>Armoiries</h3><div class="notice-armes">${mots}</div>` : '';
}
function bulleArmes(nom) {
  const a = armesDe(nom)[0]; if (!a) return '';
  return `<div class="bulle-photo bulle-armes"><img alt="" src="${imageArmes(a.fichier)}"><div class="notice-armes"><b>${html(nomAffiche(a.nom))}</b>${noticeArmes(a)}</div></div>`;
}
function blocArmes(nom, vu = nom) { // sur la fiche d'un nom : en grand, avec d'où elles viennent ; « vu » : le nom de la famille par lequel on est venu, s'il a les siennes
  const l = [...armesDe(nom), ...(ARMES.get(vu) || []).filter((a) => !armesDe(nom).some((b) => b.fichier === a.fichier))]; if (!l.length) return '';
  return `<h3 data-armes="${html(l[0].nom)}">Armoiries</h3><div class="armes">${l.map((a) => `<figure><img src="${imageArmes(a.fichier)}" alt="Armes ${html(de(nomAffiche(a.nom)))}" loading="lazy">${noticeArmes(a) || a.nom !== nom ? `<figcaption class="notice-armes">${noticeArmes(a) || html(nomAffiche(a.nom))}</figcaption>` : ''}</figure>`).join('')}</div>${l[0].source && !l[0].legende?.includes(l[0].source) ? `<p class="note">${html(l[0].source)}.</p>` : ''}`;
}

// Les écus des deux toiles, chargés une seule fois.
const ecusPeints = new Map();
function ecuPeint(nom) {
  if (!nom) return null;
  if (!ecusPeints.has(nom)) {
    const a = armesDe(nom)[0], img = a && new Image();
    if (img) { img.onload = () => { monde.demander(); if (etat.vue === 'carte') LaCarte.demander(); }; img.src = imageArmes(a.fichier); }
    ecusPeints.set(nom, img || null);
  }
  return ecusPeints.get(nom);
}
function peindreEcu(c, img, x, y, d) {
  if (!img?.naturalWidth) return;
  const s = d / Math.max(img.naturalWidth, img.naturalHeight), l = img.naturalWidth * s, h = img.naturalHeight * s;
  c.drawImage(img, x - l / 2, y - h / 2, l, h);
}
