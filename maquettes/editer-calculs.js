// Les calculs de la modification, sans rien d'affiché : lire une date tapée, repérer un doublon, appliquer chez soi un changement déjà accepté.
// Testés par maquettes/verifier-edition.mjs.

const sansAccents = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
const MOIS_SANS = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'];
const deux = (n) => String(n).padStart(2, '0');
const moisDe = (mot) => { if (/^\d+$/.test(mot)) return +mot <= 12 ? +mot : 0; const m = mot.replace(/\.$/, ''); return m.length < 3 ? 0 : MOIS_SANS.findIndex((x) => x.startsWith(m)) + 1; };

// Une date précise (« 12/03/1887 », « 1er mai 1887 », « mars 1887 », « 1887 », « 1887-03-12 ») au format des données, ou null.
function dateExacte(s) {
  let a, m, j, t;
  if ((t = s.match(/^(\d{3,4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/))) [, a, m, j] = t;
  else if ((t = s.match(/^(\d{1,2})(?:er)?[\s/.-]+(\d{1,2}|[a-z]+\.?)[\s/.-]+(\d{3,4})$/))) [, j, m, a] = t;
  else if ((t = s.match(/^(\d{1,2}|[a-z]+\.?)[\s/.-]+(\d{3,4})$/))) [, m, a] = t;
  else return null;
  a = +a; if (!a) return null;
  if (m === undefined) return String(a);
  m = moisDe(String(m)); if (!m) return null;
  if (j === undefined) return `${a}-${deux(m)}`;
  j = +j; if (!j || j > new Date(Date.UTC(2000 + (a % 400), m, 0)).getUTCDate()) return null;
  return `${a}-${deux(m)}-${deux(j)}`;
}
const anDeDate = (s) => +String(s).match(/\d{3,4}/)?.[0] || null;

// Ce qu'on tape -> { valeur } au format des données (null : vide), ou { erreur } si on n'a pas compris.
function lireDate(saisie, maintenant = new Date()) {
  const s = sansAccents(saisie).toLowerCase().replace(/\s+/g, ' ').trim().replace(/^(le|en) /, '');
  if (!s) return { valeur: null };
  const incompris = { erreur: 'Date non comprise. Par exemple : 12 mars 1887, 12/03/1887, mars 1887, vers 1650, avant 1700, entre 1700 et 1710.' };
  const aujourdhui = `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
  const passee = (d) => d && !(anDeDate(d) > maintenant.getFullYear() || (d.length > 4 && d > aujourdhui.slice(0, d.length)));
  const rendre = (valeur, ...dates) => (dates.every(Boolean) ? (dates.every(passee) ? { valeur } : { erreur: 'Cette date est dans le futur.' }) : incompris);
  let t;
  if ((t = s.match(/^(?:vers|v\.?|env\.?|environ|ca\.?|circa|~) ?(.+)$/))) { const d = dateExacte(t[1]), a = d && anDeDate(d); return rendre(`vers ${a}`, d); }
  if ((t = s.match(/^(avant|av\.?|apres|ap\.?) (.+)$/))) { const d = dateExacte(t[2]); return rendre(`${t[1].startsWith('av') ? 'avant' : 'après'} ${d}`, d); }
  if ((t = s.match(/^entre (.+) et (.+)$/)) || (t = s.match(/^(\d{3,4}) ?(?:-|–|a) ?(\d{3,4})$/))) {
    const [a, b] = [t[1], t[2]].map((x) => dateExacte(x) && anDeDate(x));
    return a > b ? { erreur: 'La première année doit précéder la seconde.' } : rendre(`entre ${a} et ${b}`, a && String(a), b && String(b));
  }
  if ((t = s.match(/^(\d{3,4}) ?(?:ou|\/) ?(\d{3,4})$/))) return rendre(`${t[1]} ou ${t[2]}`, t[1], t[2]);
  const d = dateExacte(s); return rendre(d, d);
}

/* ---------- Doublons ---------- */

const clef = (s) => sansAccents(s).toLowerCase().replace(/['’-]/g, ' ').replace(/\s+/g, ' ').trim();
const clefNom = (s) => clef(s).replace(/^(de la |de |du |des |d )/, '');
function presque(a, b) { // une seule faute de frappe
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 4) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
}
// Ceux qui pourraient être la même personne : même nom, prénom voisin, naissances proches quand on les connaît.
function doublons(P, { prenom, nom, annee }, max = 3) {
  const n = clefNom(nom), pre = clef(prenom).split(' ')[0]; if (n.length < 2 || pre.length < 2) return [];
  const r = [];
  for (const p of P.values()) {
    if (clefNom(p.nom) !== n) continue;
    const q = clef(p.prenom).split(' ')[0], tous = clef(p.prenoms).split(' ');
    const proche = q === pre || (pre.length > 2 && q.startsWith(pre)) || presque(q, pre) || tous.includes(pre);
    if (!proche || (annee && p.ne != null && Math.abs(p.ne - annee) > 3)) continue;
    r.push({ p, note: (q === pre ? 0 : 2) + (annee && p.ne != null ? Math.abs(p.ne - annee) / 4 : 1) });
  }
  return r.sort((a, b) => a.note - b.note).slice(0, max).map((x) => x.p.id);
}

/* ---------- Appliquer chez soi ---------- */

// Le serveur a accepté ces gestes : la copie de famille.json qu'on tient les reçoit à l'identique (voir modifs.py), sans rien retélécharger.
const propre = (v) => (typeof v === 'string' ? v.replace(/\r\n?/g, '\n').normalize('NFC').trim() || null : Array.isArray(v) ? v.map(propre) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, propre(x)])) : v);
function rejouerLocalement(brut, gestes, ids = {}) {
  const R = (v) => ids[v] ?? v, pers = new Map(brut.personnes.map((p) => [p.id, p])), unions = new Map(brut.unions.map((u) => [u.id, u])), touchees = new Set();
  const defaire = (id) => { brut.unions = brut.unions.filter((u) => u.id !== id); unions.delete(id); };
  for (const g of gestes) {
    const id = R(g.id);
    if (g.g === 'personne') {
      let p = pers.get(id);
      if (!p) { p = { id, prenom: null, prenoms: null, nom: null, sexe: null, naissance: { date: null, lieu: null }, deces: { date: null, lieu: null }, metier: null, vivant: null, confiance: 'probable', sources: [], notes: null }; brut.personnes.push(p); pers.set(id, p); }
      for (const [champ, x] of Object.entries(g.champs)) {
        const v = propre(x), [a, b] = champ.split('.');
        if (b) p[a] = { date: null, lieu: null, ...p[a], [b]: v };
        else if (['surnom', 'biographie', 'adresses'].includes(a) && (v == null || v.length === 0)) delete p[a];
        else p[a] = v;
      }
    } else if (g.g === 'union') {
      let u = unions.get(id);
      if (!u) { u = { id, pere: null, mere: null, date: null, lieu: null, enfants: [], confiance: 'probable', sources: [] }; brut.unions.push(u); unions.set(id, u); }
      for (const [champ, x] of Object.entries(g.champs || {})) {
        const v = champ === 'pere' || champ === 'mere' ? (x ? R(x) : null) : propre(x);
        if ((champ === 'notes' || champ === 'divorce') && v == null) delete u[champ]; else u[champ] = v;
      }
    } else if (g.g === 'enfant') {
      const u = unions.get(R(g.union)); if (!u) continue;
      if (g.present) { if (!u.enfants.includes(id)) u.enfants = [...u.enfants, id]; } else { u.enfants = u.enfants.filter((e) => e !== id); touchees.add(u.id); }
    } else if (g.g === 'ordre') {
      const u = unions.get(R(g.union)); if (!u) continue;
      const voulu = g.enfants.map(R).filter((e) => u.enfants.includes(e)); u.enfants = [...voulu, ...u.enfants.filter((e) => !voulu.includes(e))];
    } else if (g.g === 'retirer' && g.type === 'union') defaire(id);
    else if (g.g === 'retirer' && g.type === 'personne') {
      for (const u of brut.unions) {
        if (u.pere === id) { u.pere = null; touchees.add(u.id); }
        if (u.mere === id) { u.mere = null; touchees.add(u.id); }
        if (u.enfants.includes(id)) { u.enfants = u.enfants.filter((e) => e !== id); touchees.add(u.id); }
      }
      brut.personnes = brut.personnes.filter((p) => p.id !== id); pers.delete(id); if (brut.photos) delete brut.photos[id];
    } else if (g.g === 'renommer') { const vers = propre(g.vers); for (const p of brut.personnes) if (p.nom === g.de) p.nom = vers; }
  }
  for (const id of touchees) { const u = unions.get(id); if (u && !!u.pere + !!u.mere + u.enfants.length < 2) defaire(id); }
  return brut;
}
// Les liens changent-ils ? Sinon l'arbre garde sa disposition.
const changeLesLiens = (gestes) => gestes.some((g) => (g.neuf && (g.g === 'personne' || g.g === 'union')) || g.g === 'enfant' || g.g === 'ordre' || (g.g === 'retirer' && g.type !== 'recit') || (g.g === 'union' && ('pere' in (g.champs || {}) || 'mere' in (g.champs || {}))));
