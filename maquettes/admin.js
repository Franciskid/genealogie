// La page d'administration : une vue d'ensemble, ce qui a changé, le retour en arrière, les visites, les comptes des proches.
// Tout vient de l'API (voir modifs.py et visites.py) ; le serveur refuse ses données à quiconque n'administre pas.
// Ce fichier se charge après admin-controles.js, admin-visites.js et admin-ensemble.js, et avant que l'application démarre.

// Ajouter un bloc depuis un autre fichier, avant ou après celui-ci : (window.BLOCS_ADMIN ||= []).push({ cle, titre, peindre(zone) }).
// « peindre » remplit l'élément qu'on lui tend, à chaque affichage (elle peut être async). Le bloc paraît au bas de la vue d'ensemble ;
// avec « onglet: true », il a son propre onglet (/admin/cle). Le titre est posé par la page.
var BLOCS_ADMIN = window.BLOCS_ADMIN || [];

// « ?avant=12 » : l'arbre tel qu'il était après le changement n° 12, à regarder sans rien pouvoir modifier.
var APERCU = (() => { const v = new URLSearchParams(location.search).get('avant'); return /^\d{1,9}$/.test(v || '') ? +v : null; })();
if (APERCU != null) chargerFamille.urls = [`/api/avant?n=${APERCU}`];

const { montrerAdmin, adresseAdmin } = (() => {
  const zone = document.createElement('section'); zone.id = 'admin'; zone.hidden = true; $('main').append(zone);

  /* ---------- Parler au serveur ---------- */

  async function api(chemin, corps) {
    let r, d;
    try {
      r = await fetch(chemin, corps === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Genealogie': '1' }, body: JSON.stringify(corps) });
      d = await r.json();
    } catch {
      throw Object.assign(new Error(r ? 'Le serveur a répondu de travers. La session est peut-être terminée : rechargez la page.' : 'Le serveur ne répond pas. Vérifiez la connexion, ou rechargez la page.'), { code: r?.status || 0, d: {} });
    }
    if (!r.ok) throw Object.assign(new Error(d.erreur || 'Le serveur n’a pas pu faire cela.'), { code: r.status, d });
    return d;
  }
  let droits = null, demande = null; // admin, modifiable, utilisateur ; redemandé si la première fois échoue
  const moi = () => (demande ||= api('/api/moi').then((d) => (droits = d), (e) => { demande = null; throw e; }));

  /* ---------- L'entrée dans l'en-tête, pour qui administre seulement ---------- */

  const entree = document.createElement('a'); entree.id = 'b-admin'; entree.href = '/admin'; entree.hidden = true; entree.title = 'Administration'; entree.setAttribute('aria-label', 'Administration');
  entree.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09c-.66 0-1.25.4-1.51 1Z"/></svg>';
  $('#b-theme').before(entree);
  const sortie = document.createElement('button'); sortie.type = 'button'; sortie.id = 'b-logout'; sortie.hidden = true; sortie.title = 'Se déconnecter'; sortie.setAttribute('aria-label', 'Se déconnecter');
  sortie.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/></svg>';
  $('#b-theme').after(sortie);
  sortie.addEventListener('click', async () => { try { await api('/api/logout', {}); } catch {} location.assign('/login'); });
  entree.addEventListener('click', (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button || APERCU != null || !pret) return; e.preventDefault(); aller('ensemble', ''); });
  moi().then((d) => { entree.hidden = !d.admin; sortie.hidden = d.auth !== 'local'; compter(d.attente || 0); }, () => {});
  let attente = 0; // les propositions à valider : leur nombre se voit de toutes les pages
  function compter(n) {
    attente = n; const t = n ? `Administration, ${n} à valider` : 'Administration';
    entree.title = t; entree.setAttribute('aria-label', t); entree.dataset.n = n > 99 ? '99+' : n || '';
    const x = $('[data-onglet="valider"] .n', zone); if (x) x.textContent = n ? ` ${n}` : '';
  }
  const recompter = async () => { if (document.hidden || !droits?.admin) return; try { compter((await api('/api/moi')).attente || 0); } catch {} };
  addEventListener('focus', recompter); document.addEventListener('visibilitychange', recompter); // pas de minuterie : elle ferait durer la visite d’un onglet laissé là

  /* ---------- Dates, noms, petits mots ---------- */

  const quandDe = (iso) => new Date(iso), jourMeme = (a, b) => a.toDateString() === b.toDateString();
  const jour = (iso) => {
    const d = quandDe(iso), a = new Date(), h = new Date(a); h.setDate(h.getDate() - 1);
    return jourMeme(d, a) ? 'Aujourd’hui' : jourMeme(d, h) ? 'Hier' : maj(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== a.getFullYear() && { year: 'numeric' }) }));
  };
  const heure = (iso) => quandDe(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const moment = (iso) => { const j = jour(iso); return `${j === 'Aujourd’hui' || j === 'Hier' ? j.toLowerCase() : `le ${j[0].toLowerCase()}${j.slice(1)}`} à ${heure(iso)}`; };
  const auteur = (e) => (e.qui === droits?.utilisateur ? 'Vous' : e.nom || e.qui || 'Inconnu');
  const coupe = (s, n = 90) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

  // Les noms : ceux de l'arbre chargé, sinon ceux que le journal a gardés (une personne retirée, ou créée depuis).
  const connus = new Map(), familles = new Map();
  function apprendre(e) {
    for (const g of e.gestes || []) {
      if (g.g === 'personne' && g.neuf) connus.set(g.id, { prenom: g.champs.prenom, nom: g.champs.nom, sexe: g.champs.sexe });
      else if (g.g === 'retirer' && g.type === 'personne' && g.avant?.fiche) connus.set(g.id, g.avant.fiche);
      else if (g.libelle && ['personne', 'photo', 'metier', 'honneur', 'enfant', 'souvenir', 'raison', 'celebre'].includes(g.g) && !connus.has(g.id)) connus.set(g.id, { libelle: g.libelle });
      if (g.g === 'union') familles.set(g.id, { ...familles.get(g.id), ...('pere' in g.champs && { pere: g.champs.pere }), ...('mere' in g.champs && { mere: g.champs.mere }) });
      if (g.g === 'retirer' && g.type === 'union' && g.avant?.fiche) familles.set(g.id, g.avant.fiche);
    }
  }
  const personne = (id) => P.get(id) || connus.get(id);
  const nomTexte = (id) => { const p = personne(id); return p ? p.libelle || [p.prenom, p.nom && nomAffiche(p.nom)].filter(Boolean).join(' ') || id : id || 'personne'; };
  const nomGras = (p) => (p.libelle ? `<b>${html(p.libelle)}</b>` : p.nom ? `${p.prenom ? `${html(p.prenom)} ` : ''}<b>${html(nomAffiche(p.nom))}</b>` : `<b>${html(p.prenom || '')}</b>`);
  const qui = (id) => { // le nom, et un lien vers sa fiche quand elle est dans l'arbre
    const p = personne(id); if (!p) return `<b>${html(id || 'personne')}</b>`;
    return P.has(id) ? `<a href="/personne/${encodeURIComponent(id)}" data-p="${html(id)}">${nomGras(p)}</a>` : `<span>${nomGras(p)}</span>`;
  };
  const famille = (uid) => { const f = F.find((u) => u.id === uid), j = familles.get(uid); return { pere: j && 'pere' in j ? j.pere : f?.pere, mere: j && 'mere' in j ? j.mere : f?.mere }; };
  const deQui = (ids) => ids.filter(Boolean).map((x) => `${de(nomTexte(x)).startsWith('d’') ? 'd’' : 'de '}${qui(x)}`).join(' et ');
  const couple = (u) => [u.pere, u.mere].filter(Boolean).map(qui).join(' et ') || 'une famille';

  /* ---------- Ce qu'un geste a changé, en clair ---------- */

  const CHAMPS = {
    dit: 'Ce que le document établit',
    prenom: 'Prénom', prenoms: 'Prénoms', nom: 'Nom', surnom: 'Surnom', sexe: 'Sexe', metier: 'Métier', notes: 'Notes', vivant: 'En vie', confiance: 'Confiance',
    'naissance.date': 'Date de naissance', 'naissance.lieu': 'Lieu de naissance', 'deces.date': 'Date de décès', 'deces.lieu': 'Lieu de décès', sources: 'Sources', biographie: 'Biographie', adresses: 'Adresses',
    pere: 'Père', mere: 'Mère', date: 'Date du mariage', lieu: 'Lieu', divorce: 'Divorce', accroche: 'Accroche', origine: 'Origine', histoire: 'Histoire', doutes: 'Doutes', sens: 'Sens', devise: 'Devise',
    armes: 'Description des armes', eteinte: 'Famille éteinte', lieux: 'Lieux', reperes: 'Repères', titre: 'Titre', texte: 'Texte', epoque: 'Époque', personnes: 'Personnes', quoi: 'Intitulé', famille: 'Genre',
    annee: 'Année', auteur: 'Raconté par', pour: 'Pour',groupe: 'Domaine', legende: 'Légende', source: 'Source', fichier: 'Image', photo: 'Image', description: 'Description', court: 'Nom court', faits: 'Dates marquantes', wiki: 'Page Wikipédia',
  };
  const vide = (v) => v == null || v === '' || (Array.isArray(v) && !v.length);
  function element(k, x) { // un élément d'une liste : une source, une adresse, un repère…
    if (typeof x === 'string') return html(x);
    if (Array.isArray(x)) return html(x.filter(Boolean).join(' : '));
    if (k === 'personnes') return `${qui(x.id)}${x.role ? `, ${html(x.role)}` : ''}`;
    if (k === 'adresses') return html([x.adresse, x.lieu, x.date, x.note].filter(Boolean).join(', '));
    if (k === 'lieux') return html([x.nom, x.commune, x.note].filter(Boolean).join(', '));
    const lien = x.url ? x.url.replace(/^https?:\/\/(www\.)?/, '') : '';
    return html(coupe([x.titre, x.dit].filter(Boolean).join(' : ') || lien, 180));
  }
  function valeur(k, v) { // une valeur, telle qu'on la dirait
    if (k === 'vivant' || k === 'eteinte') return v ? 'oui' : 'non';
    if (k === 'sexe') return v === 'M' ? 'homme' : v === 'F' ? 'femme' : html(v);
    if (k === 'confiance') return { sure: 'sûr', probable: 'probable', possible: 'possible' }[v] || html(v);
    if (/date$|^divorce$/.test(k)) return html(v === 'oui' ? 'oui' : analyserDate(v).long);
    if (k === 'pere' || k === 'mere') return qui(v);
    if (k === 'groupe') return html(VIES.groupes.find((g) => g.cle === v)?.nom || v);
    if (k === 'lieu' && typeof v === 'object') return html([v.nom, v.commune, v.departement].filter(Boolean).join(', '));
    return html(v);
  }
  const replis = new Set(); // les longs textes qu'on a demandé à lire en entier
  function texteChange(a, b, cle) { // un long texte : seulement le passage qui change, avec un peu d'autour
    const x = String(a).split(/(\s+)/), y = String(b).split(/(\s+)/); let i = 0, j = 0;
    while (i < x.length && i < y.length && x[i] === y[i]) i++;
    while (j < x.length - i && j < y.length - i && x[x.length - 1 - j] === y[y.length - 1 - j]) j++;
    const avant = x.slice(Math.max(0, i - 16), i).join(''), apres = x.slice(x.length - j, x.length - j + 16).join(''), ote = x.slice(i, x.length - j).join(''), mis = y.slice(i, y.length - j).join('');
    return long(`${i > 16 ? '… ' : ''}${html(avant)}${ote.trim() ? `<del>${html(ote)}</del>` : ''}${ote.trim() && mis.trim() ? ' ' : ''}${mis.trim() ? `<ins>${html(mis)}</ins>` : ''}${html(apres)}${j > 16 ? ' …' : ''}`, ote.length + mis.length, cle);
  }
  const long = (h, taille, cle) => (taille < 260 ? h : `<span class="passage${replis.has(cle) ? ' ouvert' : ''}">${h}</span><button type="button" class="suite" data-repli="${html(cle)}" aria-expanded="${replis.has(cle)}">${replis.has(cle) ? 'Replier' : 'Voir en entier'}</button>`);
  function ecart(k, a, b, cle) { // ancienne valeur barrée, nouvelle à côté
    if (Array.isArray(a) || Array.isArray(b)) {
      const x = (a || []).map((v) => JSON.stringify(v)), y = (b || []).map((v) => JSON.stringify(v));
      const ote = (a || []).filter((v, i) => !y.includes(x[i])), mis = (b || []).filter((v, i) => !x.includes(y[i]));
      if (!ote.length && !mis.length) return `<span class="doux">ordre changé</span>`;
      return `<ul>${ote.map((v) => `<li><del>${element(k, v)}</del></li>`).join('')}${mis.map((v) => `<li><ins>${element(k, v)}</ins></li>`).join('')}</ul>`;
    }
    if (vide(b)) return `<del>${valeur(k, a)}</del> <span class="doux">effacé</span>`;
    if (typeof b === 'string' && typeof a === 'string' && (a.length > 90 || b.length > 90)) return texteChange(a, b, cle);
    if (vide(a)) return `<ins>${long(valeur(k, b), String(b).length, cle)}</ins>`;
    return `<del>${valeur(k, a)}</del> <ins>${valeur(k, b)}</ins>`;
  }
  const tableau = (lignes) => (lignes.length ? `<dl>${lignes.map(([t, v]) => `<div><dt>${t}</dt><dd>${v}</dd></div>`).join('')}</dl>` : '');
  const ecarts = (champs, avant, cle, sauf = []) => tableau(Object.entries(champs).filter(([k, v]) => !sauf.includes(k) && !(vide(v) && vide(avant?.[k]))).map(([k, v]) => [CHAMPS[k] || k, ecart(k, avant?.[k], v, `${cle}-${k}`)]));
  const neufs = (champs, cle, sauf = []) => tableau(Object.entries(champs).filter(([k, v]) => !sauf.includes(k) && !vide(v)).map(([k, v]) => [CHAMPS[k] || k, Array.isArray(v) ? `<ul>${v.map((x) => `<li>${element(k, x)}</li>`).join('')}</ul>` : long(valeur(k, v), String(v).length, `${cle}-${k}`)]));
  const vignette = (dossier, f, alt) => (f ? `<a class="vignette" href="/donnees/${dossier}/${encodeURIComponent(f)}" target="_blank" rel="noopener"><img src="/donnees/${dossier}/${dossier === 'photos' ? 'petit/' : ''}${encodeURIComponent(f)}" alt="${alt}" loading="lazy"></a>` : '');
  const naissance = (p) => { const n = p?.naissance?.date || p?.['naissance.date']; return n ? `, né${p.sexe === 'F' ? 'e' : ''} en ${html(analyserDate(n).court)}` : ''; };

  function phrase(g, k, annule = false) { // [phrase, détail]
    const c = g.champs, a = g.avant || {};
    switch (g.g) {
      case 'personne':
        return g.neuf ? [`Ajout ${deQui([g.id])}`, neufs(c, k, ['prenom', 'nom', 'confiance'])] : [qui(g.id), ecarts(c, a, k)];
      case 'union': {
        const u = famille(g.id), qu = couple(g.neuf ? { pere: c.pere, mere: c.mere } : u);
        return [g.neuf ? `Union ajoutée : ${qu}` : `Union : ${qu}`, g.neuf ? neufs(c, k, ['pere', 'mere', 'confiance']) : ecarts(c, a, k)];
      }
      case 'enfant': {
        const p = personne(g.id), f = p?.sexe === 'F', u = famille(g.union), parents = [u.pere, u.mere].filter(Boolean);
        if (!g.present) return [`${qui(g.id)} retiré${f ? 'e' : ''} des enfants ${parents.length ? deQui(parents) : 'd’une famille'}`, ''];
        return [`${qui(g.id)} ajouté${f ? 'e' : ''} comme ${p?.sexe === 'M' ? 'fils' : f ? 'fille' : 'enfant'} ${parents.length ? deQui(parents) : 'd’une famille'}`, ''];
      }
      case 'ordre': {
        const u = famille(g.union);
        return [`Ordre des enfants : ${couple(u)}`, tableau([['Avant', `<del>${(a.enfants || []).map((x) => html(nomTexte(x))).join(', ')}</del>`], ['Après', g.enfants.map(qui).join(', ')]])];
      }
      case 'retirer': {
        const f = a.fiche || {};
        if (g.type === 'personne') return [`Retrait ${de(nomTexte(g.id)).startsWith('d’') ? 'd’' : 'de '}${qui(g.id)}${naissance(f)}`, ''];
        if (g.type === 'union') return [`Union retirée : ${couple(f)}`, ''];
        return [`Récit retiré : « ${html(f.titre || g.libelle || g.id)} »`, ''];
      }
      case 'nom':
        return [`Histoire du nom <a href="/nom/${encodeURIComponent(g.nom)}"><b>${html(nomAffiche(g.nom))}</b></a>`, ecarts(c, a, k)];
      case 'renommer':
        return [`Nom <del><b>${html(g.de)}</b></del> <ins><b>${html(g.vers)}</b></ins>`, `<p class="doux">${pluriel(a.ids?.length || 0, 'personne')} : ${(a.ids || []).slice(0, 6).map(qui).join(', ')}${a.ids?.length > 6 ? ' …' : ''}</p>`];
      case 'armes': {
        const ancien = a.armes?.[0];
        if (!c) return [`Armoiries ${de(nomAffiche(g.nom)).startsWith('d’') ? 'd’' : 'de '}<b>${html(nomAffiche(g.nom))}</b> masquées`, vignette('armes', ancien?.fichier, 'Armoiries masquées')];
        const neuf = c.photo || c.fichier;
        return [`Armoiries ${de(nomAffiche(g.nom)).startsWith('d’') ? 'd’' : 'de '}<b>${html(nomAffiche(g.nom))}</b>`,
          `${neuf ? `<div class="vignettes">${ancien && ancien.fichier !== neuf ? `<span class="ancienne">${vignette('armes', ancien.fichier, 'Anciennes armoiries')}</span>` : ''}${vignette('armes', neuf, 'Nouvelles armoiries')}</div>` : ''}${ecarts({ ...('texte' in c && { description: c.texte }), ...('source' in c && { source: c.source }) }, { source: ancien?.source, description: ancien?.legende }, k)}`];
      }
      case 'recit':
        return g.neuf ? [`Nouveau récit : <a href="/vies/recit/${encodeURIComponent(g.id)}">« ${html(c.titre)} »</a>`, neufs(c, k, ['titre', 'confiance'])]
          : [`Récit <a href="/vies/recit/${encodeURIComponent(g.id)}">« ${html(c.titre || g.libelle || g.id)} »</a>`, ecarts(c, a, k)];
      case 'metier': {
        const vieux = a.champs || {};
        return c ? [`Métier ${deQui([g.id])}`, ecarts(c, vieux, k)] : [`Métier retiré des Vies pour ${qui(g.id)}`, neufs(vieux, k, ['id'])];
      }
      case 'honneur': {
        const vieux = a.champs || {};
        if (g.neuf) return [`Honneur pour ${qui(g.id)}`, neufs(c, k, ['confiance'])];
        return c ? [`Honneur ${deQui([g.id])}${vieux.quoi && !c.quoi ? ` : ${html(vieux.quoi)}` : ''}`, ecarts(c, vieux, k)] : [`Honneur retiré pour ${qui(g.id)}`, neufs(vieux, k, ['id', 'cle', 'confiance', 'famille'])];
      }
      case 'raison': return [`Pourquoi ce nom : ${qui(g.id)}`, c ? ecarts(c, a, k) : neufs(a.champs || {}, k, ['id'])];
      case 'celebre': return [`${c ? 'Personnalité' : 'Retrait des personnalités'} : ${qui(g.id)}`, c ? ecarts(c, a, k) : ''];
      case 'document': {
        const lien = !annule;
        const titre = lien ? `<a href="/donnees/documents/${encodeURIComponent(g.fichier)}" target="_blank" rel="noopener">${html(c.titre)}</a>` : html(c.titre);
        return [`Document pour ${g.references.map(qui).join(', ')}`, `<p>${titre}${c.date ? ' · ' + html(c.date) : ''}</p><p>${html(c.dit)}</p>`];
      }
      case 'photo': {
        const titre = { ajouter: `Photo ajoutée pour ${qui(g.id)}`, principale: `Photo principale choisie pour ${qui(g.id)}`, legender: `Légende d’une photo ${deQui([g.id])}`, masquer: `Photo masquée pour ${qui(g.id)}` }[g.action];
        return [titre, `<div class="vignettes">${vignette('photos', g.fichier, `Photo ${html(de(nomTexte(g.id)))}`)}<div>${g.action === 'legender' ? ecarts(c, a, k) : c ? neufs(c, k) : ''}</div></div>`];
      }
      case 'souvenir': {
        const x = c || a.champs || {};
        return [`Souvenir ${c ? 'ajouté à' : 'retiré de'} la fiche ${deQui([g.id])}`, `<blockquote>${long(html(x.texte || ''), String(x.texte || '').length, k)}</blockquote><p class="doux">Raconté par ${html(x.auteur || '')}</p>`];
      }
      case 'import': {
        const cpt = g.compte || {}, av = g.avant || {}, fmt = (g.format || '').toUpperCase();
        const details = [
          ['Mode', g.mode === 'remplacer' ? 'Remplacement complet' : 'Ajout / fusion'],
          ...(g.fichier ? [['Fichier', html(g.fichier)]] : []),
          ['Importé', `${pluriel(cpt.personnes || 0, 'personne')}, ${pluriel(cpt.unions || 0, 'famille')}`],
          ...(av.personnes != null ? [['Avant l’opération', `${pluriel(av.personnes, 'personne')}, ${pluriel(av.unions || 0, 'famille')}`]] : []),
          ...(g.apercu?.length ? [['Aperçu', html(g.apercu.slice(0, 6).join(', ') + (cpt.personnes > 6 ? '…' : ''))]] : []),
        ];
        const titreImp = g.mode === 'remplacer' && !(cpt.personnes > 0)
          ? 'Réinitialisation des données (arbre vidé)'
          : `Import ${html(fmt || 'de données')}${g.fichier ? ` : <b>${html(g.fichier)}</b>` : ''}`;
        return [titreImp, tableau(details)];
      }
      default: return [html(g.g), ''];
    }
  }
  const GENRES = [['', 'Tous les changements'], ['imports', 'Imports de données'], ['personnes', 'Personnes'], ['familles', 'Familles'], ['documents', 'Documents'], ['photos', 'Photos'], ['noms', 'Noms et armoiries'], ['vies', 'Récits et honneurs'], ['retours', 'Annulations']];
  const genreDe = (g) => (g.g === 'import' ? 'imports' : g.g === 'personne' || (g.g === 'retirer' && g.type === 'personne') ? 'personnes' : ['union', 'enfant', 'ordre'].includes(g.g) || (g.g === 'retirer' && g.type === 'union') ? 'familles'
    : g.g === 'document' ? 'documents' : g.g === 'photo' ? 'photos' : ['nom', 'renommer', 'armes', 'raison'].includes(g.g) ? 'noms' : 'vies');
  const genresDe = (e) => (e.gestes ? new Set(e.gestes.map(genreDe)) : new Set(['retours']));

  /* ---------- Le journal, lu par morceaux ---------- */

  function flux() {
    return {
      entrees: [], suite: true, total: null, version: 0, filtre: {}, tour: 0, attente: null,
      vider(filtre = {}) { this.tour++; Object.assign(this, { entrees: [], suite: true, total: null, filtre, attente: null }); },
      async lire(avant, nombre) {
        const q = new URLSearchParams({ nombre }); if (avant) q.set('avant', avant); for (const [k, v] of Object.entries(this.filtre)) if (v) q.set(k, v);
        const d = await api(`/api/journal?${q}`); d.entrees.forEach(apprendre); return d;
      },
      plus() { // la page suivante, une seule à la fois
        if (this.attente || !this.suite) return this.attente || Promise.resolve();
        const tour = this.tour;
        return (this.attente = this.lire(this.entrees.at(-1)?.n, 60).then((d) => {
          if (tour !== this.tour) return;
          this.entrees.push(...d.entrees); Object.assign(this, { suite: d.suite, total: d.total, version: d.version, attente: null });
        }, (e) => { if (tour === this.tour) this.attente = null; throw e; }));
      },
      async relire() { // après une écriture : tout ce qu'on avait, avec ses nouvelles marques
        const voulu = Math.max(60, this.entrees.length + 4), tour = ++this.tour, lus = []; let d = { suite: true };
        while (d.suite && lus.length < voulu) { d = await this.lire(lus.at(-1)?.n, 200); lus.push(...d.entrees); if (tour !== this.tour) return; }
        Object.assign(this, { entrees: lus, suite: d.suite, total: d.total, version: d.version, attente: null });
      },
    };
  }
  const H = flux(), T = flux(); // l'historique filtré, et la ligne du temps entière

  /* ---------- Les écritures ---------- */

  let perime = false; // l'arbre chargé ne montre plus ce que dit le serveur
  const mot = document.createElement('div'); mot.id = 'admin-mot'; mot.setAttribute('role', 'status'); document.body.append(mot);
  function dire(texte, action, erreur) {
    clearTimeout(dire.t); mot.className = erreur ? 'erreur' : ''; mot.innerHTML = `<p>${html(texte)}</p>${action ? `<button type="button" data-agir>${html(action[0])}</button>` : ''}<button type="button" data-clore aria-label="Fermer">×</button>`;
    mot.agir = action?.[1]; mot.classList.add('vu'); dire.t = setTimeout(taire, erreur || action ? 9000 : 4000);
  }
  function taire() { mot.classList.remove('vu'); mot.innerHTML = ''; }
  mot.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const agir = 'agir' in b.dataset && mot.agir; taire(); if (agir) agir(); });

  const boite = document.createElement('dialog'); boite.id = 'admin-boite'; boite.setAttribute('aria-labelledby', 'admin-boite-titre'); document.body.append(boite);
  // Une question ; rend vrai si l'on confirme. « saisie » : le mot à recopier avant de pouvoir le faire.
  function demander({ titre, corps = '', oui, saisie, danger }) {
    boite.innerHTML = `<form method="dialog"><h2 id="admin-boite-titre">${html(titre)}</h2>${corps}${saisie ? `<label class="saisie">Pour confirmer, écrivez <b>${html(saisie)}</b><input type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"></label>` : ''}<div class="choisir"><button value="" class="bouton" formnovalidate>Ne rien faire</button><button value="oui" class="fort${danger ? ' danger' : ''}"${saisie ? ' disabled' : ''}>${html(oui)}</button></div></form>`;
    const champ = $('input', boite); if (champ) champ.oninput = () => { $('[value="oui"]', boite).disabled = champ.value.trim() !== saisie; };
    boite.returnValue = ''; boite.showModal(); (champ || $('[value=""]', boite)).focus();
    return new Promise((r) => boite.addEventListener('close', () => r(boite.returnValue === 'oui'), { once: true }));
  }
  boite.addEventListener('pointerdown', (e) => { const r = boite.getBoundingClientRect(); if (e.target === boite && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) boite.close(); }); // toucher à côté ferme, sans rien faire
  boite.addEventListener('keydown', (e) => { if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return; e.preventDefault(); $('[value="oui"]', boite).click(); }); // Entrée, une fois le mot recopié
  // Le serveur titre en comptant des « entrées » et leurs numéros, que la page ne montre pas.
  const titre = (e) => {
    let dedans = 0; // des guillemets dans des guillemets : les seconds sont anglais
    return e.resume.replace(/l’entrée n° (\d+)/g, (s, n) => { const c = H.entrees.find((x) => x.n === +n) || T.entrees.find((x) => x.n === +n); return c ? `l’état d’après « ${coupe(c.resume, 70)} »` : 'un moment passé'; })
      .replace(/de (\d+) entrées/g, 'de $1 changements').replace(/« | »/g, (m) => (m === '« ' ? (dedans++ ? '“' : m) : --dedans ? '”' : m));
  };
  const listeEntrees = (l) => `<ul class="liste">${l.map((e) => `<li><span>${maj(moment(e.quand))}, ${html(auteur(e))}</span>${html(titre(e))}</li>`).join('')}</ul>`;

  async function ecrire1(chemin, corps) {
    const r = await api(chemin, corps); perime = true; choisis.clear(); return r;
  }
  async function annuler(ns, avecSuites, message = 'Changement annulé.', retour = 'Rétablir') {
    if (annuler.enCours) return; annuler.enCours = true; zone.classList.add('occupe');
    let suites = null;
    try {
      const r = await ecrire1('/api/annuler', { ns, avec_suites: avecSuites });
      await relire();
      dire(r.annulees.length > 1 && message === 'Changement annulé.' ? `${r.annulees.length} changements annulés.` : message, [retour, () => annuler([r.n], undefined, 'C’est rétabli.', 'Annuler à nouveau')]);
    } catch (e) {
      suites = e.d?.suites;
      if (!suites) { if (e.code === 409) await relire().catch(() => {}); dire(e.message, null, true); }
    } finally { annuler.enCours = false; zone.classList.remove('occupe'); }
    if (suites && await demander({ titre: suites.length > 1 ? `${suites.length} changements plus récents en dépendent` : 'Un changement plus récent en dépend', corps: `<p>On ne peut pas annuler l’un sans l’autre.</p>${listeEntrees(suites)}`, oui: 'Annuler ensemble' })) annuler(ns, true, message, retour);
  }
  const entreeN = async (n) => H.entrees.find((x) => x.n === n) || (await api(`/api/journal?avant=${n + 1}&nombre=1`)).entrees[0]; // quel que soit le filtre
  async function retablir(n) {
    const e = H.entrees.find((x) => x.n === n); if (!e?.annulee_par) return;
    try {
      const a = e.annulee_par, par = await entreeN(a);
      const autres = (par?.annule || []).filter((x) => x !== n);
      if (autres.length) {
        const l = await Promise.all(par.annule.slice(0, 30).map(entreeN));
        if (!await demander({ titre: `Rétablir ${par.annule.length} changements ?`, corps: `<p>Ils ont été annulés ensemble, et reviennent ensemble.</p>${listeEntrees(l.filter(Boolean))}${par.annule.length > 30 ? `<p>Et ${par.annule.length - 30} autres.</p>` : ''}`, oui: 'Tout rétablir' })) return;
      }
      annuler([a], undefined, 'C’est rétabli.', 'Annuler à nouveau');
    } catch (err) { dire(err.message, null, true); }
  }

  /* ---------- La page ---------- */

  let onglet = 'ensemble', cible = '', fiche = false, genre = '', quels = '', qui_ = '', voulu = 40, instant = null;
  const choisis = new Set(), auteurs = new Map(), ouvertes = new Set();
  // [clé, titre, titre court au téléphone]
  const onglets = () => [['ensemble', 'Vue d’ensemble', 'Ensemble'], ['donnees', 'Données'], ['valider', 'À valider', 'Valider'], ['historique', 'Historique'], ['temps', 'Revenir en arrière', 'Retour'], ['visites', 'Visites'], ['acces', 'Accès'], ...BLOCS_ADMIN.filter((b) => b.onglet).map((b) => [b.cle, b.titre])];

  function adresseAdmin(q) {
    if (onglet === 'historique') { if (fiche) q.set('cible', cible); else if (cible) q.set('mot', cible); if (genre) q.set('genre', genre); if (quels) q.set('quels', quels); if (qui_) q.set('par', qui_); }
    if (onglet === 'temps' && instant != null && instant !== T.entrees[0]?.n) q.set('moment', instant);
    return onglet === 'ensemble' ? '/admin' : `/admin/${onglet}`;
  }
  function aller(o, c = cible) { onglet = o; if (c !== cible) { cible = c; fiche = false; voulu = 40; } montrer('admin'); ecrire(); peindre(); $('#admin').scrollTop = 0; }
  function montrerAdmin(x) { // depuis l'adresse ; « montrer » doit venir tout de suite, avant toute attente
    if (APERCU != null) { location.assign(`/admin${x ? `/${encodeURIComponent(x)}` : ''}`); return; } // l'arbre chargé est ancien : on repart de neuf
    const q = new URLSearchParams(location.search);     fiche = q.has('cible'); cible = (q.get('cible') || q.get('mot') || '').slice(0, 100); genre = GENRES.some(([k]) => k === q.get('genre')) ? q.get('genre') : ''; quels = ['vigueur', 'annules'].includes(q.get('quels')) ? q.get('quels') : ''; qui_ = (q.get('par') || '').slice(0, 100);
    onglet = onglets().some(([k]) => k === x) ? x : cible ? 'historique' : 'ensemble'; // « /admin?cible=… » : l'historique d'une fiche
    instant = /^\d{1,9}$/.test(q.get('moment') || '') ? +q.get('moment') : null;
    montrer('admin'); peindre();
  }

  async function peindre() {
    const tour = (peindre.tour = (peindre.tour || 0) + 1);
    try { await moi(); } catch (e) { rate(zone, e); return; }
    if (tour !== peindre.tour) return;
    entree.setAttribute('aria-current', 'page'); entree.hidden = !droits.admin;
    if (!droits.admin) { zone.innerHTML = '<div class="page reserve"><h2>Page réservée</h2><p>Seule la personne qui s’occupe de l’arbre peut l’ouvrir.</p><a class="fort" href="/">Voir l’arbre</a></div>'; return; }
    if (!$('.page-admin', zone)) zone.innerHTML = '<div class="page page-admin"><div class="entete"><div><h2>Administration</h2></div><div class="groupe onglets" role="group" aria-label="Rubriques"></div></div><div class="corps"></div></div>';
    const barre = $('.onglets', zone), l = onglets();
    if (barre.children.length !== l.length) barre.innerHTML = l.map(([k, t, court]) => `<button type="button" data-onglet="${html(k)}">${court ? `<span class="long">${t}</span><span class="court">${court}</span>` : html(t)}${k === 'valider' ? `<span class="n">${attente ? ` ${attente}` : ''}</span>` : ''}</button>`).join('');
    $$('[data-onglet]', zone).forEach((b) => b.setAttribute('aria-pressed', b.dataset.onglet === onglet));
    $(`[data-onglet="${CSS.escape(onglet)}"]`, barre)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const corps = $('.corps', zone); corps.className = `corps ${onglet}`;
    const bloc = BLOCS_ADMIN.find((b) => b.onglet && b.cle === onglet);
    if (onglet === 'ensemble') ensemble.peindre(corps); else if (onglet === 'donnees') donneesVue.peindre(corps); else if (onglet === 'historique') historique(corps); else if (onglet === 'temps') temps(corps);
    else if (onglet === 'valider') valider.peindre(corps); else if (onglet === 'visites') venues.peindre(corps); else if (bloc) { corps.replaceChildren(); poserBloc(corps, bloc); } else acces(corps);
  }
  function poserBloc(dans, b) { // un bloc venu d'ailleurs : s'il échoue, le reste de la page n'en sait rien
    const s = document.createElement('section'); s.className = 'bloc ajoute'; s.dataset.cle = b.cle;
    s.innerHTML = `<div class="bloc-tete"><h3>${html(b.titre)}</h3></div><div></div>`; dans.append(s);
    const z = s.lastElementChild, rater = () => { z.innerHTML = '<p class="doux">Ce bloc n’a pas pu s’afficher.</p>'; };
    try { Promise.resolve(b.peindre(z)).catch(rater); } catch { rater(); }
  }
  const lectureSeule = () => (droits.modifiable ? '' : '<p class="avis">La modification n’est pas activée ici : on peut lire l’historique, pas le changer.</p>');
  const rate = (corps, e) => { corps.innerHTML = `<div class="rate"><p>${html(e.message)}</p><button type="button" class="fort" data-reessayer>Réessayer</button></div>`; };
  const VIDE = '<p class="vide">Aucun changement pour l’instant. Les corrections faites sur les fiches apparaîtront ici, et chacune pourra être annulée.</p>';

  async function relire() { // après une écriture, les deux listes repartent de la vérité du serveur
    await Promise.all([H.total == null ? null : H.relire(), T.total == null ? null : T.relire()]);
    apercus.clear(); if (etat.vue !== 'admin') return;
    if (onglet === 'historique') liste(); else if (onglet === 'temps') ligneDuTemps(); else if (onglet === 'ensemble') await ensemble.relire($('.corps', zone));
  }

  /* ---------- Historique ---------- */

  async function historique(corps) {
    const filtre = { cible, qui: qui_ }, pareil = H.total != null && H.filtre.cible === cible && H.filtre.qui === qui_;
    corps.innerHTML = `${lectureSeule()}<div class="filtres">
      <input type="search" id="admin-q" placeholder="Une personne ou un nom" aria-label="Chercher une personne ou un nom de famille" autocomplete="off" value="${fiche ? '' : html(cible)}">
      <select id="admin-genre" aria-label="Genre de changement">${GENRES.map(([k, t]) => `<option value="${k}"${genre === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <select id="admin-quels" aria-label="Annulés ou non">${[['', 'Annulés ou non'], ['vigueur', 'En vigueur'], ['annules', 'Annulés']].map(([k, t]) => `<option value="${k}"${quels === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
      <select id="admin-qui" aria-label="Auteur" hidden></select>
    </div>
    <p class="cible" hidden></p>
    <p class="compte" role="status"></p><div class="journal"></div><div class="bas" aria-hidden="true"></div>
    <div class="selection" hidden><p></p><button type="button" data-aucun>Désélectionner</button><button type="button" class="fort" data-annuler-choix></button></div>`;
    guet.disconnect(); guet.observe($('.bas', corps));
    if (!pareil) { H.vider(filtre); $('.journal', corps).innerHTML = '<p class="attend">Lecture de l’historique…</p>'; } else liste();
    try { if (pareil) await H.relire(); else await H.plus(); } catch (e) { rate(corps, e); return; }
    if (corps.isConnected && onglet === 'historique') liste();
  }
  const filtrees = () => H.entrees.filter((e) => (!genre || genresDe(e).has(genre)) && (quels === 'vigueur' ? !e.annulee && e.gestes : quels === 'annules' ? e.annulee && e.gestes : true));

  function boutonDe(e) { // annuler ou rétablir, selon ce qu'est l'entrée
    if (!droits.modifiable) return '';
    if (e.gestes) return e.annulee ? `<button type="button" class="bouton" data-retablir="${e.n}">Rétablir</button>` : `<button type="button" class="bouton" data-annuler="${e.n}">Annuler</button>`;
    // une annulation encore en vigueur se défait (on rétablit, ou l'on annule un rétablissement) ; défaite, elle n'a plus rien à proposer
    const retour = e.resume.startsWith('Retour'), redit = e.resume.startsWith('Rétablissement');
    return e.annulee ? '' : `<button type="button" class="bouton" data-annuler="${e.n}" data-sorte="${retour ? 'retour' : redit ? 'redit' : 'annulation'}">${retour ? 'Annuler ce retour' : redit ? 'Annuler' : 'Rétablir'}</button>`;
  }
  function ligne(e) {
    const agit = droits.modifiable, annulation = !e.gestes;
    let corps;
    if (annulation) corps = `<p class="titre">${html(titre(e))}</p>${e.annule.length > 1 ? `<p class="doux">${pluriel(e.annule.length, 'changement')}</p>` : ''}`;
    else {
      const tous = ouvertes.has(e.n) || e.gestes.length <= 4, vus = tous ? e.gestes : e.gestes.slice(0, 3);
      corps = `${vus.map((g, i) => { const [p, d] = phrase(g, `${e.n}-${i}`, e.annulee), perdu = !e.annulee && e.sans_effet.find((x) => x.geste === i); return `<div class="geste"><p class="titre">${p}</p>${d}${perdu ? `<p class="perdu">Ne s’applique plus : ${html(perdu.raison)}</p>` : ''}</div>`; }).join('')}${tous ? (e.gestes.length > 4 ? `<button type="button" class="suite" data-moins="${e.n}">Replier</button>` : '') : `<button type="button" class="suite" data-tous="${e.n}">Voir les ${e.gestes.length - 3} autres changements</button>`}`;
    }
    const par = e.annulee && H.entrees.find((x) => x.n === e.annulee_par);
    return `<li class="entree${e.annulee ? ' annulee' : ''}${annulation ? ' retour' : ''}${choisis.has(e.n) ? ' choisie' : ''}" data-n="${e.n}">
      ${agit && !e.annulee ? `<label class="tic"><input type="checkbox" data-choix="${e.n}"${choisis.has(e.n) ? ' checked' : ''} aria-label="Choisir : ${html(titre(e))}"></label>` : '<span class="tic"></span>'}
      <p class="quand"><time datetime="${html(e.quand)}">${heure(e.quand)}</time><span>${html(auteur(e))}</span></p>
      <div class="quoi">${corps}${e.approuve ? `<p class="etat">Proposé, puis ${e.modifiee ? 'retouché et ' : ''}accepté par ${e.approuve.qui === droits.utilisateur ? 'vous' : html(e.approuve.nom || e.approuve.qui || '')}</p>` : ''}${e.annulee? `<p class="etat">${annulation ? `Sans effet${par ? ` depuis ${moment(par.quand)}` : ''}` : `Annulé${par ? ` ${moment(par.quand)}` : ''}`}</p>` : ''}</div>
      <div class="agir">${boutonDe(e)}</div></li>`;
  }

  function liste() {
    const corps = $('.corps.historique', zone); if (!corps) return;
    const journal = $('.journal', corps), l = filtrees(), vus = l.slice(0, voulu), garde = document.activeElement, repere = journal.contains(garde) && [...garde.attributes].find((a) => a.name.startsWith('data-')), aussi = repere && garde.closest('.entree')?.dataset.n;
    for (const e of H.entrees) auteurs.set(e.qui, auteur(e));
    const c = $('.cible', corps); c.hidden = !fiche; if (fiche) c.innerHTML = `Ce qui concerne ${qui(cible)} <button type="button" class="bouton" data-tout-voir>Tout l’historique</button>`;
    const s = $('#admin-qui', corps); s.hidden = auteurs.size < 2 && !qui_; s.innerHTML = `<option value="">Tous les auteurs</option>${[...auteurs].map(([k, t]) => `<option value="${html(k)}"${qui_ === k ? ' selected' : ''}>${html(t)}</option>`).join('')}`;
    $('.filtres', corps).hidden = H.total === 0 && !cible && !qui_;
    const jours = d3.groups(vus, (e) => jour(e.quand));
    journal.innerHTML = vus.length ? jours.map(([j, es]) => `<div class="jour"><h3>${j}</h3><ol>${es.map(ligne).join('')}</ol></div>`).join('')
      : H.suite ? '<p class="attend">Lecture de l’historique…</p>' : H.total === 0 && !cible && !qui_ ? VIDE : '<p class="vide">Aucun changement ne correspond.</p>';
    $('.compte', corps).textContent = !H.total ? '' : genre || quels ? `${pluriel(l.length, 'changement')}${H.suite ? ' trouvés jusqu’ici' : ''}` : pluriel(H.total, 'changement');
    if (repere) ($(`[${repere.name}="${CSS.escape(repere.value)}"]`, journal) || (aussi && $(`.entree[data-n="${aussi}"] .agir button`, journal)))?.focus({ preventScroll: true }); // « Annuler » devenu « Rétablir » : le clavier reste là
    selection(); encore();
  }
  function selection() {
    const corps = $('.corps.historique', zone); if (!corps) return;
    for (const n of choisis) if (!H.entrees.some((e) => e.n === n && !e.annulee)) choisis.delete(n);
    const b = $('.selection', corps), k = choisis.size; b.hidden = !k; if (!k) return;
    $('p', b).textContent = k > 1 ? `${k} changements choisis` : 'Un changement choisi';
    $('[data-annuler-choix]', b).textContent = k > 1 ? `Annuler les ${k}` : 'L’annuler';
  }
  // Le bas de la liste en vue : on lit la suite.
  async function encore() {
    const corps = $('.corps.historique', zone), bas = corps && $('.bas', corps); if (!bas || zone.hidden || H.total == null) return;
    if (bas.getBoundingClientRect().top > zone.getBoundingClientRect().bottom + 500) return;
    const l = filtrees();
    if (l.length > voulu) { voulu += 40; liste(); }
    else if (H.suite) { try { await H.plus(); } catch (e) { dire(e.message, null, true); return; } voulu += 40; liste(); }
  }
  const guet = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) encore(); }, { root: zone, rootMargin: '0px 0px 500px' });

  /* ---------- Revenir en arrière ---------- */

  const apercus = new Map(), LARGE = matchMedia('(min-width: 901px)');
  async function temps(corps) {
    apercus.clear(); corps.innerHTML = `${lectureSeule()}<p class="intro">Choisissez un moment sur la ligne : l’arbre tel qu’il était, et ce qu’un retour annulerait.</p><div class="deux"><div class="ligne" role="radiogroup" aria-label="Choisir un moment"></div><div class="moment" aria-live="polite"></div></div><div class="bas" aria-hidden="true"></div>`;
    guetTemps.disconnect(); guetTemps.observe($('.bas', corps));
    if (T.total == null) $('.ligne', corps).innerHTML = '<p class="attend">Lecture de l’historique…</p>'; else ligneDuTemps();
    try {
      if (T.total == null) { T.vider(); await T.plus(); } else await T.relire();
      while (instant && T.suite && !T.entrees.some((e) => e.n === instant)) await T.plus(); // un moment ancien, demandé par son adresse
    } catch (e) { rate(corps, e); return; }
    if (corps.isConnected && onglet === 'temps') ligneDuTemps();
  }
  const guetTemps = new IntersectionObserver(async (e) => {
    if (!e.some((x) => x.isIntersecting) || !T.suite || T.total == null || zone.hidden) return;
    try { await T.plus(); ligneDuTemps(); } catch (err) { dire(err.message, null, true); }
  }, { root: zone, rootMargin: '0px 0px 500px' });

  function ligneDuTemps() {
    const corps = $('.corps.temps', zone); if (!corps) return;
    const l = $('.ligne', corps), detail = $('.moment', corps);
    if (detail) $('.deux', corps).append(detail); // au téléphone il est dans la ligne, qu'on va redessiner
    if (!T.entrees.length) { $('.deux', corps).innerHTML = VIDE; $('.intro', corps).hidden = true; return; }
    const tete = T.entrees[0].n; if (instant == null || (instant && !T.entrees.some((e) => e.n === instant))) instant = tete;
    const bouton = (n, contenu, plus = '') => `<button type="button" role="radio" data-instant="${n}" aria-checked="${n === instant}" tabindex="${n === instant ? 0 : -1}" class="${n > instant ? 'apres' : ''}${plus}">${contenu}</button>`;
    const avaitLeFocus = l.contains(document.activeElement);
    l.innerHTML = d3.groups(T.entrees, (e) => jour(e.quand)).map(([j, es]) => `<h3>${j}</h3>${es.map((e) => bouton(e.n, `<time>${heure(e.quand)}</time><span>${html(titre(e))}${e.n === tete ? '<small>L’arbre d’aujourd’hui</small>' : e.annulee ? '<small>Annulé depuis</small>' : ''}</span>`, e.annulee ? ' annulee' : '')).join('')}`).join('')
      + (T.suite ? '<p class="attend">La suite arrive…</p>' : bouton(0, '<time></time><span>Avant tout changement</span>', ' origine'));
    if (avaitLeFocus) $(`[data-instant="${instant}"]`, l)?.focus({ preventScroll: true });
    montrerInstant();
  }
  function choisirInstant(n) {
    instant = n; const corps = $('.corps.temps', zone);
    $$('[data-instant]', corps).forEach((b) => { const k = +b.dataset.instant; b.setAttribute('aria-checked', k === n); b.tabIndex = k === n ? 0 : -1; b.classList.toggle('apres', k > n); });
    const touche = $(`[data-instant="${n}"]`, corps), haut = touche.getBoundingClientRect().top;
    montrerInstant(); zone.scrollTop += touche.getBoundingClientRect().top - haut; // le moment touché ne saute pas
  }
  async function montrerInstant() {
    const corps = $('.corps.temps', zone), n = instant; if (!corps || n == null) return;
    const panneau = $('.moment', corps), choisi = $(`[data-instant="${n}"]`, corps);
    if (LARGE.matches) { if (panneau.parentElement !== $('.deux', corps)) $('.deux', corps).append(panneau); } else choisi?.after(panneau); // au téléphone, sous le moment choisi
    const tete = T.entrees[0].n, e = T.entrees.find((x) => x.n === n);
    const entete = `<p class="date">${n === 0 ? 'Avant tout changement' : n === tete ? 'Aujourd’hui' : `Après le changement fait ${moment(e.quand)}`}</p><h4>${n === 0 ? 'L’arbre tel qu’il a été mis en ligne' : html(titre(e))}</h4>`;
    let a = apercus.get(n);
    if (!a) {
      panneau.innerHTML = `${entete}<p class="attend">Calcul…</p>`; panneau.setAttribute('aria-busy', 'true');
      try { a = await api(`/api/revenir?n=${n}`); apercus.set(n, a); } catch (err) { if (n === instant) panneau.innerHTML = `${entete}<p class="doux">${html(err.message)}</p>`; return; }
      if (n !== instant || !panneau.isConnected) return;
    }
    panneau.removeAttribute('aria-busy');
    const d = a.personnes - a.personnes_maintenant, c = a.compte, rien = !a.entrees.length && !a.retablies.length;
    const touche = [[c.personnes, 'personne'], [c.unions, 'famille'], [c.photos, 'photo'], [c.noms, 'nom'], [c.recits, 'récit']].filter(([k]) => k).map(([k, t]) => pluriel(k, t));
    const bloc = (titre, l) => (l.length ? `<h5>${titre}</h5>${listeEntrees(l.slice(0, 8))}${l.length > 8 ? `<p class="doux">Et ${pluriel(l.length - 8, 'autre')}.</p>` : ''}` : '');
    panneau.innerHTML = `${entete}<p class="gens"><b>${nombre(a.personnes)}</b> personnes <span>${d ? `${nombre(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'} qu’aujourd’hui` : 'comme aujourd’hui'}</span></p>
      ${n === tete ? '' : rien ? '<p class="doux">Rien ne changerait : l’arbre était le même qu’aujourd’hui.</p>' : `${bloc(`Revenir ici annulerait ${pluriel(a.entrees.length, 'changement')}`, a.entrees)}${bloc(`${a.entrees.length ? 'Et rétablirait' : 'Revenir ici rétablirait'} ${pluriel(a.retablies.length, 'changement')}`, a.retablies)}${touche.length ? `<p class="doux">Sont concernés : ${touche.join(', ')}.</p>` : ''}`}
      ${n === tete ? '' : `<div class="actes"><a class="bouton" href="/?avant=${n}">Voir l’arbre à ce moment</a>${droits.modifiable && !rien ? `<button type="button" class="fort" data-revenir="${n}">Revenir à ce moment</button>` : ''}</div>
      ${droits.modifiable && !rien ? '<p class="note">Rien ne s’efface : ce retour s’ajoute à l’historique, et on peut l’annuler comme un changement.</p>' : ''}`}`;
  }
  async function revenir(n) {
    if (revenir.enCours) return; revenir.enCours = true; zone.classList.add('occupe');
    try {
      const r = await ecrire1('/api/revenir', { n, version: apercus.get(n)?.version });
      instant = r.n; await relire(); zone.scrollTo({ top: 0 });
      dire('L’arbre est revenu à ce moment.', ['Annuler ce retour', () => annuler([r.n], undefined, 'Le retour est annulé.', 'Revenir à nouveau')]);
    } catch (e) { apercus.clear(); await relire().catch(() => {}); dire(e.message, null, true); }
    finally { revenir.enCours = false; zone.classList.remove('occupe'); }
  }
  LARGE.addEventListener('change', () => { if (!zone.hidden && onglet === 'temps') montrerInstant(); });

  /* ---------- Accès ---------- */

  let comptes = null, visites = null, carte = null; // carte : le message à transmettre, montré une seule fois
  const lireComptes = async () => (comptes = await api('/api/comptes'));
  const aideDoublon = () => {
    if (comptes?.mode === 'local') return '<p>Choisissez un autre identifiant ou une autre adresse e-mail, ou réinitialisez le mot de passe du compte existant dans la liste ci-dessus.</p>';
    const lien = comptes?.keycloak_url ? `<a href="${html(comptes.keycloak_url)}" target="_blank" rel="noopener">Keycloak</a>` : 'votre console Keycloak';
    return `<p>Cette personne a peut-être déjà un compte. Pour lui ouvrir l’arbre sans en créer un second :</p><ol><li>ouvrez ${lien}, puis « Users » ;</li><li>ouvrez son compte, puis « Role mapping » ;</li><li>ajoutez le rôle <code>genealogie-user</code>.</li></ol>`;
  };
  const proposer = (prenom, nom) => [prenom, nom].map((s) => s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).filter(Boolean).join('.').slice(0, 50).replace(/^[.-]+|[.-]+$/g, '');

  async function acces(corps) {
    if (!comptes) corps.innerHTML = '<p class="attend">Lecture des comptes…</p>'; else pageAcces(corps);
    const venus = api('/api/visites?nombre=1').then((d) => d.personnes, () => null);
    try { await lireComptes(); } catch (e) { if (corps.isConnected && onglet === 'acces') rate(corps, e); return; }
    visites = await venus;
    if (corps.isConnected && onglet === 'acces') pageAcces(corps);
  }
  // Quelqu'un a pu recevoir ou perdre le droit pendant qu'on était ailleurs : au retour, on relit.
  const relireAcces = async () => {
    if (document.hidden || zone.hidden || onglet !== 'acces' || !comptes?.disponible || boite.open || relireAcces.enCours) return;
    relireAcces.enCours = true;
    try { await lireComptes(); if (onglet === 'acces' && !boite.open) { invites(); activite(); } } catch {} finally { relireAcces.enCours = false; }
  };
  addEventListener('focus', relireAcces); document.addEventListener('visibilitychange', relireAcces);
  function pageAcces(corps) {
    if (!comptes.disponible) {
      corps.innerHTML = '<p class="vide">L’authentification n’est pas activée sur cette instance (mode local ouvert). Pour protéger l’arbre par identifiant et mot de passe, lancez le serveur avec <code>GENEALOGIE_AUTH=local</code> (ou configurez Keycloak en option).</p>';
      return;
    }
    if (!$('.invites', corps)) {
      corps.innerHTML = `<div class="invites"></div><div class="deux"><div class="colonne"><div class="inviter"></div></div><div class="colonne"><div class="activite"></div></div></div>`;
    }
    formulaire(); invites(); activite();
  }
  function formulaire() {
    const z = $('.corps.acces .inviter', zone); if (!z) return;
    if (carte) { montrerCarte(z); return; }
    if ($('form', z)) return; // on ne vide pas ce que quelqu'un est en train de taper
    const local = comptes?.mode === 'local';
    z.innerHTML = `<form novalidate autocomplete="off"><h3>Inviter quelqu’un</h3>
      <label>Prénom<input name="prenom" type="text" maxlength="100" autocapitalize="words" required></label>
      <label>Nom<input name="nom" type="text" maxlength="100" autocapitalize="words" required></label>
      <label>Adresse e-mail${local ? ' <small>optionnelle</small>' : ''}<input name="email" type="email" maxlength="254" autocapitalize="off" spellcheck="false"${local ? '' : ' required'}></label>
      <label>Identifiant <small>proposé d’après le nom, modifiable</small><input name="identifiant" type="text" maxlength="60" autocapitalize="off" autocorrect="off" spellcheck="false"></label>
      <div class="erreur" role="alert" hidden></div>
      <button type="submit" class="fort">Créer le compte</button></form>`;
    const f = $('form', z), ch = f.elements; let touche = false;
    f.addEventListener('input', (e) => {
      if (e.target.name === 'identifiant') touche = e.target.value !== '';
      else if (!touche) ch.identifiant.value = proposer(ch.prenom.value, ch.nom.value);
      e.target.removeAttribute('aria-invalid');
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); const boite1 = $('.erreur', f), bouton = $('[type="submit"]', f), v = (k) => ch[k].value.trim();
      const montre = (t, champ, aide = '') => { boite1.hidden = false; boite1.innerHTML = `<p>${html(t)}</p>${aide}`; if (champ) { ch[champ].setAttribute('aria-invalid', 'true'); ch[champ].focus(); } boite1.scrollIntoView({ block: 'nearest' }); };
      boite1.hidden = true;
      for (const [k, t] of [['prenom', 'Il manque le prénom.'], ['nom', 'Il manque le nom.'], ...(local ? [] : [['email', 'Il manque l’adresse e-mail.']])]) if (!v(k)) return montre(t, k);
      if (v('email') && !/^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/.test(v('email'))) return montre('Cette adresse e-mail n’est pas valable.', 'email');
      bouton.disabled = true; bouton.textContent = 'Création…';
      try {
        const r = await api('/api/comptes', { prenom: v('prenom'), nom: v('nom'), email: v('email'), ...(touche && { identifiant: v('identifiant') }) });
        carte = { prenom: r.compte.prenom, identifiant: r.identifiant, passe: r.motDePasse, neuf: true };
        formulaire(); $('.carte-acces h3', z)?.focus(); comptes = await api('/api/comptes').catch(() => comptes); invites(); activite(); // le compte existe : la liste peut attendre
      } catch (err) {
        bouton.disabled = false; bouton.textContent = 'Créer le compte';
        montre(err.message, err.code === 409 ? (/e-mail/.test(err.message) ? 'email' : 'identifiant') : null, err.code === 409 ? aideDoublon() : '');
      }
    });
  }
  const message = () => `Bonjour ${carte.prenom},\n\n${carte.neuf ? 'Voici votre accès à l’arbre de la famille.' : 'Voici un nouveau mot de passe pour l’arbre de la famille.'}\n\nAdresse : ${location.origin}\nIdentifiant : ${carte.identifiant}\nMot de passe provisoire : ${carte.passe}\n\nÀ la première connexion, vous choisirez votre propre mot de passe.\n\nBonne promenade parmi les ancêtres !`;
  function montrerCarte(z) {
    z.innerHTML = `<div class="carte-acces"><h3 tabindex="-1">${carte.neuf ? 'Compte créé' : 'Nouveau mot de passe'}</h3><p>Le site n’envoie aucun e-mail : transmettez ce message vous-même. Le mot de passe ne s’affichera plus ensuite.</p>
      <div class="message">${message().split('\n\n').map((p) => `<p>${html(p).replace(/\n/g, '<br>').replace(html(carte.passe), `<span class="entier">${html(carte.passe)}</span>`)}</p>`).join('')}</div>
      <div class="actes"><button type="button" class="fort" data-copier>Copier le message</button>${navigator.share && matchMedia('(pointer: coarse)').matches ? '<button type="button" class="bouton" data-partager>Partager</button>' : ''}<button type="button" class="bouton" data-fini>Terminé</button></div></div>`;
  }
  async function copier(b) {
    try { await navigator.clipboard.writeText(message()); b.textContent = 'Message copié'; }
    catch { const r = document.createRange(); r.selectNodeContents($('.carte-acces .message', zone)); getSelection().removeAllRanges(); getSelection().addRange(r); b.textContent = 'Texte sélectionné : copiez-le'; }
    setTimeout(() => { if (b.isConnected) b.textContent = 'Copier le message'; }, 2600);
  }
  const deplies = new Set();
  // Tous ceux qui ont le droit de voir le site, et ceux qui sont venus : leur compte, leurs visites, bloqués ou non.
  function gensAcces(venues) {
    const cle = (s) => String(s || '').toLowerCase(), r = new Map(), venus = new Map((venues || []).map((p) => [cle(p.qui), p])), bloques = comptes?.bloques || {};
    for (const c of comptes?.comptes || []) r.set(cle(c.identifiant), { ...c, connu: true });
    for (const p of venues || []) if (!r.has(cle(p.qui))) r.set(cle(p.qui), { identifiant: p.qui, actif: true });
    const moi1 = droits?.utilisateur; if (moi1 && moi1 !== 'local' && !r.has(cle(moi1))) r.set(cle(moi1), { identifiant: moi1, actif: true });
    return [...r].map(([k, c]) => ({ ...c, cle: k, moi: k === cle(moi1), v: venus.get(k), bloque: k in bloques, depuis: bloques[k], nomme: [...new Set([c.prenom, c.nom])].filter(Boolean).join(' ') || c.identifiant }))
      .sort((a, b) => b.moi - a.moi || a.bloque - b.bloque || (b.v ? Date.parse(b.v.derniere) : 0) - (a.v ? Date.parse(a.v.derniere) : 0) || a.nomme.localeCompare(b.nomme, 'fr'));
  }
  const jourCourt = (iso) => (iso ? quandDe(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
  const surPlace = (v) => v && Date.now() - Date.parse(v.derniere) < 3 * 60000; // le navigateur fait signe une fois par minute
  function invites() {
    const z = $('.corps.acces .invites', zone); if (!z) return;
    const l = gensAcces(visites), k = l.filter((c) => c.bloque).length, ouverts = l.length - k;
    const recents = l.filter((c) => c.v?.mois[0]).length, groupes = [['', l.filter((c) => c.v && !c.bloque)], ['Pas encore venus', l.filter((c) => !c.v && !c.bloque)], ['Accès bloqués', l.filter((c) => c.bloque)]];
    z.innerHTML = `<div class="tete-acces"><div><h3>Qui peut voir le site</h3><p>${pluriel(ouverts, 'personne')}${visites ? `, dont ${nombre(recents)} ${recents > 1 ? 'venues' : 'venue'} ces 30 derniers jours` : ''}${k ? `. ${k > 1 ? `${nombre(k)} accès bloqués` : 'Un accès bloqué'}` : ''}</p></div><button type="button" class="bouton" data-inviter>Inviter quelqu’un</button></div>
      <div class="titres-acces" aria-hidden="true"><div><span>Personne</span><span>Dernière visite</span><span>Temps passé</span><span>Visites</span></div><span>Accès</span></div>
      ${groupes.map(([titre1, g]) => (g.length ? `${titre1 ? `<h4>${titre1} <span>${g.length}</span></h4>` : ''}<ul>${g.map(rangAcces).join('')}</ul>` : '')).join('')}
      <p class="note-acces">${comptes.mode === 'local' ? 'Couper l’accès ferme le site tout de suite et se défait à tout moment. Le temps passé est une estimation, du premier au dernier geste de chaque visite.' : `Couper l’accès ferme le site tout de suite, sans toucher au compte Keycloak, et se défait à tout moment. Aucun compte ne peut être supprimé d’ici. Le temps passé est une estimation, du premier au dernier geste de chaque visite.${comptes.entiere ? '' : ' Le site n’a pas pu lire tous les comptes de Keycloak : il peut manquer quelqu’un.'}`}</p>`;
  }
  const initiales = (c) => (c.prenom || c.identifiant || '?')[0].toUpperCase() + (c.nom && c.nom !== c.prenom ? c.nom[0].toUpperCase() : '');
  function quandCourt(iso) { // « Aujourd’hui à 09:26 », « 12 décembre »
    const j = jour(iso); return j === 'Aujourd’hui' || j === 'Hier' ? `${j} à ${heure(iso)}` : quandDe(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(quandDe(iso).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
  }
  function rangAcces(c) {
    const v = c.v, id = html(c.cle), ouvert = deplies.has(c.cle), la = surPlace(v) && !c.bloque, ligne1 = (t, x) => (x ? `<div><dt>${t}</dt><dd>${x}</dd></div>` : '');
    return `<li class="${c.bloque ? 'bloque' : ''}${ouvert ? ' ouvert' : ''}" data-cle="${id}">
      <button type="button" class="rang-acces" data-deplier aria-expanded="${ouvert}"><i aria-hidden="true">${html(initiales(c))}</i>
        <span class="nom"><b>${html(c.nomme)}</b>${c.moi ? '<em>Vous</em>' : ''}${!c.actif && !c.bloque ? '<em>Désactivé dans Keycloak</em>' : ''}<small>${html(c.identifiant)}</small></span>
        ${v ? `<span class="derniere${la ? ' la' : ''}">${la ? 'En ce moment' : quandCourt(v.derniere)}</span><span class="temps1">${maj(dureeDe(v.duree))}</span><span class="fois">${nombre(v.visites)}<span class="mot"> ${v.visites > 1 ? 'visites' : 'visite'}</span></span>` : `<span class="derniere jamais">${visites ? 'Aucune visite' : 'Inconnue'}</span>`}</button>
      ${c.moi ? '<span class="toujours">Toujours ouvert</span>' : `<button type="button" class="bascule" role="switch" aria-checked="${!c.bloque}" aria-label="Accès de ${html(c.nomme)}" title="${c.bloque ? 'Rouvrir l’accès' : 'Bloquer l’accès'}" data-geste="${c.bloque ? 'debloquer' : 'bloquer'}"></button>`}
      ${ouvert ? `<div class="details"><dl>${c.bloque && c.depuis ? ligne1('Bloqué', moment(c.depuis)) : ''}${v ? `${ligne1('Dernière visite', maj(moment(v.derniere)))}${ligne1('Appareils', html(v.appareils.join(', puis ')))}${ligne1('Ces 30 derniers jours', v.mois[0] ? `${pluriel(v.mois[0], 'visite')}, ${dureeDe(v.mois[1])}` : 'aucune visite')}${ligne1('En moyenne', `${dureeDe(v.duree / v.visites)} par visite`)}${ligne1('Pages ouvertes', nombre(v.vues))}${ligne1('Première visite', `le ${jourCourt(v.premiere)}`)}` : ''}${ligne1('Adresse e-mail', html(c.email))}${ligne1('Compte créé', c.cree ? `le ${jourCourt(c.cree)}` : '')}</dl>
        <div class="actes">${v ? `<button type="button" data-ses-visites>Voir ${c.moi ? 'vos' : 'ses'} visites</button>` : ''}${c.gere ? '<button type="button" data-geste="mot-de-passe">Nouveau mot de passe</button>' : ''}</div>${c.gere || c.moi || !c.connu ? '' : '<p class="doux">C’est un compte de la maison : son mot de passe se change dans Keycloak.</p>'}</div>` : ''}</li>`;
  }
  const FAITS = { creer: 'a créé le compte', 'mot-de-passe': 'a donné un nouveau mot de passe à', bloquer: 'a bloqué', debloquer: 'a débloqué', suspendre: 'a suspendu', reprendre: 'a repris', retirer: 'a retiré' };
  function activite() {
    const z = $('.corps.acces .activite', zone); if (!z) return;
    const l = comptes.actions || [];
    z.innerHTML = l.length ? `<h3>Activité</h3><ul>${l.slice(0, ouvertes.has('activite') ? 200 : 8).map((a) => `<li><time>${maj(moment(a.quand))}</time><span>${a.qui === droits.utilisateur ? 'Vous avez' : `${html(a.qui)} a`} ${(FAITS[a.action] || html(a.action)).replace(/^a /, '')} <b>${html(a.identifiant || '')}</b></span></li>`).join('')}</ul>${l.length > 8 && !ouvertes.has('activite') ? '<button type="button" class="suite" data-activite>Tout voir</button>' : ''}` : '';
  }
  async function agirSur(cle, geste) {
    const c = gensAcces(visites).find((x) => x.cle === cle); if (!c) return;
    const nom = c.nomme;
    if (geste === 'bloquer' && !await demander({ titre: `Couper l’accès de ${nom} ?`, corps: '<p>Le site lui est fermé tout de suite, y compris au milieu d’une visite. Le compte reste en place, et vous pourrez rouvrir l’accès quand vous voudrez.</p>', oui: 'Couper l’accès' })) return;
    if (geste === 'mot-de-passe' && !await demander({ titre: `Nouveau mot de passe pour ${nom} ?`, corps: '<p>L’ancien ne marchera plus. Vous recevrez un message à lui transmettre.</p>', oui: 'Créer le mot de passe' })) return;
    zone.classList.add('occupe');
    try {
      if (geste === 'mot-de-passe') {
        const r = await api(`/api/comptes/${encodeURIComponent(c.id)}/mot-de-passe`, {});
        carte = { prenom: c.prenom || c.identifiant, identifiant: r.identifiant, passe: r.motDePasse, neuf: false }; formulaire(); versFormulaire('.carte-acces h3');
      } else {
        await api('/api/acces', { identifiant: c.identifiant, bloque: geste === 'bloquer' });
        dire(geste === 'bloquer' ? `Le site est fermé à ${nom}.` : `${nom} peut de nouveau voir le site.`);
      }
      comptes = await api('/api/comptes').catch(() => comptes); invites(); activite();
      if (geste !== 'mot-de-passe') $(`.invites li[data-cle="${CSS.escape(cle)}"] .bascule`, zone)?.focus({ preventScroll: true });
    } catch (e) { dire(e.message, null, true); }
    finally { zone.classList.remove('occupe'); }
  }
  function versFormulaire(quoi) {
    const z = $('.corps.acces .inviter', zone); if (!z) return;
    z.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); $(quoi, z)?.focus({ preventScroll: true });
  }

  /* ---------- La vue d'ensemble et les visites (fichiers à part) ---------- */

  async function changements() { // les derniers, sans filtre
    if (H.total == null || H.filtre.cible || H.filtre.qui) { H.vider({ cible: '', qui: '' }); await H.plus(); } else await H.relire();
  }
  function derniers(z) {
    const l = H.entrees.slice(0, 5);
    z.innerHTML = l.length ? `<ul class="bref">${l.map((e) => `<li class="${e.annulee ? 'annulee' : ''}" data-n="${e.n}"><p class="doux">${maj(moment(e.quand))}, ${html(auteur(e))}${e.annulee ? ' · annulé' : ''}</p><p class="titre">${html(titre(e))}</p>${boutonDe(e)}</li>`).join('')}</ul>` : '<p class="vide">Aucun changement pour l’instant.</p>';
  }
  const nomCompte = (q, nom) => {
    if (q === droits?.utilisateur) return 'Vous';
    const c = comptes?.comptes?.find((x) => x.identifiant?.toLowerCase() === String(q).toLowerCase());
    return (c && [c.prenom, c.nom].filter(Boolean).join(' ')) || nom || q;
  };
  const outils = { api, rate, gensAcces, moment, jour, heure, nomCompte, lireComptes, comptes: () => comptes, lectureSeule: () => lectureSeule(), modifiable: () => Boolean(droits?.modifiable), perime: () => perime, changements, derniers, blocs: (dans) => BLOCS_ADMIN.filter((b) => !b.onglet).forEach((b) => poserBloc(dans, b)) };
  Object.assign(outils, { phrase, valeur, element, neufs, apprendre, compter, dire, demander, champ: (k) => CHAMPS[k] || k, liste: listeEntrees, ecrit: () => { perime = true; H.vider(H.filtre); T.vider(); apercus.clear(); } });
  const venues = vueVisites(outils), ensemble = vueEnsemble(outils), valider = vueValider(outils), donneesVue = vueDonnees(outils);

  /* ---------- Les gestes de la page ---------- */

  let frappe = 0;
  zone.addEventListener('input', (e) => {
    if (e.target.id === 'admin-q') { clearTimeout(frappe); frappe = setTimeout(async () => { cible = e.target.value.trim(); voulu = 40; fiche = false; $('.cible', zone).hidden = true; ecrire(); H.vider({ cible, qui: qui_ }); try { await H.plus(); liste(); } catch (err) { dire(err.message, null, true); } }, 250); }
  });
  zone.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.choix) { const n = +t.dataset.choix; if (t.checked) choisis.add(n); else choisis.delete(n); t.closest('.entree').classList.toggle('choisie', t.checked); selection(); }
    else if (t.id === 'admin-genre') { genre = t.value; voulu = 40; liste(); }
    else if (t.id === 'admin-quels') { quels = t.value; voulu = 40; liste(); }
    else if (t.id === 'admin-qui') { qui_ = t.value; voulu = 40; H.vider({ cible, qui: qui_ }); try { await H.plus(); liste(); } catch (err) { dire(err.message, null, true); } }
  });
  zone.addEventListener('click', (e) => {
    const a = e.target.closest('a[data-p]');
    if (a && !perime && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.button && P.has(a.dataset.p)) { e.preventDefault(); choisir(a.dataset.p); return; }
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.onglet) { instant = null; aller(x.onglet); }
    else if (x.aller) { aller(x.aller, ''); $(`[data-onglet="${x.aller}"]`, zone)?.focus({ preventScroll: true }); }
    else if ('toutVoir' in x) { aller('historique', ''); }
    else if (x.annuler) annuler([+x.annuler], undefined, ...({ retour: ['Le retour est annulé.', 'Revenir à nouveau'], redit: ['C’est annulé à nouveau.', 'Rétablir'], annulation: ['C’est rétabli.', 'Annuler à nouveau'] }[x.sorte] || []));
    else if (x.retablir) retablir(+x.retablir);
    else if ('aucun' in x) { choisis.clear(); liste(); }
    else if ('annulerChoix' in x) annuler([...choisis]);
    else if (x.tous) { ouvertes.add(+x.tous); liste(); }
    else if (x.moins) { ouvertes.delete(+x.moins); liste(); }
    else if (x.repli) { if (!replis.delete(x.repli)) replis.add(x.repli); liste(); }
    else if (x.instant) choisirInstant(+x.instant);
    else if (x.revenir) revenir(+x.revenir);
    else if ('reessayer' in x) peindre();
    else if ('copier' in x) copier(b);
    else if ('partager' in x) navigator.share({ text: message() }).catch(() => {});
    else if ('fini' in x) { carte = null; const z = $('.inviter', zone); z.innerHTML = ''; formulaire(); $('input', z).focus(); }
    else if ('deplier' in x) { const cle = b.closest('li').dataset.cle; if (!deplies.delete(cle)) deplies.add(cle); invites(); $(`.invites li[data-cle="${CSS.escape(cle)}"] .rang-acces`, zone)?.focus({ preventScroll: true }); }
    else if ('inviter' in x) versFormulaire('input, h3');
    else if ('sesVisites' in x) { const g = gensAcces(visites).find((c) => c.cle === b.closest('li').dataset.cle); venues.deQui(g.v.qui); aller('visites', ''); }
    else if (x.geste) agirSur(b.closest('li').dataset.cle, x.geste);
    else if ('activite' in x) { ouvertes.add('activite'); activite(); }
  });
  zone.addEventListener('keydown', (e) => { // la ligne du temps se parcourt aux flèches
    const r = e.target.closest('[data-instant]'); if (!r || !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault(); const tous = $$('[data-instant]', zone), i = tous.indexOf(r);
    const j = e.key === 'Home' ? 0 : e.key === 'End' ? tous.length - 1 : Math.max(0, Math.min(tous.length - 1, i + (e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 1)));
    choisirInstant(+tous[j].dataset.instant); tous[j].focus();
  });

  // Après une écriture, l'arbre en mémoire est ancien : en quittant la page, on le recharge à la nouvelle adresse.
  new MutationObserver(() => {
    if (!zone.hidden) { fermerVolets(); if (typeof fermerPanneau === 'function') fermerPanneau(); return; } // rien ne reste posé par-dessus la page
    entree.removeAttribute('aria-current'); taire(); if (boite.open) boite.close(); if (perime) location.reload();
  }).observe(zone, { attributes: true, attributeFilter: ['hidden'] });

  /* ---------- L'aperçu d'un état passé ---------- */

  if (APERCU != null) {
    const barre = document.createElement('div'); barre.id = 'apercu-barre'; barre.setAttribute('role', 'status');
    barre.innerHTML = `<p><b>Aperçu, en lecture seule</b> <span>L’arbre tel qu’il était${APERCU ? '' : ' avant tout changement'}</span></p><a href="/admin/temps?moment=${APERCU}">Revenir à l’historique</a>`;
    $('header').after(barre); document.body.classList.add('en-apercu');
    const sortir = () => location.replace(location.pathname);
    moi().then(async (d) => {
      if (!d.admin) return sortir(); if (!APERCU) return;
      const e = await entreeN(APERCU); if (e?.n !== APERCU) return sortir();
      $('span', barre).textContent = `L’arbre tel qu’il était ${moment(e.quand)}`;
    }).catch(() => {});
    // les volets se placent sous l'en-tête et sa barre
    const caler = () => document.documentElement.style.setProperty('--tete', `${$('header').offsetHeight + barre.offsetHeight}px`);
    new ResizeObserver(caler).observe(barre); addEventListener('resize', caler);
  }

  return { montrerAdmin, adresseAdmin };
})();
