// Les anniversaires de la famille : « Aujourd’hui dans la famille » dans la colonne, le calendrier par mois, et la copie
// .ics à ajouter à son calendrier. Rien n'est envoyé nulle part : le fichier est fabriqué dans le navigateur.

const Anniversaires = (() => {
  /* ---------- Les dates ---------- */

  const GREGORIEN = '1582-12-20'; // avant, le jour écrit n'est pas celui de notre calendrier : on ne le fête pas
  const AGE_MAX = 120;
  // Seul un jour connu exactement compte ; une date approchée ou partielle ne donne pas d'anniversaire.
  const jourExact = (info) => (info?.precision === 'jour' && !info.approx && info.brut >= GREGORIEN && info.mois >= 1 && info.mois <= 12 && info.jour >= 1 && info.jour <= new Date(Date.UTC(2000, info.mois, 0)).getUTCDate() ? { an: info.an, m: info.mois, j: info.jour } : null);
  const bissextile = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
  const tombe = (e, an) => (e.m === 2 && e.j === 29 && !bissextile(an) ? { an, m: 2, j: 28 } : { an, m: e.m, j: e.j }); // un 29 février se fête le 28 les autres années
  const numero = (d) => Date.UTC(d.an, d.m - 1, d.j) / 864e5;
  const aujourdhui = (d = new Date()) => ({ an: d.getFullYear(), m: d.getMonth() + 1, j: d.getDate() });
  // La prochaine fois, à partir d'un jour : dans combien de jours, et combien d'années cela fera.
  function prochaine(e, depuis) {
    let d = tombe(e, depuis.an); if (numero(d) < numero(depuis)) d = tombe(e, depuis.an + 1);
    return { dans: numero(d) - numero(depuis), ans: d.an - e.an, an: d.an };
  }

  const mort = (p) => Boolean(p.decede || p.vivant === false || p.mortInfo?.brut);
  // « vivant » : quelqu'un qu'on sait en vie, et qu'on peut fêter. Dans le doute, on n'annonce ni fête ni naissance récente.
  function evenements(P, F, depuis) {
    const r = [], ancien = (an) => depuis.an - an > AGE_MAX, enVie = (p) => p && p.vivant === true && !mort(p);
    for (const p of P.values()) {
      const n = jourExact(p.neInfo), d = jourExact(p.mortInfo);
      if (n && n.an <= depuis.an) {
        if (enVie(p)) { if (!ancien(n.an)) r.push({ ...n, sorte: 'naissance', ids: [p.id], vivant: true }); }
        else if (mort(p) || ancien(n.an)) r.push({ ...n, sorte: 'naissance', ids: [p.id], vivant: false });
      }
      if (d && d.an <= depuis.an) r.push({ ...d, sorte: 'deces', ids: [p.id], vivant: false });
    }
    for (const u of F) {
      const m = jourExact(u.dateInfo); if (!m || m.an > depuis.an) continue;
      const ids = [u.pere, u.mere].filter((x) => x && P.has(x)), gens = ids.map((x) => P.get(x)); if (!ids.length) continue;
      const vivant = gens.length === 2 && gens.every(enVie) && !u.divorce;
      if (vivant ? !ancien(m.an) : gens.some(mort) || depuis.an - m.an > 100) r.push({ ...m, sorte: 'mariage', ids, vivant });
    }
    return r;
  }

  /* ---------- Le fichier .ics ---------- */

  const echapper = (t) => String(t).replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/;/g, '\;').replace(/,/g, '\\,');
  const octets = (c) => (c < '\u0080' ? 1 : c < '\u0800' ? 2 : c.length > 1 ? 4 : 3);
  function plier(ligne) { // 75 octets au plus, sans couper une lettre ; la suite commence par une espace
    let r = '', n = 0; for (const c of ligne) { const t = octets(c); if (n + t > 75) { r += '\r\n '; n = 1; } r += c; n += t; }
    return r;
  }
  const chiffres = (d) => `${String(d.an).padStart(4, '0')}${String(d.m).padStart(2, '0')}${String(d.j).padStart(2, '0')}`;
  const lendemain = (d) => { const x = new Date((numero(d) + 1) * 864e5); return { an: x.getUTCFullYear(), m: x.getUTCMonth() + 1, j: x.getUTCDate() }; };
  // Toujours le même pour le même événement : ajouter à nouveau le fichier met à jour au lieu de doubler.
  const uid = (e) => `${e.sorte}-${[...e.ids].sort().join('-')}${e.sorte === 'mariage' ? `-${chiffres(e)}` : ''}@genealogie`;
  function titre(e, nom) {
    const qui = e.ids.map(nom).join(' et '), d = de(qui);
    if (e.vivant) return `${e.sorte === 'mariage' ? 'Anniversaire de mariage' : 'Anniversaire'} ${d} (${e.an})`;
    return `${{ naissance: 'Naissance', mariage: 'Mariage', deces: 'Mort' }[e.sorte]} ${d} (${e.an})`;
  }
  // Un événement d'une journée qui revient chaque année. Un 29 février revient le dernier jour de février.
  function ics(liste, { nom, maintenant = new Date() }) {
    const an = maintenant.getFullYear(), sceau = maintenant.toISOString().replace(/[-:]|\.\d+/g, '');
    const l = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Genealogie//Anniversaires//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Famille'];
    for (const e of liste) {
      const d = tombe(e, an);
      l.push('BEGIN:VEVENT', `UID:${echapper(uid(e))}`, `DTSTAMP:${sceau}`, `DTSTART;VALUE=DATE:${chiffres(d)}`, `DTEND;VALUE=DATE:${chiffres(lendemain(d))}`,
        `RRULE:FREQ=YEARLY${e.m === 2 && e.j === 29 ? ';BYMONTH=2;BYMONTHDAY=-1' : ''}`, `SUMMARY:${echapper(titre(e, nom))}`, 'TRANSP:TRANSPARENT', 'END:VEVENT');
    }
    l.push('END:VCALENDAR');
    return `${l.map(plier).join('\r\n')}\r\n`;
  }

  /* ---------- Qui l'on montre ---------- */

  const GROUPES = [['vivants', 'Famille vivante'], ['proches', 'Proches'], ['directs', 'Ancêtres directs'], ['personnalites', 'Personnalités'], ['tous', 'Tout le monde']];
  const SORTES = [['naissance', 'Naissances'], ['mariage', 'Mariages'], ['deces', 'Décès']];
  function prochesDe(moi) { // jusqu'au 4e degré (cousins germains), avec leurs conjoints, et la famille proche du conjoint
    const s = new Set(); const descendre = (x, n) => { s.add(x); if (n) for (const e of enfantsDe(x)) descendre(e, n - 1); };
    for (const [x, haut] of ancetres(moi)) if (haut <= 3) descendre(x, 4 - haut);
    const conjoints = (x) => P.get(x).unions.map((u) => (u.pere === x ? u.mere : u.pere)).filter(Boolean);
    for (const c of conjoints(moi)) for (const q of P.get(c).parents) { s.add(q); for (const f of enfantsDe(q)) s.add(f); }
    for (const x of [...s]) for (const c of conjoints(x)) s.add(c);
    return s;
  }
  let garde = {};
  function ensemble(groupe, moi) {
    if (garde.P !== P || garde.moi !== moi) garde = { P, moi };
    if (garde[groupe]) return garde[groupe];
    return (garde[groupe] = !moi && groupe !== 'personnalites' && groupe !== 'tous' && groupe !== 'vivants' ? new Set() : groupe === 'proches' ? prochesDe(moi) : groupe === 'directs' ? ancetres(moi) : groupe === 'vivants' ? (moi ? entourage(moi) : P) : groupe === 'personnalites' ? VIP : P);
  }
  let liste = { P: null };
  function tous() {
    const d = aujourdhui(), jour = chiffres(d); const v = chargerFamille.version; if (liste.P !== P || liste.jour !== jour || liste.v !== v) liste = { P, jour, v, depuis: d, l: evenements(P, F, d) };
    return liste;
  }
  // Ceux d'un groupe, moins les personnes que les filtres de l'application masquent.
  function choisis(groupe, sortes, moi) {
    const s = ensemble(groupe, moi);
    return tous().l.filter((e) => sortes.has(e.sorte) && (groupe !== 'vivants' || e.vivant) && e.ids.some((x) => s.has(x)) && !e.ids.every(masque));
  }

  /* ---------- Les mots ---------- */

  const personne = (id) => `<b>${html(nomComplet(id))}</b>`, noms = (e) => e.ids.map(personne).join(' et ');
  const dAns = (n) => `${nombre(n)} an${n > 1 ? 's' : ''}`;
  const quandDans = (n) => (n === 1 ? 'Demain' : `Dans ${n} jours`);
  // Une ligne de la colonne : « Lucie a 34 ans aujourd’hui », « Il y a 212 ans naissait … ».
  function phrase(e, x) {
    const couple = e.ids.length > 1;
    if (e.vivant && e.sorte === 'naissance') return x.dans ? `${quandDans(x.dans)}, ${noms(e)} aura ${dAns(x.ans)}` : x.ans ? `${noms(e)} a ${dAns(x.ans)} aujourd’hui` : `${noms(e)} naît aujourd’hui`;
    if (e.vivant) return x.dans ? `${quandDans(x.dans)}, ${noms(e)} : ${dAns(x.ans)} de mariage` : `${noms(e)} : ${x.ans ? `${dAns(x.ans)} de mariage` : 'mariage'} aujourd’hui`;
    const verbe = { naissance: 'naissait', mariage: couple ? 'se mariaient' : 'se mariait', deces: 'mourait' }[e.sorte];
    if (x.dans) return `${quandDans(x.dans)}, il y aura ${dAns(x.ans)} que ${verbe} ${noms(e)}`;
    return x.ans ? `Il y a ${dAns(x.ans)} ${verbe} ${noms(e)}` : `Aujourd’hui ${verbe} ${noms(e)}`;
  }
  function lienDe(e) {
    if (!etat.moi) return ''; // depuis personne : les noms seuls
    const id = e.ids.find((x) => ensemble('directs', etat.moi).has(x)) || e.ids[0]; if (id === etat.moi) return dit('C’est vous', html(prenomDe(id)));
    const l = lien(etat.moi, id); return l ? html(maj(relation(l))) : '';
  }

  /* ---------- Dans la colonne ---------- */

  const LIGNES = 4, TOUTES = new Set(SORTES.map(([k]) => k));
  // Aujourd'hui : les vivants d'abord, puis les ancêtres. Rien aujourd'hui : les deux prochaines dates.
  function duJour() {
    const depuis = tous().depuis, voulus = [...new Set([...choisis('vivants', TOUTES, etat.moi), ...choisis('directs', TOUTES, etat.moi)])].map((e) => [e, prochaine(e, depuis)]);
    const ordre = ([a, x], [b, y]) => x.dans - y.dans || b.vivant - a.vivant || (a.sorte === 'naissance' ? 0 : a.sorte === 'mariage' ? 1 : 2) - (b.sorte === 'naissance' ? 0 : b.sorte === 'mariage' ? 1 : 2) || x.ans - y.ans;
    voulus.sort(ordre); const jour = voulus.filter(([, x]) => !x.dans);
    return { aujourdhui: jour.length > 0, total: jour.length, lignes: jour.length ? jour.slice(0, LIGNES) : voulus.slice(0, 2) };
  }
  function bloc() {
    if (etat.vue !== 'arbre' || !tous().l.length) return '';
    const { aujourdhui: oui, total, lignes } = duJour();
    return `<section class="jourdhui" aria-labelledby="jourdhui-titre"><h3 id="jourdhui-titre">${oui ? 'Aujourd’hui dans la famille' : 'Bientôt dans la famille'}</h3>
      ${lignes.length ? `<ul>${lignes.map(([e, x]) => `<li><button type="button" data-id="${html(e.ids[0])}"><span>${phrase(e, x)}</span>${etat.moi ? `<small>${lienDe(e)}</small>` : ''}</button></li>`).join('')}</ul>` : '<p class="note">Aucune date exacte connue pour les jours à venir.</p>'}
      <button type="button" class="cestmoi" data-calendrier>${total > LIGNES ? `Tout le calendrier, et ${total - LIGNES} de plus aujourd’hui` : 'Tout le calendrier'}</button></section>`;
  }

  /* ---------- Le calendrier ---------- */

  const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
  let boite = null, vue = { mois: 0, groupe: 'vivants', sortes: new Set(['naissance', 'mariage']) }, tranche = 0;
  function ouvrir() {
    if (!boite) { boite = document.createElement('dialog'); boite.id = 'calendrier'; boite.setAttribute('aria-labelledby', 'calendrier-titre'); document.body.append(boite); boite.addEventListener('click', toucher); }
    vue.mois = tous().depuis.m; if (!etat.moi && (vue.groupe === 'proches' || vue.groupe === 'directs')) vue.groupe = 'vivants'; if (vue.groupe === 'vivants' && !choisis('vivants', vue.sortes, etat.moi).length) vue.groupe = 'tous';
    peindre(); boite.showModal();
    // Le mois s'ouvre à la date du jour, ou à la suivante.
    const d = tous().depuis.j, l = $('.cal-liste', boite), ici = $$('[data-j]', l).find((x) => +x.dataset.j >= d); if (ici) l.scrollTop = ici.offsetTop - l.offsetTop;
  }
  function peindre() {
    const depuis = tous().depuis, l = choisis(vue.groupe, vue.sortes, etat.moi), an = depuis.an;
    const mois = l.filter((e) => tombe(e, an).m === vue.mois).sort((a, b) => tombe(a, an).j - tombe(b, an).j || b.vivant - a.vivant || a.an - b.an);
    const jours = d3.group(mois, (e) => tombe(e, an).j);
    const entree = (e) => {
      const ans = an - e.an, quoi = e.vivant ? (e.sorte === 'mariage' ? `${dAns(ans)} de mariage` : `${dAns(ans)}`) : `${{ naissance: 'Naissance', mariage: 'Mariage', deces: 'Mort' }[e.sorte]} en ${e.an}`;
      return `<li><button type="button" data-voir="${html(e.ids[0])}"><span>${noms(e)}</span><small>${quoi}${e.m === 2 && e.j === 29 ? ' (un 29 février)' : ''}<i data-parente="${mois.indexOf(e)}"></i></small></button></li>`;
    };
    const focus = document.activeElement?.closest?.('#calendrier') && ['mois', 'groupe', 'sorte'].map((k) => (document.activeElement.dataset[k] != null ? `[data-${k}="${document.activeElement.dataset[k]}"]` : '')).join('');
    boite.innerHTML = `<div class="cal-tete"><h2 id="calendrier-titre">Calendrier de la famille</h2><button type="button" class="cal-fermer" data-clore aria-label="Fermer"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8m0-8-8 8"/></svg></button></div>
      <div class="puces" role="group" aria-label="Qui montrer">${GROUPES.filter(([k]) => etat.moi || (k !== 'proches' && k !== 'directs')).map(([k, t]) => `<button type="button" data-groupe="${k}" aria-pressed="${vue.groupe === k}">${t}</button>`).join('')}</div>
      <div class="puces" role="group" aria-label="Quelles dates">${SORTES.map(([k, t]) => `<button type="button" data-sorte="${k}" aria-pressed="${vue.sortes.has(k)}">${t}</button>`).join('')}</div>
      <div class="cal-mois"><button type="button" data-mois="-1" aria-label="Mois précédent">‹</button><h3 aria-live="polite">${MOIS[vue.mois - 1]}</h3><button type="button" data-mois="1" aria-label="Mois suivant">›</button></div>
      <div class="cal-liste">${mois.length ? `<ol>${[...jours].map(([j, es]) => `<li data-j="${j}" class="${vue.mois === depuis.m && j === depuis.j ? 'ici' : ''}"><b class="cal-jour">${j === 1 ? '1er' : j}</b><ul>${es.map(entree).join('')}</ul></li>`).join('')}</ol>` : `<p class="note">Aucune date exacte ce mois-ci pour ce choix.</p>`}</div>
      <div class="cal-pied"><button type="button" class="fort" data-ics${l.length ? '' : ' disabled'}>Ajouter à mon calendrier</button><p class="note">${l.length ? `${nombre(l.length)} date${l.length > 1 ? 's' : ''} de ce choix, pour toute l’année, répétées chaque année. ` : ''}C’est une copie : reprenez-la quand la famille s’agrandit.</p></div>`;
    if (focus) $(focus, boite)?.focus();
    // La parenté de chacun se calcule ensuite, par petits morceaux, pour que la liste s'affiche tout de suite.
    const cases = $$('[data-parente]', boite), tour = ++tranche; let i = 0;
    const pas = () => { if (tour !== tranche || !boite.open) return; const fin = performance.now() + 12; while (i < cases.length && performance.now() < fin) { const t = lienDe(mois[+cases[i].dataset.parente]); if (t) cases[i].innerHTML = ` · ${t}`; i++; } if (i < cases.length) setTimeout(pas, 0); };
    setTimeout(pas, 0);
  }
  function telecharger() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics(choisis(vue.groupe, vue.sortes, etat.moi), { nom: nomComplet })], { type: 'text/calendar;charset=utf-8' }));
    a.download = 'famille.ics'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  function toucher(e) {
    const b = e.target.closest('button'); if (!b) { if (e.target === boite) boite.close(); return; } const x = b.dataset;
    if ('clore' in x) boite.close();
    else if (x.voir) { boite.close(); choisir(x.voir); }
    else if ('ics' in x) telecharger();
    else {
      if (x.mois) vue.mois = ((vue.mois - 1 + +x.mois + 12) % 12) + 1;
      else if (x.groupe) { vue.groupe = x.groupe; if (x.groupe === 'directs' || x.groupe === 'personnalites') vue.sortes = new Set(TOUTES); }
      else if (x.sorte) { if (vue.sortes.has(x.sorte)) vue.sortes.delete(x.sorte); else vue.sortes.add(x.sorte); }
      peindre();
    }
  }

  if (typeof document !== 'undefined') document.addEventListener('click', (e) => { if (e.target.closest?.('[data-calendrier]')) ouvrir(); });

  return { jourExact, prochaine, tombe, evenements, ics, titre, plier, echapper, phrase, bloc, ouvrir };
})();
