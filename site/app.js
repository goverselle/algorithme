// Interface : n'affiche que ce que renvoie calculer() (algorithme.js).
// Le dictionnaire est relu sur GitHub à l'ouverture, au retour sur l'onglet et à
// chaque clic sur un syntagme ; s'il a changé, tout est recalculé sur place.
(function () {
  const BASE = location.pathname.replace(/\/[^/]*$/, '');            // /algorithme
  const DICO_PAGE = 'https://goverselle.github.io/dictionnaryTBS/';
  const params = new URLSearchParams(location.search);
  // ?dico=… ne sert qu'aux tests (une copie locale du JSON) ; chemin relatif seulement
  const DICO_URL = (params.get('dico') && params.get('dico').startsWith('/')) ? params.get('dico')
    : 'https://raw.githubusercontent.com/goverselle/dictionnaryTBS/main/data/dictionnaire.json';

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
  function formule(texte, ouvertes, remplies, pleines) {
    const out = esc(texte).replace(/\b(DC|PT|NEG|[XYZW])\b|([A-ZÀ-ÖØ-Ý’'-]{2,})/g, (m, v, mot) => {
      if (mot) return (remplies || []).includes(mot) ? `<span class="cell cell--nom cell-1" data-tip="rempli par le nom">${mot}</span>` : mot;
      if ((ouvertes || []).includes(v)) return `<span class="cell cell--libre cell-1" data-tip="cellule ouverte de l’adjectif">${v}</span>`;
      if ((pleines || []).includes(v)) return `<span class="cell cell--nom cell-1" data-tip="ce que nomme le nom">${v}</span>`;
      if (v === 'X' || v === 'Z') return `<span class="var-xz">${v}</span>`;
      if (v === 'Y' || v === 'W') return `<span class="var-yw">${v}</span>`;
      return `<span class="conn">${v}</span>`;
    });
    return `<span class="formula">${out}</span>`;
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
        const r = await fetch(DICO_URL + (DICO_URL.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        change = appliquer(await r.text(), new Date());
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

  function recalculer() {
    for (const s of liste) s.calcul = window.ALGO.calculer(s.nom, s.adjectif, index, D.formes, D.depart.reglages);
    if (!$('detail').hidden && courant >= 0) afficher(courant); else afficherListe();
  }

  // ------------------------------------------------------------ données propres au site
  async function chargerSite() {
    D = await api('/api/donnees');
    const vus = new Set(), avant = liste; liste = [];
    const ajouter = (nom, adjectif) => { const s = { nom: nom || '', adjectif }; if (!vus.has(cle(s))) { vus.add(cle(s)); liste.push(s); } };
    for (const [n, a] of (D.depart.syntagmes || [])) ajouter(n, a);
    for (const s of Object.values(D.store.syntagmes || {})) ajouter(s.nom, s.adjectif);
    if (!liste.length) liste = avant;
    for (const s of liste) s.calcul = window.ALGO.calculer(s.nom, s.adjectif, index, D.formes, D.depart.reglages);
    $('connexion').hidden = D.connectee;
  }

  // Les aspects lus par le calcul : l'avis enregistré les garde, pour voir s'ils ont changé
  function aspectsDe(s) {
    const e1 = s.calcul && s.calcul.etapes[0];
    return e1 && e1.ok ? { adjectif: e1.adj.aspect, nom: e1.nom ? e1.nom.aspect : '' } : null;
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
        const ac = s.calcul && s.calcul.arret ? '<span class="algo-badge algo-badge--acompleter">à compléter</span>' : '';
        let av = '';
        if (note && note.avis) {
          const k = note.avis === 'juste' ? 'juste' : note.avis === 'faux' ? 'faux' : 'revoir';
          av = `<span class="algo-badge algo-badge--${k}">${esc(note.avis)}</span>`;
        }
        if (aspectChange(s)) av += '<span class="algo-badge algo-badge--acompleter">à revoir : l’aspect a changé</span>';
        return `<li><a href="#${encodeURIComponent(cle(s))}" data-i="${i}">${esc(libelle(s))}</a>${ac}${av}</li>`;
      }).join('') + '</ul></div>').join('');
    $('groupes').innerHTML = html || '<p class="algo-msg">Aucun syntagme ne correspond à la recherche.</p>';
  }

  // ------------------------------------------------------------ écran 2
  function calculHTML(r) {
    const C = r.calcul, out = [], et = h => `<div class="algo-etape">${h}</div>`;
    const e1 = C.etapes[0];
    if (!e1.ok) return et(`<span class="algo-arret">Étape 1 — lire les deux aspects : le calcul s’arrête ici. ${esc(e1.manque.join(' ; '))} → à compléter.</span>`);
    out.push(et(`${lienMot(r.adjectif)} <span class="cat-badge">adjectif</span> : ${formule(e1.adj.aspect, e1.adj.cellules)}`));
    out.push(e1.nom ? et(`${lienMot(r.nom)} <span class="cat-badge">nom</span> : ${formule(e1.nom.aspect, [], [], e1.nom.cellules)}`)
      : et('pas de nom : la cellule est remplie par l’article « un »'));
    const e2 = C.etapes[1];
    if (!e2.ok) { out.push(et(`<span class="algo-arret">Étape 2 — cellule ouverte : le calcul s’arrête ici. ${esc(e2.manque.join(' ; '))} → à compléter.</span>`)); return out.join(''); }
    for (const x of C.resultats) {
      if (C.resultats.length > 1) out.push(`<div class="algo-sep">Cellule ${esc(x.cellule)}</div>`);
      out.push(et(`${formule(x.cellule, [x.cellule])} = <span class="cell cell--nom cell-1">${esc(r.nom || 'un')}</span>`));
      out.push(et(esc(x.verbe.texte)));
      out.push(et(`<span class="algo-resultat">Résultat : ${formule(x.fils, [], [(r.nom || 'un').toUpperCase()])}</span>`));
    }
    return out.join('');
  }

  function pourquoiHTML(r) {
    const C = r.calcul;
    if (C.arret) return `<p>On ne peut pas encore le savoir : ${esc(C.etapes[C.arret - 1].manque.join(' ; '))}.</p>`;
    return C.resultats.map(x => {
      const c = x.comparaison, t = C.resultats.length > 1 ? `<b>Cellule ${esc(x.cellule)} :</b> ` : '';
      if (c.statut === 'sans nom') return `<p>${t}Pas de nom à comparer : l’article remplit la cellule.</p>`;
      if (c.statut === 'terme commun') return `<p>${t}Terme commun : ` + c.communs.map(m =>
        `${lienMot(m.terme)} (étage ${m.etageAdj} dans la pyramide de ${esc(r.adjectif)}, étage ${m.etageNom} dans celle de ${esc(r.nom)})`).join(' ; ') + '.</p>';
      if (c.statut === 'pas de terme commun') return `<p>${t}Pas de terme commun : l’adjectif apporte quelque chose de nouveau au nom.</p>`;
      return `<p>${t}À compléter : il manque l’aspect de ${c.manque.map(m => lienMot(m)).join(', ')} pour le savoir.</p>`;
    }).join('');
  }

  function afficher(i) {
    courant = (i + liste.length) % liste.length;
    const r = liste[courant], C = r.calcul;
    $('liste').hidden = true; $('detail').hidden = false;
    $('titre').textContent = libelle(r);
    $('comprehension').innerHTML = C.arret
      ? `<p class="algo-pasdephrase">Pas de phrase : le calcul s’arrête à l’étape ${C.arret}.</p>`
      : C.resultats.map(x => x.phrase.ok ? `<p>${esc(x.phrase.phrase)}</p>`
        : `<p class="algo-pasdephrase">Pas de phrase : il manque ${esc(x.phrase.manque.join(' ; '))}.</p>`).join('');
    $('calcul').innerHTML = calculHTML(r);
    $('pourquoi').innerHTML = pourquoiHTML(r);
    const note = D.store.notes[cle(r)] || {};
    document.querySelectorAll('input[name=avis]').forEach(x => { x.checked = x.value === note.avis; });
    $('commentaire').value = note.commentaire || '';
    $('avis-msg').textContent = note.quand ? `Enregistré le ${note.quand}` : '';
    $('avis-alerte').hidden = !aspectChange(r);
    $('avis-alerte').textContent = 'À revoir : l’aspect a changé depuis cet avis.';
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

  $('avis').addEventListener('submit', async e => {
    e.preventDefault();
    const r = liste[courant], v = (document.querySelector('input[name=avis]:checked') || {}).value || '';
    try {
      const n = await api('/api/note', { cle: cle(r), avis: v, commentaire: $('commentaire').value, aspects: aspectsDe(r) });
      D.store.notes[cle(r)] = n;
      $('avis-msg').textContent = `Enregistré le ${n.quand}`;
      $('avis-alerte').hidden = true;
    } catch (err) { $('avis-msg').textContent = err.code === 401 || err.code === 403 ? 'Il faut le mot de passe (en bas de la page).' : err.message; }
  });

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
