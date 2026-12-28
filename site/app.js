// Interface : n'affiche que ce que renvoient calculer() (algorithme.js) et phrase() (phrase.js).
// « dico » est construit à partir du dictionnaire seulement (dico.js).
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

  let D = { depart: {}, store: { syntagmes: {}, notes: {} }, connectee: false };
  let dico = [], signature = '', luA = null, DICO = {}, liste = [], courant = -1;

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
    // un terme commun de plusieurs mots : surligné en entier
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
    DICO = window.construireDico(dico);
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

  const calc = s => window.calculer(s.nom, s.adjectif, DICO);

  function recalculer() {
    for (const s of liste) s.calcul = calc(s);
    if (!$('detail').hidden && courant >= 0) afficher(courant); else afficherListe();
  }

  // ------------------------------------------------------------ données propres au site
  async function chargerSite() {
    D = await api('/api/donnees');
    const vus = new Set(), avant = liste; liste = [];
    const ajouter = (nom, adjectif, info) => { const s = { nom: nom || '', adjectif, info: info || {} }; if (!vus.has(cle(s))) { vus.add(cle(s)); liste.push(s); } };
    for (const [n, a, att] of (D.depart.syntagmes || [])) ajouter(n, a, att);
    for (const s of Object.values(D.store.syntagmes || {})) ajouter(s.nom, s.adjectif);
    if (!liste.length) liste = avant;
    for (const s of liste) s.calcul = calc(s);
    $('connexion').hidden = D.connectee;
  }

  // Les aspects lus par le calcul : l'avis enregistré les garde, pour voir s'ils ont changé
  function aspectsDe(s) {
    const n = DICO[s.nom.toUpperCase()], a = DICO[s.adjectif.toUpperCase()];
    return a && a.aspect ? { adjectif: a.aspect, nom: n && n.aspect ? n.aspect : '' } : null;
  }
  function aspectChange(s) {
    const n = D.store.notes[cle(s)], a = aspectsDe(s);
    return !!(n && n.aspects && a && (n.aspects.adjectif !== a.adjectif || n.aspects.nom !== a.nom));
  }

  // ------------------------------------------------------------ écran 1
  // Le résultat du calcul, visible dès la liste : la phrase, ou l'enchaînement s'il manque des formes
  function resultatListe(s) {
    const C = s.calcul || {};
    if (echecVerbe(C)) return `<p class="algo-msg">${esc(Maj(echecVerbe(C).raison))}.</p>`;
    if (C.statut !== 'réussi') return '';
    const p = window.phrase(C.precis, s.nom, C.par, DICO, DICO[s.adjectif.toUpperCase()].aspect, C.accompli);
    return `<div class="algo-liste-resultat">${p.ok ? cadres(p.texte) : formule(C.precis, [], [{ mot: s.nom.toUpperCase(), L: C.par }])}</div>`;
  }

  // Dans la liste, les syntagmes d'un adjectif sont rangés par chemin
  const CHEMINS = [
    ['X', 'Enclenchement par X'], ['Z', 'Enclenchement par Z'],
    ['verbe', 'Enclenchement par verbe substantivé', 'Le nom est un verbe substantivé, et '],
    ['verbe échoué', 'Échec de l’enclenchement par verbe substantivé'],
    ['Y', 'Enclenchement par Y'], ['W', 'Enclenchement par W'],
    ['à compléter', 'À compléter'], ["pas d'enclenchement", 'Pas d’enclenchement']];
  const noteVerbe = cs => [...new Set(cs.map(C => (/ hérite de /.test(C.essais[C.essais.length - 1].raison) ? `ce verbe hérite de ${C.par}` : `on trouve ${C.par} dans le nom`)))].join(', ou ');
  const echecVerbe = C => (C.statut === "pas d'enclenchement" && (C.essais || []).find(e => e.acte)) || null;
  const cheminDe = C => (echecVerbe(C) ? 'verbe échoué' : C.statut !== 'réussi' ? C.statut : C.acte ? 'verbe' : C.par[0]);

  function afficherListe() {
    const q = $('recherche').value.trim().toLowerCase();
    const groupes = {};
    liste.forEach((s, i) => {
      if (q && !libelle(s).toLowerCase().includes(q)) return;
      (groupes[s.adjectif] = groupes[s.adjectif] || []).push(i);
    });
    const html = Object.keys(groupes).sort((a, b) => a.localeCompare(b, 'fr')).map(adj =>
      `<div class="algo-groupe"><div class="section-title">${esc(adj.toUpperCase())}</div>` +
      CHEMINS.map(([k, titre, note]) => [titre, note, groupes[adj].filter(i => cheminDe(liste[i].calcul || {}) === k)]).filter(g => g[2].length).map(([titre, note, membres]) =>
      `<h3 class="algo-chemin">${esc(titre)}</h3>${note ? `<p class="algo-msg">${esc(note + noteVerbe(membres.map(i => liste[i].calcul)))}.</p>` : ''}<ul>` +
      membres.map(i => {
        const s = liste[i], note = D.store.notes[cle(s)];
        const C = s.calcul || {};
        const ty = C.statut === 'réussi'
          ? (C.lien ? '' : '<span class="algo-badge">lien non trouvé</span>')
            + (C.specification ? `<span class="algo-badge algo-badge--spec">spécification ${esc(C.specification.de)} → ${esc(C.specification.en)}</span>` : '')
          : '';
        let av = '';
        if (note && note.avis) {
          const k = note.avis === 'juste' ? 'juste' : note.avis === 'faux' ? 'faux' : 'revoir';
          av = `<span class="algo-badge algo-badge--${k}">${esc(note.avis)}</span>`;
        }
        if (aspectChange(s)) av += '<span class="algo-badge algo-badge--acompleter">à revoir : l’aspect a changé</span>';
        return `<li><a href="#${encodeURIComponent(cle(s))}" data-i="${i}">${esc(libelle(s))}</a>${ty}${av}${resultatListe(s)}</li>`;
      }).join('') + '</ul>').join('') + '</div>').join('');
    $('groupes').innerHTML = html || '<p class="algo-msg">Aucun syntagme ne correspond à la recherche.</p>';
  }

  // ------------------------------------------------------------ écran 2
  // Phrases : ⟦o:X|…⟧ ouvert, ⟦p:X|…⟧ rempli par le nom ; la lettre est au survol
  const cadres = t => esc(t)
    .replace(/⟦o:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom ${coul(L)}" data-tip="${esc(L)} est rempli par « ${w.toLowerCase()} », le plus général possible">${w}</span>`)
    .replace(/⟦p:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom ${coul(L)}" data-tip="${esc(L)} est rempli par le nom">${w}</span>`);
  const grand = t => `<p class="algo-comprehension">${t}</p>`;
  const Maj = t => t ? t[0].toUpperCase() + t.slice(1) : t;
  const section = (n, titre, extra) => `<div class="section-title algo-calcul-titre"><span>${n}. ${titre}</span>${extra || ''}</div>`;
  const pli = (resume, corps, ouvert) => `<details class="algo-tentative"${ouvert ? ' open' : ''}><summary>${resume}</summary><ul class="algo-tentative-corps">${corps}</ul></details>`;
  const AC = '<span class="algo-acompleter">à compléter</span>';
  const champ = (v, f) => (v == null || (Array.isArray(v) && !v.length) ? AC : f(v));
  const motOuTexte = m => (/^[A-ZÀ-Ý' ]+$/.test(m) ? lienMot(m) : esc(m));

  function etapesHTML(s) {
    const C = s.calcul, nm = s.nom, adj = s.adjectif, eN0 = DICO[nm.toUpperCase()], eN = eN0 && eN0.commeNom ? { ...eN0, ...eN0.commeNom } : eN0, eA = DICO[adj.toUpperCase()], out = [];
    // 1. Les deux aspects, lus dans le dictionnaire
    const colNom = `<div class="algo-col">${lienMot(nm)} <span class="cat-badge">nom</span><br>`
      + (!eN ? `${AC} <span class="algo-msg">(pas dans le dictionnaire)</span>`
        : champ(eN.aspect, a => formule(a, [], [], eN.cellules || []))
          + `<p class="algo-msg">${eN.bloc ? `cellule : BLOC · nom de : ${champ(eN.nomDe, v => lienMot(v, v.toLowerCase()))}` : eN.nomDe ? `nom de : ${lienMot(eN.nomDe, eN.nomDe.toLowerCase())}` : `cellule : ${champ(eN.cellules, c => esc(c.join(', ')))}`} · est un : ${champ(eN.estUn, x => lienMot(x, x.toLowerCase()))}</p>`) + '</div>';
    const colAdj = `<div class="algo-col">${lienMot(adj)} <span class="cat-badge">adjectif</span><br>`
      + (!eA ? `${AC} <span class="algo-msg">(pas dans le dictionnaire)</span>`
        : champ(eA.aspect, a => formule(a, eA.cellules || []))
          + `<p class="algo-msg">ordre des cellules : ${champ(eA.cellules, c => esc(c.join(' puis ')))}</p>`) + '</div>';
    out.push(section(1, 'Les deux aspects'));
    out.push(`<div class="aspect-group"><div class="aspect algo-etape-corps"><div class="algo-cote">${colNom}${colAdj}</div></div></div>`);

    // 2. Enclenchement
    out.push(section(2, 'Enclenchement', (C.essais || []).length ? '<button class="filter-btn" id="tout-deplier">Tout déplier</button>' : ''));
    for (const e of C.essais || [])
      out.push(pli(`${e.acte ? `Enclenchement par verbe substantivé (${esc(e.cellule)})` : `Enclenchement par ${formule(e.cellule, [e.cellule])}`} — ${e.ok && !e.lien ? '<span class="algo-acompleter">accepté, lien non trouvé</span>' : e.ok ? '<span class="algo-ok">réussi</span>' : '<span class="algo-ko">échoué</span>'}`, `<li>${esc(Maj(e.raison))}.</li>`));
    if (C.statut === 'à compléter') out.push(`<p><b>À compléter.</b> Il manque : ${(C.manque || []).map(motOuTexte).join(' ; ')}.</p>`);
    if (C.statut === "pas d'enclenchement") out.push('<p><b>Pas d’enclenchement.</b></p>');
    if (C.statut !== 'réussi') return out.join('');

    // 3. Spécification
    out.push(section(3, 'Spécification'));
    const sp = C.specification;
    if (sp && sp.segment === 'nom') {
      out.push(pli(`${esc(sp.de)} → ${esc(sp.en)}, le verbe du nom`, `<li>${esc(Maj(C.essais[C.essais.length - 1].raison))}.</li>`, true));
    } else if (sp) {
      const m = eN.aspect.match(/^(.*?) (DC|PT) (.*)$/);
      const seg = (t, on) => `<span class="${on ? 'algo-seg' : ''}">${formule(t, [], [], [], sp.en)}</span>`;
      const nomLigne = m ? `${seg(m[1], sp.segment === 'A')} <span class="conn">${m[2]}</span> ${seg(m[3], sp.segment === 'B')}` : formule(eN.aspect);
      out.push(pli(`${esc(sp.de)} → ${esc(sp.en)}, trouvé dans le ${esc(sp.segment)} du nom`,
        `<li><div class="algo-lien algo-lien--fleche"><div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(nm)}</span>${nomLigne}</div>`
        + `<svg class="algo-lien-trait" aria-hidden="true"></svg>`
        + `<div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(adj)}</span>${formule(eA.aspect, [], [], [], sp.de)}</div></div></li>`, true));
    } else out.push('<p>Pas de spécification.</p>');

    // 4. Le résultat : d'abord le général, puis le précis s'il est différent
    out.push(section(4, 'Le résultat'));
    const NOM = nm.toUpperCase(), lignes = [[sp ? `Avec ${sp.de}` : 'Général', C.general]];
    if (C.precis !== C.general) lignes.push([sp ? `Avec ${sp.en}` : 'Précis', C.precis]);
    for (const [titre, aspect] of lignes) {
      if (lignes.length > 1) out.push(`<div class="algo-par">${esc(titre)}</div>`);
      out.push(`<div class="algo-sous">${formule(aspect, [], [{ mot: NOM, L: C.par }])}</div>`);
      const p = window.phrase(aspect, nm, C.par, DICO, eA.aspect, C.accompli);
      out.push(p.ok ? grand(cadres(p.texte)) : `<p class="algo-pasdephrase">Phrase à compléter : il manque ${p.manque.map(motOuTexte).join(' ; ')}.</p>`);
      const ouvertes = new Map([...((p.ok && p.texte) || '').matchAll(/⟦o:([^|]*)\|([^⟧]*)⟧/g)].reverse().map(m => [m[1], m[2]]));
      out.push([...ouvertes].reverse().map(([L, w]) => `<p class="algo-msg">${formule(L, [], [], [L])} = ${esc(w[0].toLowerCase() + w.slice(1))} : pour que l’énoncé existe, ${esc(L)} est rempli par un pronom indéfini.</p>`).join(''));
    }
    if (C.aVerifier) out.push(`<p class="algo-msg">À vérifier dans le dictionnaire : ${C.aVerifier.map(motOuTexte).join(', ')} (est-ce une façon de… ?).</p>`);
    if (s.info.a_etudier) out.push(`<p class="algo-msg">« ${esc(s.info.a_etudier)} » — <span class="algo-acompleter">à étudier</span></p>`);
    return out.join('');
  }

  // Le trait qui relie le terme commun dans les deux aspects
  function traits() {
    document.querySelectorAll('.algo-lien').forEach(box => {
      const svg = box.querySelector('.algo-lien-trait'), m = box.querySelectorAll('.algo-commun');
      if (!svg || m.length < 2) return;
      const b = box.getBoundingClientRect(), r1 = m[0].getBoundingClientRect(), r2 = m[m.length - 1].getBoundingClientRect();
      svg.setAttribute('width', b.width); svg.setAttribute('height', b.height);
      const fleche = box.classList.contains('algo-lien--fleche');
      svg.innerHTML = (fleche ? '<defs><marker id="pointe" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#d4a400"/></marker></defs>' : '')
        + `<line x1="${r1.left - b.left + r1.width / 2}" y1="${r1.bottom - b.top}" x2="${r2.left - b.left + r2.width / 2}" y2="${r2.top - b.top - (fleche ? 2 : 0)}" ${fleche ? 'marker-end="url(#pointe)"' : ''}/>`;
    });
  }
  window.addEventListener('resize', traits);

  function afficher(i) {
    courant = (i + liste.length) % liste.length;
    const r = liste[courant];
    r.calcul = calc(r);                     // le calcul est refait en entier à chaque ouverture
    $('liste').hidden = true; $('detail').hidden = false;
    $('titre').textContent = libelle(r);
    $('alerte-aspect').hidden = true;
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
      $('ajout-msg').textContent = i >= 0 && liste[i].calcul.statut === 'à compléter' ? 'Ajouté, à compléter.' : 'Ajouté.';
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
