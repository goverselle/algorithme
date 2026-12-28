// Interface : n'affiche que ce que renvoie calculer() (algorithme.js).
// Le dictionnaire est relu sur GitHub à l'ouverture, au retour sur l'onglet et à
// chaque clic sur un syntagme ; s'il a changé, tout est recalculé sur place.
(function () {
  const BASE = location.pathname.replace(/\/[^/]*$/, '');            // /algorithme
  const DICO_PAGE = 'https://goverselle.github.io/dictionnaryTBS/';
  const params = new URLSearchParams(location.search);
  // ?dico=… ne sert qu'aux tests (une copie locale du JSON) ; chemin relatif seulement
  // L'API de GitHub donne toujours la dernière version (revalidée par ETag, sans coût) ;
  // raw.githubusercontent peut avoir 5 min de retard : il ne sert qu'en secours.
  const TEST = params.get('dico') && params.get('dico').startsWith('/') ? params.get('dico') : null;
  const SOURCES = TEST ? [{ url: TEST }] : [
    { url: 'https://api.github.com/repos/goverselle/dictionnaryTBS/contents/data/dictionnaire.json', headers: { Accept: 'application/vnd.github.raw' }, cache: 'no-cache' },
    { url: 'https://raw.githubusercontent.com/goverselle/dictionnaryTBS/main/data/dictionnaire.json', busting: true, cache: 'no-store' }];

  let D = { depart: {}, formes: {}, store: { syntagmes: {}, notes: {} }, connectee: false };
  let dico = [], signature = '', luA = null, index = {}, liste = [], courant = -1;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cle = s => `${s.nom}+${s.adjectif}`;
  const libelle = s => (s.nom ? `${s.nom} ${s.adjectif}` : `un ${s.adjectif}`);
  const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  const lienMot = (mot, texte) => `<a class="algo-mot" href="${DICO_PAGE}#${encodeURIComponent(mot.toUpperCase())}" target="_blank" rel="noopener">${esc(texte || mot)}</a>`;

  async function api(chemin, corps) {
    const r = await fetch(BASE + chemin, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps), credentials: 'same-origin' } : { credentials: 'same-origin', cache: 'no-store' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.erreur || r.statusText), { code: r.status });
    return j;
  }

  // Même balisage que le dictionnaire (colorize_formula + cellules) : même apparence
  // Une couleur par lettre, la même partout : X et Z (êtres) en rouge, Y et W en vert
  const coul = L => (/^[XZ]/.test(L) ? 'l-xz' : 'l-yw');
  function formule(texte, ouvertes, remplies, pleines, commun) {
    const out = esc(texte).replace(/\b(DC|PT|NEG|[XYZW])\b|([A-ZÀ-ÖØ-Ý’'-]{2,})/g, (m, v, mot) => {
      if (mot) {
        if ((remplies || []).some(r => r.mot === mot)) { const r = remplies.find(q => q.mot === mot); return `<span class="cell cell--nom ${coul(r.L)}" data-tip="${esc(r.L)} = ${esc(mot.toLowerCase())}">${mot}</span>`; }
        return commun && mot === commun ? `<span class="algo-commun">${mot}</span>` : mot;
      }
      if ((ouvertes || []).includes(v)) return `<span class="cell cell--libre ${coul(v)}" data-tip="${v} : cellule ouverte">${v}</span>`;
      if ((pleines || []).includes(v)) return `<span class="cell cell--nom ${coul(v)}" data-tip="${v} : ce que nomme le nom">${v}</span>`;
      if (v === 'X' || v === 'Z') return `<span class="var-xz">${v}</span>`;
      if (v === 'Y' || v === 'W') return `<span class="var-yw">${v}</span>`;
      return `<span class="conn">${v}</span>`;
    });
    // un terme commun de plusieurs mots (VOULOIR FAIRE…) : surligné en entier
    let h = out;
    if (commun && commun.includes(' ')) h = h.replace(new RegExp('(^|[\\s>(])(' + commun.split(' ').join(' ') + ')(?=[\\s<)]|$)'), '$1<span class="algo-commun">$2</span>');
    return `<span class="formula">${h}</span>`;
  }

  // ------------------------------------------------------------ synchronisation
  function signer(texte) {                 // empreinte rapide du JSON
    let h = 0; for (let i = 0; i < texte.length; i++) h = (h * 31 + texte.charCodeAt(i)) | 0;
    return texte.length + ':' + h;
  }

  function appliquer(texte, quand) {
    const s = signer(texte);
    luA = quand;
    if (s === signature) return false;
    const entrees = JSON.parse(texte);
    if (!Array.isArray(entrees) || !entrees.length) throw new Error('dictionnaire vide');
    dico = entrees; signature = s;
    index = Object.fromEntries(dico.map(e => [e.headword, e]));
    try { localStorage.setItem('algo_dico', texte); localStorage.setItem('algo_dico_quand', String(quand.getTime())); } catch (e) { /* plein ou bloqué */ }
    return true;
  }

  let enCours = null;
  function synchroniser() {
    if (enCours) return enCours;
    enCours = (async () => {
      let change = false, erreur = null;
      try {
        let texte = null, derniere = null;
        for (const src of SOURCES) {
          try {
            const url = src.busting || TEST ? src.url + (src.url.includes('?') ? '&' : '?') + 't=' + Date.now() : src.url;
            const r = await fetch(url, { cache: src.cache || 'no-store', headers: src.headers || {} });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            texte = await r.text(); break;
          } catch (e) { derniere = e; }
        }
        if (texte == null) throw derniere || new Error('aucune source');
        change = appliquer(texte, new Date());
      } catch (e) {
        erreur = e.message;
        if (!dico.length) {                // première ouverture : la copie du serveur, puis celle du navigateur
          try { const j = await api('/api/dico'); if (j.entrees && j.entrees.length) change = appliquer(JSON.stringify(j.entrees), new Date(j.lu * 1000)); } catch (e2) { /* rien */ }
          if (!dico.length) try {
            const t = localStorage.getItem('algo_dico');
            if (t) change = appliquer(t, new Date(+localStorage.getItem('algo_dico_quand')));
          } catch (e3) { /* rien */ }
        }
      }
      $('sync-etat').innerHTML = erreur
        ? `<span class="err">Mise à jour impossible (${esc(erreur)})</span>` + (luA ? ` · version de ${heure(luA)}` : '')
        : `Dictionnaire à jour, ${heure(luA)}`;
      if (change) recalculer();
      enCours = null;
      return change;
    })();
    return enCours;
  }

  const calc = s => window.ALGO.calculer(s.nom, s.adjectif, index, D.formes, { ...(D.depart.reglages || {}), generiques: D.generiques || {} });

  function recalculer() {
    for (const s of liste) s.calcul = calc(s);
    if (!$('detail').hidden && courant >= 0) afficher(courant); else afficherListe();
  }

  // ------------------------------------------------------------ données propres au site
  async function chargerSite() {
    D = await api('/api/donnees');
    const vus = new Set(), avant = liste; liste = [];
    const ajouter = (nom, adjectif, attendu) => { const s = { nom: nom || '', adjectif, attendu }; if (!vus.has(cle(s))) { vus.add(cle(s)); liste.push(s); } };
    for (const [n, a, att] of (D.depart.syntagmes || [])) ajouter(n, a, att);
    for (const s of Object.values(D.store.syntagmes || {})) ajouter(s.nom, s.adjectif);
    if (!liste.length) liste = avant;
    for (const s of liste) s.calcul = calc(s);
    $('connexion').hidden = D.connectee;
  }

  // Les aspects lus par le calcul : l'avis enregistré les garde, pour voir s'ils ont changé
  function aspectsDe(s) {
    const C = s.calcul; if (!C || !C.e1 || C.e1.adj.absent) return null;
    return { adjectif: C.e1.adj.aspect, nom: C.e1.nom && !C.e1.nom.absent ? C.e1.nom.aspect : '' };
  }
  function aspectChange(s) {
    const n = D.store.notes[cle(s)], a = aspectsDe(s);
    return !!(n && n.aspects && a && (n.aspects.adjectif !== a.adjectif || n.aspects.nom !== a.nom));
  }

  // ------------------------------------------------------------ écran 1
  function afficherListe() {
    const q = $('recherche').value.trim().toLowerCase();
    const groupes = {};
    liste.forEach((s, i) => {
      if (q && !libelle(s).toLowerCase().includes(q)) return;
      (groupes[s.adjectif] = groupes[s.adjectif] || []).push(i);
    });
    const html = Object.keys(groupes).sort((a, b) => a.localeCompare(b, 'fr')).map(adj =>
      `<div class="algo-groupe"><div class="section-title">${esc(adj.toUpperCase())}</div><ul>` +
      groupes[adj].map(i => {
        const s = liste[i], note = D.store.notes[cle(s)];
        const types = s.calcul && s.calcul.statut === 'ok' && s.calcul.type ? [s.calcul.type] : [];
        const ty = types.map(t => `<span class="algo-badge algo-badge--type">${esc(t)}</span>`).join('');
        const ac = !s.calcul || s.calcul.statut === 'ok' ? '' : s.calcul.statut === 'pas d’enclenchement' ? '<span class="algo-badge">pas d’enclenchement</span>' : s.calcul.statut === 'priorité ?' ? '<span class="algo-badge algo-badge--acompleter">priorité ?</span>' : '<span class="algo-badge algo-badge--acompleter">on ne sait pas</span>';
        let av = '';
        if (note && note.avis) {
          const k = note.avis === 'juste' ? 'juste' : note.avis === 'faux' ? 'faux' : 'revoir';
          av = `<span class="algo-badge algo-badge--${k}">${esc(note.avis)}</span>`;
        }
        if (aspectChange(s)) av += '<span class="algo-badge algo-badge--acompleter">à revoir : l’aspect a changé</span>';
        return `<li><a href="#${encodeURIComponent(cle(s))}" data-i="${i}">${esc(libelle(s))}</a>${ty}${ac}${av}</li>`;
      }).join('') + '</ul></div>').join('');
    $('groupes').innerHTML = html || '<p class="algo-msg">Aucun syntagme ne correspond à la recherche.</p>';
  }

  // ------------------------------------------------------------ écran 2
  const bloc = (n, titre, corps, cls) => `<div class="aspect-group algo-etape-bloc ${cls || ''}"><div class="aspect-num">${n}. ${titre}</div><div class="aspect algo-etape-corps">${corps}</div></div>`;
  // Phrases : ⟦o:X|…⟧ ouvert (pointillés), ⟦p:X|…⟧ rempli (plein) ; la lettre est au survol
  const cadres = (t, plein) => esc(t)
    .replace(/⟦o:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => plein
      ? `<span class="cell cell--nom ${coul(L)}" data-tip="${esc(L)} est rempli par « ${w.toLowerCase()} », le plus général possible">${w}</span>`
      : `<span class="cell cell--libre ${coul(L)}" data-tip="${esc(L)} : cellule ouverte">${w}</span>`)
    .replace(/⟦p:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom ${coul(L)}" data-tip="${esc(L)} est rempli par le nom">${w}</span>`);
  const grand = t => `<p class="algo-comprehension">${t}</p>`;
  const ORD = ['Première', 'Deuxième', 'Troisième', 'Quatrième'];
  const nomCourt = t => t.replace(' (NOM)', '').toLowerCase();
  const genreNom = nom => ((D.formes.genres || {})[(nom || '').toLowerCase()]) || 'm';
  const Un = nom => (genreNom(nom) === 'f' ? 'Une' : 'Un');

  function arbre(n, terme) {
    const etat = n.etat && n.etat !== 'ok' ? ` <span class="algo-msg">[${esc(n.etat)}]</span>` : '';
    const nom = n.terme === terme ? `<span class="algo-commun">${esc(n.terme)}</span>` : lienMot(n.terme, n.terme);
    return `<ul class="algo-arbre"><li>${n.etage}. ${n.herite ? '<span class="algo-msg">est un</span> ' : ''}${nom}${n.args && n.args.length ? ' (' + esc(n.args.join(', ')) + ')' : ''}${n.aspect && n.etage ? ' ' + formule(n.aspect) : ''}${etat}${(n.enfants || []).map(c => arbre(c, terme)).join('')}</li></ul>`;
  }

  function etapesHTML(r) {
    const C = r.calcul, A = C.e1.adj, N = C.e1.nom, out = [];
    const Nom = r.nom ? r.nom[0].toUpperCase() + r.nom.slice(1) : '';
    // ---- en haut, toujours visible : la phrase, les deux aspects, le résultat
    const colNom = !N ? '<div class="algo-col">pas de nom</div>' : `<div class="algo-col">${lienMot(r.nom)} <span class="cat-badge">nom</span><br>`
      + (N.absent ? `<span class="algo-acompleter">à compléter</span> <span class="algo-msg">(${esc(N.absent)})</span>` : formule(N.aspect, [], [], N.cellules))
      + (N.herite ? `<div class="algo-herite">${N.herite.aspect ? formule(N.herite.aspect, [], [], [N.herite.cellule]) : '<span class="algo-acompleter">à compléter</span>'}<br><span class="algo-msg">hérité de ${lienMot(N.herite.de, nomCourt(N.herite.de))}</span></div>`
        : (!N.absent ? '<div class="algo-herite"><span class="algo-acompleter">est un : à compléter</span></div>' : '')) + '</div>';
    const colAdj = `<div class="algo-col">${lienMot(r.adjectif)} <span class="cat-badge">adjectif</span><br>`
      + (A.absent ? `<span class="algo-acompleter">à compléter</span> <span class="algo-msg">(${esc(A.absent)})</span>` : formule(A.aspect, A.cellules)) + '</div>';
    out.push(grand(esc(C.e1.phrase)));
    out.push(`<div class="aspect-group"><div class="aspect algo-etape-corps"><div class="algo-cote">${colNom}${colAdj}</div></div></div>`);
    let res;
    if (C.statut === 'ok') res = C.resultats.map(x => (C.resultats.length > 1 ? `<div class="algo-par">Par ${formule(x.L, [], [], [x.L])}</div>` : '')
      + (x.enchainement.ok ? grand(cadres(x.enchainement.texte, true)) : `<p class="algo-pasdephrase">Pas de phrase : il manque ${esc(x.enchainement.manque.join(' ; '))}.</p>`)).join('')
      + `<p class="algo-type">${esc((C.type || '').replace(/^./, c => c.toUpperCase()))}.</p>`;
    else if (C.statut === 'pas d’enclenchement') res = grand('<b>Pas d’enclenchement.</b>');
    else if (C.statut === 'priorité ?') res = grand(`<b>Priorité non indiquée.</b>`) + `<p>${esc(C.question[0].toUpperCase() + C.question.slice(1))} <span class="algo-msg">(à indiquer dans le dictionnaire)</span></p>`;
    else res = grand('<b>On ne sait pas.</b>') + `<p>Il manque : ${(C.manque || []).map(m => /^[A-ZÀ-Ý' ]+$/.test(m) ? lienMot(m) : esc(m)).join(', ')}.</p>`;
    out.push(`<div class="algo-resultat-haut">${res}</div>`);
    // ---- le calcul : une tentative par bloc
    if (C.tentatives.length) {
      out.push(`<div class="section-title algo-calcul-titre">Le calcul <button class="filter-btn" id="tout-deplier">Tout déplier</button></div>`);
      for (const t of C.tentatives) {
        const etat = t.ok ? '<span class="algo-ok">RÉUSSI</span>' : t.inconnu ? `<span class="algo-nsp">ON NE SAIT PAS</span> — ${esc(t.raison)}` : `<span class="algo-ko">ÉCHOUÉ</span> — ${esc(t.raison)}`;
        const quel = t.egalite ? 'à égalité' : t.prioritaire ? 'cellule prioritaire' : 'cellule suivante';
        const nm = r.nom || '', il = genreNom(r.nom) === 'f' ? 'elle' : 'il';
        let c = `<li>a. ${formule(t.L, [t.L])} cherche ${esc(t.quoi)}.</li>`;
        if (t.etre) {
          c += `<li>b. ${esc(Un(nm))} ${esc(nm)} est-${il} un être ? `
            + (t.inconnu ? 'On ne sait pas : ' + esc(t.raison) + '.'
              : `${t.etreOk ? 'Oui' : 'Non'}, car dans l’aspect de ${lienMot(nm)}, ${esc(nm)} est ${formule(t.celluleNom, [], [], [t.celluleNom])}${nm.toUpperCase() === 'CHOSE' ? ' (mais une chose n’est jamais un être)' : ''}.`
                + `<div class="algo-sous">${formule(t.aspectPropre || '', [], [], [t.celluleNom])}</div>`) + '</li>';
        } else if (t.verbe) c += `<li>b. Le verbe ${esc(t.verbe)} précise ce que doit être ${formule(t.L, [t.L])} : ${t.ok ? 'oui, ' + esc(Un(nm).toLowerCase()) + ' ' + esc(nm) + ' convient' : 'non'}.</li>`;
        else if (nm) c += `<li>b. Aucun verbe ne précise ${formule(t.L, [t.L])} : ${esc(Un(nm).toLowerCase())} ${esc(nm)} convient.</li>`;
        if (t.ok && t.terme) {
          c += `<li>c. Terme commun : <span class="algo-commun">${esc(t.terme)}</span>.`
            + `<div class="algo-lien"><div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(r.adjectif)}</span>${formule(A.aspect, [t.L], [], [], t.terme)}</div><svg class="algo-lien-trait" aria-hidden="true"></svg>`
            + `<div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(t.de ? nomCourt(t.de) : nm)}</span>${formule(t.aspectNom || '', [], [], [t.L], t.terme)}</div></div></li>`;
        } else if (t.ok) c += `<li>c. Pas de terme à partager : ${formule(t.L, [t.L])} n’exige rien.</li>`;
        else if (t.manque && t.manque.length) c += `<li>c. Il manque : ${[...new Set(t.manque)].map(m => lienMot(m)).join(', ')}.</li>`;
        if (t.ok) {
          c += `<li>d. ${formule(t.L, [], [], [t.L])} = <span class="cell cell--nom ${coul(t.L)}">${esc(nm || 'un')}</span></li>`;
          const sp = t.specification;
          if (/^[XZ]/.test(t.L) && nm) c += `<li>e. ${sp ? `<span class="algo-commun">${esc(sp.terme)}</span> se spécifie-t-il ? ` + (sp.spec
              ? `Oui : <b>${esc(sp.terme)} se spécifie en ${lienMot(sp.spec, sp.spec)}</b>${sp.candidats && sp.candidats.length > 1 ? ` <span class="algo-msg">(candidats : ${sp.candidats.map(esc).join(', ')} ; celui du second segment est pris)</span>` : ''}. Il remplace ${esc(sp.terme)}${sp.objet ? ' ' + esc(sp.objet) : ''} partout où ${esc(sp.objet || '')} apparaît.`
              : `${esc(sp.terme)} cherche à se spécifier, mais rien dans ${lienMot(nm)} ne le précise. Il reste général.`)
            : 'Pas de terme générique à spécifier dans ' + esc(r.adjectif) + '.'}</li>`;
          const rr = C.resultats.find(x => x.L === t.L);
          c += `<li>${/^[XZ]/.test(t.L) && nm ? 'f' : 'e'}. Aspect obtenu : ${formule(t.aspectObtenu || '', (rr || { ouvertes: [] }).ouvertes.map(o => o.L), [{ mot: nm ? nm.toUpperCase() : 'UN', L: t.L }])}</li>`;
          if (rr) c += rr.ouvertes.map(o => `<li>Reste ouvert : ${formule(o.L, [o.L])}.${o.question ? ' ' + esc(o.question) + ' La suite de la phrase peut le dire.' : ''}</li>`).join('');
        }
        const chemin = t.chemin && t.chemin.length ? `<p>Chemin d’héritage : ${lienMot(nm)} → ${t.chemin.map(x => lienMot(x, nomCourt(x))).join(' → ')}</p>` : '';
        if (t.pAdj) c += `<li><details class="algo-details"><summary>Détails</summary>${chemin}${arbre(t.pAdj, t.terme)}${t.pNom ? arbre(t.pNom, t.terme) : ''}</details></li>`;
        out.push(`<details class="algo-tentative"><summary>Tentative ${t.n} : enclenchement par ${formule(t.L, [t.L])} <span class="algo-msg">(${quel})</span> — ${etat}</summary><ul class="algo-tentative-corps">${c}</ul></details>`);
      }
    }
    return out.join('');
  }

  // Le trait qui relie le terme commun dans les deux aspects
  function traits() {
    document.querySelectorAll('.algo-lien').forEach(box => {
      const svg = box.querySelector('.algo-lien-trait'), m = box.querySelectorAll('.algo-commun');
      if (!svg || m.length < 2) return;
      const b = box.getBoundingClientRect(), r1 = m[0].getBoundingClientRect(), r2 = m[m.length - 1].getBoundingClientRect();
      svg.setAttribute('width', b.width); svg.setAttribute('height', b.height);
      svg.innerHTML = `<line x1="${r1.left - b.left + r1.width / 2}" y1="${r1.bottom - b.top}" x2="${r2.left - b.left + r2.width / 2}" y2="${r2.top - b.top}" />`;
    });
  }
  window.addEventListener('resize', traits);

  function afficher(i) {
    courant = (i + liste.length) % liste.length;
    const r = liste[courant];
    $('liste').hidden = true; $('detail').hidden = false;
    $('titre').textContent = libelle(r);
    const att = r.attendu && r.attendu.adjectif, lu = r.calcul.e1 && !r.calcul.e1.adj.absent && r.calcul.e1.adj.aspect;
    $('alerte-aspect').hidden = !(att && lu && att !== lu);
    $('alerte-aspect').innerHTML = `L’aspect de ${esc(r.adjectif.toUpperCase())} dans le dictionnaire (${esc(lu || '')}) n’est pas celui de la consigne (${esc(att || '')}) : c’est celui du dictionnaire qui est utilisé.`;
    $('etapes').innerHTML = etapesHTML(r);
    requestAnimationFrame(traits);
    const td = $('tout-deplier');
    if (td) td.onclick = () => { const all = [...document.querySelectorAll('.algo-tentative')]; const ouvrir = all.some(d => !d.open); all.forEach(d => { d.open = ouvrir; }); td.textContent = ouvrir ? 'Tout replier' : 'Tout déplier'; requestAnimationFrame(traits); };
    document.querySelectorAll('.algo-tentative').forEach(d => d.addEventListener('toggle', () => requestAnimationFrame(traits)));
    if (location.hash.slice(1) !== encodeURIComponent(cle(r))) history.replaceState(null, '', location.search + '#' + encodeURIComponent(cle(r)));
  }

  function ouvrir(i) {
    afficher(i);
    $('content').scrollTop = 0;
    synchroniser();                         // à chaque clic : si le dictionnaire a changé, recalcul sur place
  }

  function fermer() {
    $('detail').hidden = true; $('liste').hidden = false;
    history.replaceState(null, '', location.pathname + location.search);
    afficherListe();
  }

  // ------------------------------------------------------------ infobulle (classe du dictionnaire)
  const tip = document.createElement('div');
  tip.className = 'cell-tip'; tip.hidden = true; document.body.appendChild(tip);
  document.addEventListener('mouseover', e => {
    const c = e.target.closest && e.target.closest('[data-tip]'); if (!c) return;
    tip.textContent = c.dataset.tip; tip.hidden = false;
    const r = c.getBoundingClientRect();
    tip.style.left = Math.max(16, Math.min(r.left, innerWidth - tip.offsetWidth - 16)) + 'px';
    tip.style.top = (r.bottom + 6) + 'px';
  });
  document.addEventListener('mouseout', e => { if (e.target.closest && e.target.closest('[data-tip]')) tip.hidden = true; });

  // ------------------------------------------------------------ événements
  $('recherche').addEventListener('input', afficherListe);
  $('groupes').addEventListener('click', e => { const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); ouvrir(+a.dataset.i); } });
  $('retour').onclick = fermer;
  $('prec').onclick = () => ouvrir(courant - 1);
  $('suiv').onclick = () => ouvrir(courant + 1);
  $('sync').onclick = () => synchroniser();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchroniser(); });
  window.addEventListener('focus', () => synchroniser());

  $('ajout').addEventListener('submit', async e => {
    e.preventDefault();
    const nom = $('ajout-nom').value.trim().toLowerCase(), adjectif = $('ajout-adj').value.trim().toLowerCase();
    try {
      await api('/api/syntagme', { nom, adjectif });
      $('ajout-nom').value = $('ajout-adj').value = '';
      await chargerSite(); afficherListe();
      const i = liste.findIndex(s => s.nom === nom && s.adjectif === adjectif);
      $('ajout-msg').textContent = i >= 0 && liste[i].calcul.arret ? 'Ajouté, à compléter.' : 'Ajouté.';
    } catch (err) { $('ajout-msg').textContent = err.code === 401 || err.code === 403 ? 'Il faut le mot de passe (en bas de la page).' : err.message; }
  });

  $('connexion').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('/api/connexion', { mot_de_passe: $('mdp').value }); $('mdp').value = ''; D.connectee = true; $('connexion').hidden = true; }
    catch (err) { $('cx-msg').textContent = err.message; }
  });

  // ------------------------------------------------------------ démarrage
  (async () => {
    await Promise.all([chargerSite().catch(err => { $('groupes').innerHTML = `<p class="err">Chargement impossible : ${esc(err.message)}</p>`; }), synchroniser()]);
    recalculer();
    const h = decodeURIComponent(location.hash.slice(1));
    const i = liste.findIndex(s => cle(s) === h);
    if (i >= 0) afficher(i); else afficherListe();
  })();
})();
