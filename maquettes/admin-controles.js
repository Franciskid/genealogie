// L'état des données : ce qui manque, et ce qui ne peut presque sûrement pas être. Sur la famille telle que
// le serveur la donne (famille.json), sans la page : vérifié par verifier-admin.mjs.

// Les années entre lesquelles une date se trouve sûrement, [au plus tôt, au plus tard] ; rien si l'on ne sait pas.
function bornesDate(brut) {
  const d = analyserDate(brut), ans = String(brut || '').match(/\d{3,4}/g)?.map(Number);
  if (d.precision === 'jour') { const x = d.an + (d.mois - 1) / 12 + (d.jour - 1) / 372; return [x, x]; }
  if (d.precision === 'mois') { const x = d.an + (d.mois - 1) / 12; return [x, x + 1 / 12]; }
  if (d.precision === 'an') return [d.an, d.an + 0.999];
  if (d.precision === 'approx') return [d.an - 5, d.an + 5.999];
  if (d.precision === 'dispute' || d.precision === 'plage') return [Math.min(...ans.slice(0, 2)), Math.max(...ans.slice(0, 2)) + 0.999];
  if (d.precision === 'borne') { const [a, m, j] = String(brut).match(/\d+/g).map(Number), x = a + (m ? (m - 1) / 12 : 0) + (j ? (j - 1) / 372 : 0); return /^av/i.test(String(brut).trim()) ? [-Infinity, x] : [x, Infinity]; }
  return null;
}

// Rend les identifiants de ceux à qui il manque quelque chose, et les erreurs avec leur raison : { id, motifs: [{ quoi, avec }] }.
// On n'accuse que ce qui reste faux quelles que soient les vraies dates à l'intérieur de leurs bornes.
function controlerDonnees(brut, annee = new Date().getFullYear()) {
  const documentees = new Set((brut?.documents || []).flatMap((d) => d.references));
  const gens = new Map((brut?.personnes || []).map((p) => [p.id, p])), sansDate = [], sansLieu = [], sansSource = [], erreurs = new Map(), nes = new Map(), morts = new Map();
  const accuser = (id, quoi, avec = null) => { if (!erreurs.has(id)) erreurs.set(id, []); const l = erreurs.get(id); if (!l.some((m) => m.quoi === quoi && m.avec === avec)) l.push({ quoi, avec }); };
  for (const p of gens.values()) {
    const n = p.naissance || {}, m = p.deces || {};
    if (!n.date && !m.date) sansDate.push(p.id);
    if (!n.lieu && !m.lieu && !(p.adresses || []).some((a) => a.lieu || a.adresse)) sansLieu.push(p.id);
    if (!p.sources?.length && !documentees.has(p.id)) sansSource.push(p.id);
    const ne = n.date ? bornesDate(n.date) : null, mort = m.date ? bornesDate(m.date) : null;
    if (ne) nes.set(p.id, ne); if (mort) morts.set(p.id, mort);
    if (ne && mort && mort[1] < ne[0]) accuser(p.id, 'Décès avant la naissance');
    if (ne && (mort ? mort[0] - ne[1] > 110 : p.vivant === true && annee - ne[1] > 110)) accuser(p.id, 'Plus de 110 ans');
  }
  for (const u of brut?.unions || []) {
    const mariage = u.date ? bornesDate(u.date) : null;
    for (const x of [u.pere, u.mere]) if (mariage && nes.has(x) && mariage[1] - nes.get(x)[0] < 12) accuser(x, 'Mariage avant ses 12 ans');
    for (const e of u.enfants || []) {
      const ne = nes.get(e); if (!ne || !gens.has(e)) continue;
      for (const [x, lien] of [[u.pere, 'son père'], [u.mere, 'sa mère']]) if (nes.has(x) && ne[1] - nes.get(x)[0] < 12) accuser(e, `Naissance avant les 12 ans de ${lien}`, x);
      if (nes.has(u.mere) && ne[0] - nes.get(u.mere)[1] > 55) accuser(e, 'Naissance après les 55 ans de sa mère', u.mere);
      if (morts.has(u.pere) && ne[0] - morts.get(u.pere)[1] > 1) accuser(e, 'Naissance plus d’un an après la mort de son père', u.pere);
    }
  }
  return { personnes: gens.size, familles: (brut?.unions || []).length, sansDate, sansLieu, sansSource, erreurs: [...erreurs].map(([id, motifs]) => ({ id, motifs })) };
}
