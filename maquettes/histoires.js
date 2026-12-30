// L'histoire des noms : d'où vient un nom, ce que la famille a fait, ses repères, ses lieux et ses sources.
// Les fiches viennent de donnees/noms.json. Sans ce fichier, l'application marche comme avant.

const HISTOIRES = new Map(); // nom exact -> sa fiche
let carteChoisie = null; // dans une famille qui a plusieurs fiches, celle que le lecteur a demandée
async function chargerHistoires() {
  try { const r = await fetch('/donnees/noms.json', { cache: 'no-store' }); if (r.ok) { const j = await r.json(); poserHistoires(j.noms); poserRaisons(j.personnes); } } catch {}
}
function poserHistoires(fiches) { HISTOIRES.clear(); for (const c of fiches || []) if (c?.nom) HISTOIRES.set(c.nom, c); }

// Une fiche ne vaut que pour son nom et les autres noms de la même famille, jamais pour un nom qui lui ressemble ailleurs.
const fichesDe = (nom) => maisonDe(nom).map((n) => HISTOIRES.get(n)).filter(Boolean); // celle du nom principal d'abord
function ficheDe(nom, seul = false) {
  const l = fichesDe(nom);
  return l.find((c) => c.nom === carteChoisie) || (seul && HISTOIRES.get(nom)) || l[0] || null;
}
// Le texte d'une fiche, échappé, sans ponctuation française rejetée seule à la ligne.
const typo = (s) => html(s).replace(/ (?=[;:?!»])/g, '\u00a0').replace(/« /g, '«\u00a0');

// La phrase d'une fiche, sous un nom. Quand elle parle d'une autre forme du nom que celle écrite au-dessus, elle le dit.
const accrocheDe = (nom) => { const c = ficheDe(nom); return c?.accroche ? `${c.nom === nom ? '' : `<b>${html(nomAffiche(c.nom))}.</b> `}${typo(c.accroche)}${c.confiance === 'possible' ? ' <i>(à confirmer)</i>' : ''}` : ''; };

const sourcesHtml = (l) => (l || []).filter((s) => s?.titre || s?.url).map((s) => {
  const t = html(s.titre || s.url), dit = s.dit ? ` title="${html(s.dit)}"` : '';
  return `<li>${/^https?:\/\//i.test(s.url || '') ? `<a href="${html(s.url)}" target="_blank" rel="noopener noreferrer"${dit}>${t}</a>` : `<span${dit}>${t}</span>`}</li>`;
}).join('');

// « titre » : le nom déjà écrit au-dessus ; « page » : la page Noms, assez large pour tout montrer et qui porte déjà l'accroche.
function blocHistoire(nom, { seul = false, titre = nom, page = false } = {}) {
  const c = ficheDe(nom, seul); if (!c) return '';
  const autres = fichesDe(nom), bloc = (t, corps, cle) => (corps ? `<h3 data-bloc="n:${cle}">${t}</h3>${corps}` : ''), para = (s, classe = '') => (s ? `<p${classe ? ` class="${classe}"` : ''}>${typo(s)}</p>` : '');
  const choix = autres.length > 1 ? `<div class="h-choix" role="group" aria-label="Quelle histoire lire">${autres.map((x) => `<button type="button" data-carte="${html(x.nom)}" aria-pressed="${x === c}">${html(nomAffiche(x.nom))}</button>`).join('')}</div>`
    : c.nom !== titre ? `<p class="h-nom">Histoire du nom <b>${html(nomAffiche(c.nom))}</b></p>` : '';
  const doute = c.confiance === 'possible';
  const reserves = `${doute ? '<p class="avert">Rien n’est établi : cette origine reste à confirmer.</p>' : ''}${c.doutes ? `<details class="h-doutes" data-bloc="n:doutes"${doute ? ' open' : ''}><summary>Ce qui reste incertain</summary>${para(c.doutes)}</details>` : ''}`;
  const { nom: ou, commune, departement } = c.lieu || {}, berceau = [ou, commune && !String(ou || '').includes(commune) ? commune : ''].filter(Boolean).join(', ');
  const origine = `${para(c.origine)}${c.sens ? `<p><span class="h-mot">Le sens du nom.</span> ${typo(c.sens)}</p>` : ''}${berceau || departement ? `<p><span class="h-mot">Berceau.</span> ${html(berceau)}${departement ? (berceau ? ` (${html(departement)})` : html(departement)) : ''}</p>` : ''}`;
  const long = !page && String(c.histoire || '').length > 360;
  const histoire = `${c.histoire ? `${para(c.histoire, long ? 'plie' : '')}${long ? '<button type="button" class="suite" data-suite aria-expanded="false">Lire la suite</button>' : ''}` : ''}${c.eteinte === true ? '<p>La famille est aujourd’hui éteinte.</p>' : ''}`;
  const reperes = (c.reperes || []).filter((r) => r?.[0] && r[1]).map(([an, t]) => `<div><dt>${html(an)}</dt><dd>${typo(t)}</dd></div>`).join('');
  const lieux = (c.lieux || []).filter((l) => l?.nom || l?.commune).map((l) => `<li><b>${html(l.nom || l.commune)}</b>${l.nom && l.commune && !l.nom.includes(l.commune) ? `, ${html(l.commune)}` : ''}${l.note ? `<span>${typo(maj(l.note))}</span>` : ''}</li>`).join('');
  const devise = String(c.devise || ''), nue = devise && !/[«»"(;]/.test(devise); // certaines devises arrivent commentées, avec leurs propres guillemets
  const blason = `${para(c.armes)}${devise ? `<p><span class="h-mot">Devise.</span> ${nue ? `«\u00a0${html(devise)}\u00a0»` : typo(devise)}</p>` : ''}`;
  const sources = sourcesHtml(c.sources);
  return `<div class="histoire" data-fiche="${html(c.nom)}">${choix}${!page && c.accroche ? `<p class="h-accroche" data-bloc="n:accroche">${typo(c.accroche)}</p>` : ''}${reserves}
    <div class="h-corps"><div>${bloc('D’où vient le nom', origine, 'origine')}${bloc('Ce qu’a fait la famille', histoire, 'histoire')}</div>
    <div>${bloc('Repères', reperes && `<dl class="fiche h-reperes">${reperes}</dl>`, 'reperes')}${bloc('Châteaux et lieux', lieux && `<ul class="h-lieux">${lieux}</ul>`, 'lieux')}${bloc(c.armes ? 'Blason' : 'Devise', blason, 'blason')}</div></div>
    ${bloc('Sources', sources && `<ul class="h-sources">${sources}</ul>`, 'sources')}</div>`;
}
// Le bouton « Lire la suite » ne reste que s'il y a vraiment une suite.
function ajusterSuites(zone) { for (const p of $$('.histoire .plie', zone)) if (p.scrollHeight <= p.clientHeight + 2) { p.classList.remove('plie'); p.nextElementSibling.remove(); } }

// Pourquoi quelqu'un porte un nom que son père n'avait pas. L'explication vaut aussi pour ses descendants qui ont gardé ce nom.
const RAISONS = new Map(); // id -> { titre, texte, confiance, doutes, sources }
function poserRaisons(l) { RAISONS.clear(); for (const r of l || []) if (r?.id && r.texte) RAISONS.set(r.id, r); }
function raisonDe(id) {
  const nom = P.get(id)?.nom, vus = new Set([id]); if (!nom) return null;
  for (const x of vus) { const r = RAISONS.get(x); if (r) return r; for (const q of P.get(x).parents) if (P.get(q)?.nom === nom) vus.add(q); }
  return null;
}
function blocRaison(id) {
  const r = raisonDe(id); if (!r) return '';
  const sources = sourcesHtml(r.sources), reste = `${r.doutes ? `<p>${typo(r.doutes)}</p>` : ''}${sources ? `<ul class="h-sources">${sources}</ul>` : ''}`;
  return `<section class="raison"><h3 data-bloc="raison">${typo(r.titre || 'Pourquoi ce nom ?')}</h3><p class="vie1">${typo(r.texte)}</p>${r.confiance === 'possible' ? '<p class="avert">Cette explication reste à confirmer.</p>' : ''}${reste ? `<details class="h-doutes"><summary>${r.doutes ? 'Ce qui reste incertain, et les sources' : 'Les sources'}</summary>${reste}</details>` : ''}</section>`;
}
