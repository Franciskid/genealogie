// Preuves : la page de tous les documents, les cartes réutilisées dans la colonne, et la visionneuse.

const PICTOS = {
  acte: '<path d="M5 2.500h7l3.500 3.500v11.500H5zM12 2.500V6h3.500M7.500 9.500h5.500M7.500 12h5.500M7.500 14.500h3"/>', insee: '<path d="M3 4.500h14v11H3zM3 8.500h14M8 8.500v7M3 12h14"/>', livre: '<path d="M10 5C8 3.500 5.500 3.300 3 3.500v12c2.500-.2 5 0 7 1.500 2-1.500 4.500-1.700 7-1.500v-12C14.500 3.300 12 3.500 10 5zM10 5v12"/>',
  avis: '<path d="M3 4.500h14v11H3zM3 5l7 6 7-6"/>', arbre: '<path d="M10 3v5M5 13V8.500h10V13M3 13h4v4H3zM13 13h4v4h-4zM8 3h4v3H8z"/>', temoin: '<path d="M3.500 4h13v9H9l-3.500 3.500V13h-2z"/>',
};
PICTOS.document = PICTOS.acte;
const typePiece = (e) => e.joint ? 'document' : typeDe(e.url);
const adressePiece = (e) => e.fichier && `/donnees/${e.joint ? 'documents' : 'sources'}/${encodeURIComponent(e.fichier)}`;
const picto = (t) => `<svg class="picto" viewBox="0 0 20 20" aria-hidden="true">${PICTOS[t]}</svg>`;
const vignette = (e, type) => e?.joint
  ? (e.fichier.endsWith('.pdf') ? picto(type) : `<img src="${adressePiece(e)}" alt="" loading="lazy">`)
  : (e?.fichier && /\.(jpg|png|pdf)$/.test(e.fichier) ? `<img src="/donnees/sources/vignettes/${encodeURIComponent(e.fichier)}.jpg" alt="" loading="lazy">` : picto(type));
const hote = (url) => (url || '').replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
const titrePiece = (e) => e.joint ? e.titre : e.titre.replace(/ · (détail|page entière)$/, '').replace(/^gw\.geneanet\.org · cité pour .*/, 'Geneanet, arbre en ligne').replace(/^(\S+\.\S+) · cité pour .*/, '$1');

const ditDe = (s) => maj((s.dit || '').replace(/^(?:\p{Lu}[\p{L}-]+, (?:témoignage du [^.:]*[.:]|de vive voix, [\d-]* ?:?)|Témoignage familial(?: du|,) [^.:]*[.:]?) ?/u, '').replace(/^\[[^\]]*\] ?/, ''));
function cartePreuve(s) { // une preuve dans la colonne : sa vignette, ce qu'elle dit, d'où elle vient
  const e = s.piece, t = s.type;
  return `<button type="button" class="preuve" ${e ? `data-piece="${html(e.id)}"` : 'disabled'}><span class="vig ${e?.fichier ? '' : 'sans'}">${vignette(e, t)}</span><span class="t"><small>${TYPES[t]}${e && !e.fichier ? ', sans copie' : ''}</small><b>${html(e ? titrePiece(e) : /^(?:\p{Lu}[\p{L}-]+, (?:témoignage du|de vive voix)|Témoignage familial)/u.test(s.dit) ? 'Témoignage familial' : 'Document familial')}</b><i>${html(s.joint || s.piece?.joint ? s.dit : ditDe(s))}</i></span></button>`;
}

const nomCherche = (id) => `${P.get(id).prenom} ${P.get(id).nom}`; // avec la particule : on trouve avec ou sans
let filtrePreuves = 'tout', texteePreuves = '', avecCopie = false;
function piecesVisibles() {
  piecesVisibles.m ||= CATALOGUE.filter((e) => e.joint || !/manifeste IIIF/.test(e.titre) && (e.references.length || e.fichier) && !(detailDe(e) && detailDe(e) !== e)).map((e) => ({ e, type: typePiece(e), gens: gensDeLaPiece(e), t: '' })).map((x) => ({ ...x, t: plat(`${x.e.titre} ${x.e.dit || ''} ${x.e.date || ''} ${x.gens.map(nomCherche).join(' ')} ${hote(x.e.url)}`) }));
  return piecesVisibles.m;
}
// Une même page peut être gardée entière et en détail : on montre le détail, et la page entière reste à un geste.
const cleTitre = (t) => t.replace(/ · (vue \d+|détail.*|page entière|acte n°.*)$/, '');
function paire(e) { if (!paire.m) { paire.m = new Map(); for (const x of CATALOGUE) if (!x.joint && /\.(jpg|png)$/.test(x.fichier || '') && !/table /.test(x.titre)) { const k = cleTitre(x.titre); if (!paire.m.has(k)) paire.m.set(k, {}); paire.m.get(k)[/ · détail/.test(x.titre) ? 'detail' : 'page'] = x; } } return paire.m.get(cleTitre(e.titre)) || {}; }
const detailDe = (e) => { const p = paire(e); return p.detail && p.page && (e === p.detail || e === p.page) ? p.detail : null; };
const gensDeLaPiece = (e) => [...new Set(e.references.flatMap((r) => { if (P.has(r)) return [r]; const u = F.find((x) => x.id === r); return u ? [u.pere, u.mere].filter(Boolean) : []; }))];
function temoignages() {
  const m = new Map(); const voir = (s, ids) => { if (s.url) return; if (!m.has(s.dit)) m.set(s.dit, new Set()); ids.forEach((i) => i && m.get(s.dit).add(i)); };
  for (const p of P.values()) p.sources.forEach((s) => voir(s, [p.id])); for (const u of F) u.sources.forEach((s) => voir(s, [u.pere, u.mere, ...u.enfants]));
  return [...m].map(([dit, gens]) => ({ dit, gens: [...gens] }));
}
function montrerPreuves() {
  const s = $('#preuves'), haut = s.scrollTop, mots = plat(texteePreuves).split(/\s+/).filter(Boolean), toutes = piecesVisibles(), paroles = temoignages(), ok = (t) => mots.every((m) => t.includes(m));
  const montre = (ids) => !filtre() || ids.some((i) => !masque(i)), base = toutes.filter((x) => ok(x.t) && (!avecCopie || x.e.fichier) && montre(x.gens)), dits = avecCopie ? [] : paroles.filter((x) => ok(plat(`${x.dit} ${x.gens.map(nomCherche).join(' ')}`)) && montre(x.gens));
  const compte = (t) => (t === 'tout' ? base.length + dits.length : t === 'temoin' ? dits.length : base.filter((x) => x.type === t).length);
  const gens = [...P.keys()], etats = [['acte', 'ont un acte d’archives', (i) => typesDe(i).has('acte')], ['insee', 'figurent au fichier de l’Insee', (i) => typesDe(i).has('insee')], ['arbre', 'n’ont qu’un arbre en ligne', filtreDe.get('arbre')[2]], ['temoin', 'ont uniquement des sources familiales', filtreDe.get('temoin')[2]]];
  const nomsGens = (ids) => `${ids.slice(0, 3).map((i) => `<button type="button" data-id="${i}" style="--c:${couleurDe(i)}">${html(nomComplet(i))}</button>`).join('')}${ids.length > 3 ? `<span>et ${ids.length - 3} autres</span>` : ''}`;
  const sections = ORDRE_PREUVES.filter((t) => filtrePreuves === 'tout' || filtrePreuves === t).map((t) => {
    if (t === 'temoin') return dits.length ? `<section><h2>${TYPES[t]} <small>${dits.length}</small></h2><div class="paroles">${dits.map((x) => `<article>${picto('temoin')}<div><p>${html(ditDe(x))}</p><div class="cites">${nomsGens(x.gens)}</div></div></article>`).join('')}</div></section>` : '';
    const l = base.filter((x) => x.type === t).sort((a, b) => Boolean(b.e.fichier) - Boolean(a.e.fichier) || b.gens.length - a.gens.length); if (!l.length) return '';
    const max = filtrePreuves === 'tout' && !mots.length ? 12 : 400;
    return `<section><h2>${TYPES[t]} <small>${l.length}</small></h2><div class="pieces">${l.slice(0, max).map(({ e, gens: g }) => `<article><button type="button" class="piece" data-piece="${html(e.id)}"><span class="vig ${e.fichier ? '' : 'sans'}">${vignette(e, t)}</span><b>${html(titrePiece(e))}</b><small>${html(e.joint ? e.date || e.fichier.split('.').pop().toUpperCase() : hote(e.url))}${e.fichier ? '' : ', sans copie'}</small></button><div class="cites">${nomsGens(g)}</div></article>`).join('')}</div>${l.length > max ? `<button type="button" class="plus" data-type="${t}">Voir les ${l.length}</button>` : ''}</section>`;
  }).join('');
  poser(s, `<div class="page"><div class="entete"><div><h2>Preuves</h2><p>Tout ce qui permet d’affirmer un lien : ${nombre(toutes.length)} documents et ${nombre(paroles.length)} références familiales, dont ${nombre(toutes.filter((x) => x.e.fichier).length)} copies gardées ${EN_LIGNE ? 'ici' : 'sur cet ordinateur'}.</p></div></div>
    <ul class="bilan">${etats.map(([k, t, f]) => { const n = gens.filter(f).length; return `<li><button type="button" data-reperer="${k}"><b>${nombre(n)}</b><span>${t}</span><i><s style="width:${100 * n / gens.length}%"></s></i></button></li>`; }).join('')}</ul>
    <div class="barre"><input type="search" id="q-preuves" placeholder="Une personne, un lieu, une année" aria-label="Chercher une preuve" value="${html(texteePreuves)}"><label class="coche"><input type="checkbox" id="c-copie" ${avecCopie ? 'checked' : ''}>Avec copie seulement</label></div>
    <div class="puces" role="group" aria-label="Nature">${[['tout', 'Tout'], ...ORDRE_PREUVES.map((t) => [t, TYPES[t]])].map(([t, n]) => `<button type="button" data-type="${t}" aria-pressed="${filtrePreuves === t}">${n} <small>${compte(t)}</small></button>`).join('')}</div>
    ${sections || '<p class="note">Aucune preuve ne correspond.</p>'}</div>`);
  montrer('preuves'); ecrire(); s.scrollTop = haut;
}

/* ---------- Visionneuse ---------- */

function ouvrirPiece(id) {
  const e = parFiche.get(id); if (!e) return; const v = $('#visionneuse'), duo = detailDe(e) ? paire(e) : {}, page = duo.page, detail = duo.detail, t = typePiece(e), src = adressePiece(e), image = /\.(jpg|png)$/.test(e.fichier || ''), pdf = /\.pdf$/.test(e.fichier || '');
  const dits = e.joint ? [e] : []; if (!e.joint) for (const x of [...P.values(), ...F]) for (const s of x.sources) if (s.url === (detail || e).url || s.url === e.url) if (!dits.some((d) => d.dit === s.dit)) dits.push(s);
  const gens = gensDeLaPiece(detail || e);
  v.innerHTML = `<header><div><small>${TYPES[t]}</small><h2>${html(titrePiece(e))}</h2></div><div class="actions">${page && detail ? `<div class="groupe"><button type="button" data-piece="${html(detail.id)}" aria-pressed="${e === detail}">Détail</button><button type="button" data-piece="${html(page.id)}" aria-pressed="${e === page}">Page entière</button></div>` : ''}<a href="${e.joint ? src : html(e.url)}" target="_blank" rel="noreferrer noopener">${e.joint ? 'Ouvrir le fichier' : 'Voir l’original en ligne'}</a><button type="button" class="croix" data-clore aria-label="Fermer">×</button></div></header>
    <div class="corps"><div class="document">${image ? `<img src="${src}" alt="${html(e.titre)}">` : /\.json$/.test(e.fichier || '') ? '<div class="tableau">Lecture…</div>' : pdf && TACTILE.matches && e.joint ? `<div class="rien">${picto(t)}<a class="fort" href="${src}" target="_blank" rel="noopener">Ouvrir le PDF</a></div>` : pdf && TACTILE.matches ? `<div class="rien"><a class="apercu" href="${src}" target="_blank" rel="noopener"><img src="/donnees/sources/vignettes/${encodeURIComponent(e.fichier)}.jpg" alt="Première page"></a><a class="fort" href="${src}" target="_blank" rel="noopener">Ouvrir le PDF</a></div>` : src ? `<iframe src="${src}" title="${html(e.titre)}"></iframe>` : `<div class="rien">${picto(t)}<p>${EN_LIGNE ? 'Aucune copie gardée.' : 'Pas de copie sur cet ordinateur.'}</p><small>${html(e.motif || e.etat)}</small></div>`}</div>
    <div class="marge">${dits.length ? `<h3>Ce que cette preuve établit</h3>${dits.map((s) => `<p>${html(s.joint || s.piece?.joint ? s.dit : ditDe(s))}</p>`).join('')}` : ''}${gens.length ? `<h3>Personnes concernées</h3>${gens.map((i) => ligne(i)).join('')}` : ''}${e.joint ? (e.date ? `<h3>Date du document</h3><p>${html(e.date)}</p>` : '') : `<h3>Référence</h3><p class="ref">${html(e.id)}, consulté le ${html(analyserDate(e.date).long)}<br>${html(e.etat)}</p>`}</div></div>`;
  if (!v.open) v.showModal(); if (image && TACTILE.matches) loupe($('.document', v)); else if (image) $('.document img', v).onclick = (ev) => { const d = $('.document', v), r = ev.target.getBoundingClientRect(), fx = (ev.clientX - r.left) / r.width, fy = (ev.clientY - r.top) / r.height; if (d.classList.toggle('grand')) { d.scrollLeft = d.scrollWidth * fx - d.clientWidth / 2; d.scrollTop = d.scrollHeight * fy - d.clientHeight / 2; } };
  if (/\.json$/.test(e.fichier || '')) tableauInsee(src, gens);
}
function loupe(z) { // au doigt : écarter pour agrandir, glisser pour se déplacer, toucher deux fois pour aller et venir
  const img = $('img', z); z.classList.add('loupe'); let dernier = 0;
  const pret = () => { const l = z.clientWidth, h = z.clientHeight, w = img.offsetWidth, t = img.offsetHeight; if (!w) return; zoom.extent([[0, 0], [l, h]]).translateExtent([[Math.min(0, img.offsetLeft), Math.min(0, img.offsetTop)], [Math.max(l, img.offsetLeft + w), Math.max(h, img.offsetTop + t)]]).scaleExtent([1, Math.max(4, 1.5 * img.naturalWidth / w)]); };
  const zoom = d3.zoom().on('start', pret).on('zoom', (e) => { img.style.transform = `translate(${e.transform.x}px,${e.transform.y}px) scale(${e.transform.k})`; }), s = d3.select(z).call(zoom).on('dblclick.zoom', null);
  z.onclick = (e) => { if (e.timeStamp - dernier < 350) { dernier = 0; pret(); const r = z.getBoundingClientRect(); if (d3.zoomTransform(z).k > 1.05) s.transition().duration(250).call(zoom.transform, d3.zoomIdentity); else s.transition().duration(250).call(zoom.scaleTo, 3, [e.clientX - r.left, e.clientY - r.top]); } else dernier = e.timeStamp; };
}
async function tableauInsee(src, gens) {
  const z = $('#visionneuse .tableau'); let brut; try { brut = await (await fetch(src)).json(); } catch { z.textContent = 'Copie illisible.'; return; }
  const l = brut?.response?.persons || brut?.persons; if (!Array.isArray(l)) { z.innerHTML = `<pre>${html(JSON.stringify(brut, null, 1).slice(0, 20000))}</pre>`; return; }
  const d = (x) => (/^\d{8}$/.test(x || '') ? analyserDate(`${x.slice(0, 4)}-${x.slice(4, 6)}-${x.slice(6)}`).long : x || ''), v = (x) => (Array.isArray(x) ? x[0] : x) || '', cle = new Set(gens.map((i) => (P.get(i).neRaw || '').replace(/-/g, '')).filter((x) => x.length === 8));
  const lignes = l.map((p) => ({ on: cle.has(p.birth?.date), n: [].concat(p.name?.last || '').join(' '), pr: [].concat(p.name?.first || '').join(' '), a: d(p.birth?.date), b: v(p.birth?.location?.city), c: d(p.death?.date), e: v(p.death?.location?.city), k: p.birth?.date })).sort((x, y) => y.on - x.on || (x.k > y.k ? 1 : -1));
  z.innerHTML = `<table><thead><tr><th>Nom</th><th>Prénoms</th><th>Naissance</th><th>Décès</th></tr></thead><tbody>${lignes.map((x) => `<tr class="${x.on ? 'on' : ''}"><td>${html(x.n)}</td><td>${html(x.pr)}</td><td>${html(x.a)}<br><small>${html(x.b)}</small></td><td>${html(x.c)}<br><small>${html(x.e)}</small></td></tr>`).join('')}</tbody></table>`;
}
