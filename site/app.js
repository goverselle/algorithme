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

  const decisions = s => ((D.store.decisions || {})[cle(s)] || {}).cellules || {};
  const calc = s => window.ALGO.calculer(s.nom, s.adjectif, index, D.formes, D.depart.reglages, decisions(s));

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
    const C = s.calcul; if (!C || !C.e2 || C.e2.adj.absent) return null;
    return { adjectif: C.e2.adj.aspect, nom: C.e2.nom && !C.e2.nom.absent ? C.e2.nom.aspect : '' };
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
        const types = s.calcul ? [...new Set(s.calcul.resultats.map(x => x.type).filter(Boolean))] : [];
        const ty = types.map(t => `<span class="algo-badge algo-badge--type">${esc(t)}</span>`).join('');
        const ac = s.calcul && (s.calcul.arret || s.calcul.resultats.some(r => r.arret) || (s.calcul.e2.nom && s.calcul.e2.nom.absent)) ? '<span class="algo-badge algo-badge--acompleter">à compléter</span>' : '';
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
  // Une étape = un bloc ; les cellules : pointillés (ouverte), plein (remplie)
  const bloc = (n, titre, corps, cls) => `<div class="aspect-group algo-etape-bloc ${cls || ''}"><div class="aspect-num">${n}. ${titre}</div><div class="aspect algo-etape-corps">${corps}</div></div>`;

  // Phrases : ⟦o|…⟧ ouvert (pointillés), ⟦p|…⟧ rempli (plein)
  const lettre = L => L ? ` <span class="${/^[XZ]/.test(L) ? 'var-xz' : 'var-yw'}">${esc(L)}</span>` : '';
  const cadres = t => esc(t)
    .replace(/⟦o:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--libre cell-1" data-tip="cellule ouverte">${w}</span>${lettre(L)}`)
    .replace(/⟦p:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom cell-1" data-tip="cellule remplie">${w}</span>${lettre(L)}`);
  // Étape 6 : sans lettres ; « quelque chose » / « quelqu’un » remplissent la cellule par le plus général
  const cadresRemplis = t => esc(t)
    .replace(/⟦o:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom cell-1" data-tip="${esc(L)} est rempli par « ${w.toLowerCase()} », le plus général possible">${w}</span>`)
    .replace(/⟦p:([^|]*)\|([^⟧]*)⟧/g, (m, L, w) => `<span class="cell cell--nom cell-1" data-tip="${esc(L)} est rempli par le nom">${w}</span>`);
  const grand = t => `<p class="algo-comprehension">${t}</p>`;


  // ------------------------------------------------------------ étape 4 : affichage
  const genreNom = nom => ((D.formes.genres || {})[(nom || '').toLowerCase()]) || 'm';
  const fem = adj => ((D.formes.feminins || {})[adj]) || (/e$/.test(adj) ? adj : /eux$/.test(adj) ? adj.replace(/x$/, 'se') : /f$/.test(adj) ? adj.replace(/f$/, 've') : /(el|en|on)$/.test(adj) ? adj + adj.slice(-1) + 'e' : /er$/.test(adj) ? adj.replace(/er$/, 'ère') : adj + 'e');
  const un = nom => (genreNom(nom) === 'f' ? 'une' : 'un');
  const defini = nom => (/^[aeiouyhéèêâîôû]/i.test(nom) ? 'l’' : genreNom(nom) === 'f' ? 'la ' : 'le ');
  function titre4(r) {
    if (!r.nom) return `« Un ${r.adjectif} » : la cellule est remplie par l’article`;
    const f = genreNom(r.nom) === 'f';
    return `${f ? 'Une' : 'Un'} ${r.nom} peut-${f ? 'elle' : 'il'} être ${f ? fem(r.adjectif) : r.adjectif} ?`;
  }
  // « quelqu'un qui fait » / « elle ne veut rien faire » : construit à partir d'une proposition de l'aspect
  function quiFait(prop, cellule, pronom) {
    let t = (prop || '').trim(), neg = false;
    for (let i = 0; i < 3; i++) { if (/^NEG /.test(t)) { neg = !neg; t = t.slice(4); } }
    const m = t.match(/^(\S+) (?:NEG )?(.*)$/); if (!m || m[1] !== cellule) return null;
    if (/ NEG /.test(' ' + t.split(' ').slice(1, 2).join(' ') + ' ')) neg = !neg;
    const reste = m[2];
    const cles = Object.keys(D.formes.verbes || {}).filter(k => reste === k || reste.startsWith(k + ' ')).sort((a, b) => b.length - a.length);
    if (!cles.length) return null;
    const forme = D.formes.verbes[cles[0]].forme.replace(/ ?\{O\}/, '').trim();
    if (!neg) return 'quelqu’un qui ' + forme;
    const mots = forme.split(' ');
    return `${pronom} ${/^[aeiouyhéèê]/i.test(mots[0]) ? 'n’' : 'ne '}${mots[0]} rien${mots.length > 1 ? ' ' + mots.slice(1).join(' ') : ''}`;
  }
  const propsDe = asp => { const m = (asp || '').match(/^(.*?) (DC|PT) (.*)$/); return m ? [m[1], m[3]] : [asp]; };
  // Mettre le terme commun en évidence dans une formule (même couleur des deux côtés)
  function surligner(html, terme) {
    if (!terme) return html;
    const re = new RegExp('(^|[\\s(>])(' + terme.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '(?:\\s|<[^>]+>)+') + ')(?=[\\s)<]|$)', 'g');
    return html.split(/(<[^>]+>)/).length ? html.replace(re, '$1<span class="algo-commun">$2</span>') : html;
  }

  function etape4HTML(r, x, L) {
    const e4 = x.e4, C = r.calcul, adj = r.adjectif, out = [];
    const terme = e4.communs && e4.communs[0] ? e4.communs[0].terme : null;
    const demande = (() => {               // la proposition de l'adjectif qui porte le terme commun, sinon son conséquent
      const ps = propsDe(C.e2.adj.aspect);
      const p = (terme && ps.find(q => new RegExp('\\b' + terme + '\\b').test(q))) || ps[ps.length - 1];
      return quiFait(p, L, 'il');
    })();
    if (e4.reponse === 'ON NE SAIT PAS') {
      const m = [...new Set(e4.manque || [])];
      out.push(`<p>Il manque : ${m.map(t => `${lienMot(t)} <a class="algo-ajouter" href="https://goverselle.github.io/dictionnaryTBS/#${encodeURIComponent(t)}" target="_blank" rel="noopener">ajouter</a>`).join(', ')}.</p>`);
    } else if (r.nom) {
      out.push(`<p>Ce que ${lienMot(adj)} demande${demande ? ' : ' + esc(demande) : ''}.</p><p>${surligner(formule(C.e2.adj.aspect, [L]), terme)}</p>`);
      const ch = e4.chemin || [], fin = ch[ch.length - 1];
      const pron = genreNom(r.nom) === 'f' ? 'elle' : 'il';
      if (fin && fin.aspect) {
        const parent = fin.terme.replace(' (NOM)', '').toLowerCase();
        const p = propsDe(fin.aspect); const ce = quiFait(p[p.length - 1], fin.cellule || L, pron);
        out.push(`<p>Ce qu’est ${un(r.nom)} ${lienMot(r.nom)} : ${parent === 'chose' ? 'une' : 'un'} ${lienMot(fin.terme, parent)}${ce ? ', donc ' + esc(ce) : ''}.</p>`
          + `<p>Chemin : ${lienMot(r.nom)} → ` + ch.map(h => lienMot(h.terme, h.terme.replace(' (NOM)', '').toLowerCase())).join(' → ') + ` → ${surligner(formule(fin.aspect, [L]), terme)}</p>`);
      } else if (e4.nom && e4.nom.aspect) {
        out.push(`<p>Ce qu’est ${un(r.nom)} ${lienMot(r.nom)} :</p><p>${surligner(formule(e4.nom.aspect, [], [], e4.nom.cellules), terme)}</p>`);
      }
      out.push(e4.reponse === 'OUI'
        ? `<p>Le terme commun <span class="algo-commun">${esc(terme)}</span> indique que, si ${esc(L)} est ${defini(r.nom)}${lienMot(r.nom)}, ${genreNom(r.nom) === 'f' ? 'elle' : 'il'} peut bien être le ${esc(L)} de <span class="algo-commun">${esc(terme)}</span> dans ${lienMot(adj)} : cela coïncide.</p>`
        : `<p>Ils ne se rencontrent pas. ${formule(L, [L])} reste ouvert.</p>`);
    } else out.push(`<p>Pas de nom : l’article remplit la cellule.</p>`);
    if (e4.reponse !== 'OUI') out.push(x.decide
      ? `<p class="algo-decide">Décidé par Lily : il convient. <button class="filter-btn" data-annuler="${esc(L)}">annuler</button></p>`
      : `<button class="btn-pill btn-pill--mint" data-decider="${esc(L)}">Je décide : il convient</button> <span class="algo-msg" id="decider-msg"></span>`);
    if (e4.pAdj) out.push(`<details class="algo-details"><summary>Détails : les étages des deux pyramides</summary>${arbre(e4.pAdj, terme)}${e4.pNom ? arbre(e4.pNom, terme) : ''}</details>`);
    return out.join('');
  }
  function arbre(n, terme) {
    const etat = n.etat && n.etat !== 'ok' ? ` <span class="algo-msg">[${esc(n.etat)}]</span>` : '';
    const nom = n.terme === terme ? `<span class="algo-commun">${lienMot(n.terme)}</span>` : lienMot(n.terme, n.terme);
    return `<ul class="algo-arbre"><li>${n.etage}. ${n.herite ? '<span class="algo-msg">est un</span> ' : ''}${nom}${n.args && n.args.length ? ' (' + esc(n.args.join(', ')) + ')' : ''}${n.aspect && n.etage ? ' ' + formule(n.aspect) : ''}${etat}${(n.enfants || []).map(c => arbre(c, terme)).join('')}</li></ul>`;
  }

  function etapesHTML(r) {
    const C = r.calcul, out = [], NOM = r.nom ? r.nom.toUpperCase() : '';
    out.push(bloc(1, 'La phrase', grand(esc(C.e1.phrase))));
    const A = C.e2.adj, N = C.e2.nom;
    const col = (mot, cat, e, ouvertes, pleines) => `<div class="algo-col">${lienMot(mot)} <span class="cat-badge">${cat}</span><br>`
      + (e.absent ? `<span class="algo-acompleter">à compléter</span> <span class="algo-msg">(${esc(e.absent)})</span>` : formule(e.aspect, ouvertes, [], pleines))
      + (e.herite ? `<div class="algo-herite">${e.herite.aspect ? formule(e.herite.aspect, [], [], (e.herite.cellules || []).filter(c => c !== 'BLOC')) : '<span class="algo-acompleter">à compléter</span>'}`
        + `<br><span class="algo-msg">hérité de ${lienMot(e.herite.de, e.herite.de.replace(' (NOM)', '').toLowerCase())}</span></div>` : '') + '</div>';
    out.push(bloc(2, 'Les deux aspects', `<div class="algo-cote">${N ? col(r.nom, 'nom', N, [], N.cellules || []) : '<div class="algo-col">pas de nom</div>'}${col(r.adjectif, 'adjectif', A, A.cellules || [])}</div>`));
    if (!C.e3.ok) return out.concat(bloc(3, 'Première compréhension', `<span class="algo-arret">Le calcul s’arrête ici : ${esc(C.e3.manque.join(' ; '))}.</span>`, 'algo-stop')).join('');
    const enc = C.e3.enchainement;
    out.push(bloc(3, 'Première compréhension : l’adjectif est en emploi constitutif',
      `<p>Hypothèse : ${esc(r.adjectif)} est en emploi constitutif. C’est lui qui donne l’enchaînement.</p>`
      + (enc.ok ? grand(cadres(enc.texte)) : `<p class="algo-pasdephrase">Pas de phrase : il manque ${esc(enc.manque.join(' ; '))}.</p>`)
      + `<div class="algo-autre"><b>Autre lecture</b> — <span class="algo-msg">à étudier</span></div>`));
    for (const x of C.resultats) {
      const L = x.cellule, e4 = x.e4;
      out.push(bloc(4, esc(titre4(r)) + ' <span class="algo-reponse-titre algo-reponse--' + (e4.reponse === 'OUI' ? 'oui' : e4.reponse === 'NON' ? 'non' : 'nsp') + '">' + esc(e4.reponse) + '</span>',
        etape4HTML(r, x, L), x.arret ? 'algo-stop' : ''));
      if (!x.e5) continue;
      out.push(bloc(5, `On remplace ${esc(L)} par ${esc(x.e5.par)}`, `<p>« <span class="cell cell--libre cell-1">quelqu’un</span>${lettre(L)} » devient « <span class="cell cell--nom cell-1">${esc(x.e5.par)}</span>${lettre(L)} ».`
        + (x.decide ? ' <span class="algo-msg">(décidé par Lily)</span>' : '') + `</p>`));
      const e6 = x.e6;
      out.push(bloc(6, 'L’enchaînement résultant' + (x.type ? ` <span class="algo-type">— ${esc(x.type)}</span>` : ''),
        (e6.enchainement.ok ? grand(cadresRemplis(e6.enchainement.texte)) : `<p class="algo-pasdephrase">Pas de phrase : il manque ${esc(e6.enchainement.manque.join(' ; '))}.</p>`)));
    }
    return out.join('');
  }

  function afficher(i) {
    courant = (i + liste.length) % liste.length;
    const r = liste[courant];
    $('liste').hidden = true; $('detail').hidden = false;
    $('titre').textContent = libelle(r);
    // L'aspect vient du dictionnaire ; s'il diffère de celui attendu, prévenir
    const att = r.attendu && r.attendu.adjectif, lu = r.calcul.e2 && r.calcul.e2.adj.aspect;
    $('alerte-aspect').hidden = !(att && lu && att !== lu);
    $('alerte-aspect').innerHTML = `L’aspect de ${esc(r.adjectif.toUpperCase())} dans le dictionnaire (${esc(lu || '')}) n’est pas celui de la consigne (${esc(att || '')}) : c’est celui du dictionnaire qui est utilisé.`;
    $('etapes').innerHTML = etapesHTML(r);
    if (location.hash.slice(1) !== encodeURIComponent(cle(r))) history.replaceState(null, '', location.search + '#' + encodeURIComponent(cle(r)));
  }

  // « Je décide : il convient » (et annuler)
  $('etapes') && document.addEventListener('click', async e => {
    const b = e.target.closest('[data-decider],[data-annuler]'); if (!b) return;
    const r = liste[courant], L = b.dataset.decider || b.dataset.annuler, oui = !!b.dataset.decider;
    try {
      const j = await api('/api/decision', { cle: cle(r), cellule: L, convient: oui });
      D.store.decisions = D.store.decisions || {}; D.store.decisions[cle(r)] = j;
      r.calcul = calc(r); afficher(courant);
    } catch (err) {
      const m = $('decider-msg'); if (m) m.textContent = err.code === 401 || err.code === 403 ? 'Il faut le mot de passe (en bas de la page).' : err.message;
    }
  });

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
