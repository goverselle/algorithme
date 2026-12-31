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
  const libelle = s => (s.nom ? `${s.nom.replace(/ \(nom\)$/, '')} ${s.adjectif}` : `un ${s.adjectif}`);
  const heure = d => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  const lienMot = (mot, texte) => `<a class="algo-mot" href="${DICO_PAGE}#${encodeURIComponent(mot.toUpperCase())}" target="_blank" rel="noopener">${esc(texte || mot)}</a>`;

  // Connexion propre à l'algorithme : on note la page ouverte pour y revenir après
  document.addEventListener('click', async e => {
    if (e.target.closest('a[href="connexion.html"]')) { try { sessionStorage.setItem('algo-retour', location.hash); } catch (x) { /* rien */ } }
    if (e.target.id === 'se-deconnecter') { try { await api('/api/deconnexion', {}); location.reload(); } catch (x) { e.target.textContent = 'Déconnexion impossible, réessaie'; } }
  });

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
    const out = esc(texte).replace(/\b(DC|PT|NEG|[XYZW])\b|([A-ZÀ-ÖØ-Ý’'-]{2,})/g, (m, v, mot0) => {
      const marque = mot0 ? (mot0.match(/['’]+$/) || [''])[0] : '', mot = mot0 && mot0.slice(0, mot0.length - marque.length);      // LIVRE'' : le nom et sa marque d'exemplaire
      if (mot0) {
        if (!mot) return mot0;
        if ((remplies || []).some(r => r.mot === mot)) { const r = remplies.find(q => q.mot === mot); return `<span class="cell cell--nom ${coul(r.L)}" data-tip="${esc(r.L)} = ${esc(mot.toLowerCase())}">${mot0}</span>`; }
        return commun && mot === commun ? `<span class="algo-commun">${mot0}</span>` : mot0;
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
    const k = courant >= 0 && tous[courant] ? cle(tous[courant]) : null;
    for (const s of liste) s.calcul = calc(s);
    chercherTous();
    if (k) courant = tous.findIndex(s => cle(s) === k);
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
    $('connexion').hidden = D.connectee; $('deconnexion').hidden = !D.connectee;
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

  // Validé à la main par Lily : elle valide un enchaînement précis. S'il change ensuite (dictionnaire ou algorithme), il est à revalider
  const aEnchainement = C => !!C && C.statut === 'réussi' && !!C.lien;
  function validation(s) {
    const n = D.store.notes[cle(s)]; if (!n || n.avis !== 'juste') return null;
    return { quand: n.quand, change: !aEnchainement(s.calcul) || n.enchainement !== s.calcul.precis, avant: n.enchainement };
  }
  function etoile(s) {
    const v = validation(s); if (!v) return '';
    return v.change ? '<span class="algo-etoile algo-etoile--change" title="Validé, mais l’enchaînement a changé depuis">☆ à revalider</span>' : '<span class="algo-etoile" title="Enchaînement validé à la main">★<span class="algo-lu"> validé à la main</span></span>';
  }
  function validerHTML(s) {
    if (!aEnchainement(s.calcul)) return '';
    const v = validation(s), ok = v && !v.change;
    return `<div class="algo-valider"><button id="valider" type="button" class="btn-pill${ok ? ' algo-valider--oui' : ''}" aria-pressed="${!!ok}">${ok ? '★ Validé' : '☆ Valider cet enchaînement'}</button>`
      + `<span id="valider-msg" class="algo-msg">${ok ? `Validé à la main, ${esc(v.quand)}. Cliquer pour annuler.` : v ? `L’enchaînement a changé depuis ta validation. Avant : ${formule(v.avant || '')}` : ''}</span></div>`;
  }
  async function valider() {
    const s = tous[courant], v = validation(s), ok = v && !v.change;
    $('valider').disabled = true;
    try {
      D.store.notes[cle(s)] = await api('/api/note', { cle: cle(s), avis: ok ? '' : 'juste', enchainement: ok ? '' : s.calcul.precis, aspects: aspectsDe(s) });
      if (tous[courant] === s) montrerValidation(s);
    } catch (err) {
      $('valider').disabled = false;
      $('valider-msg').innerHTML = err.code === 401 || err.code === 403 ? 'Pas enregistré : il faut d’abord <a href="connexion.html">se connecter</a>. Tu reviendras à cette page.' : `Pas enregistré : ${esc(err.message)}`;
    }
  }
  function montrerValidation(s) {
    $('titre').innerHTML = esc(libelle(s)) + etoile(s);
    $('validation').innerHTML = validerHTML(s);
    if ($('valider')) $('valider').onclick = valider;
  }

  // ------------------------------------------------------------ écran 1
  // Les étapes de l'algorithme, dans l'ordre : une explication, quelques exemples, et la liste complète sur sa propre page
  const EXEMPLES = 5;
  // Un titre commun au-dessus de plusieurs étapes : 3A, 3B, 3C et 3D posent la même question
  const TITRES_COMMUNS = {
    3: ['Enclenchement par Y : le nom peut-il remplacer Y ?', 'L’adjectif parle d’une chose, Y. On cherche dans le nom le verbe que l’adjectif dit de Y : on la voit (3A), on l’a (3B), ou un autre verbe (3C). Si on ne le trouve pas, le nom ne peut pas remplacer Y. Si l’adjectif dit seulement que Y est, tous les noms conviennent (3D).'],
  };
  const ETAPES = [
    ['X', 'Enclenchement par X', 'Il faut un adjectif d’un certain type et un nom d’un certain type.\nSi l’[adjectif est de type X](#etape=adjectifsX) et si le [nom est de type X](#etape=nomsX), le nom remplit le X de l’adjectif.', '1A'],
    ['Xspec', 'Spécification', 'Si 1A réussit, le nom peut aussi enrichir l’aspect de l’adjectif.\nEn règle générale, un terme très général, comme *faire*, cherche à se spécifier par le contexte. Ici, le contexte est l’aspect du nom : un soldat doit combattre, donc *faire* devient *combattre*.', '1B'],
    ['verbe', 'Enclenchement par nom déverbal du type BLOC', 'Le [nom est tiré d’un verbe](#etape=nomsBloc) (*refus* ← *refuser*). Dans ce cas, on cherche le verbe dont il est dérivé.\nSi ce verbe s’enclenche dans l’aspect de l’adjectif, c’est-à-dire s’il est plus spécifique que le verbe de l’adjectif (par exemple *rendre* → *donner*), alors ce type d’enclenchement fonctionne.', '2A'],
    ['agent', 'Le nom de celui qui fait l’acte', 'Certains noms désignent celui qui fait l’acte d’un verbe : le *témoin* est celui qui *témoigne*. Le nom remplit le X de l’adjectif, comme en 1A, puis on retrouve son verbe.\nSi ce verbe est une façon du verbe de l’adjectif, il prend sa place : *témoigner* est une façon de *faire*, donc *faire* devient *témoigner* (*témoin courageux*).', '2B'],
    ['Yvoir', 'Enclenchement par Y : le quasi-bloc Y ÊTRE (X VOIR Y)', 'Si l’[adjectif est de type Y](#etape=adjectifsY), le nom peut remplir Y, la chose dont parle l’adjectif.\nOn regarde d’abord si le [nom est une chose qu’on peut voir](#etape=nomsVoir). Il hérite alors du quasi-bloc `Y ÊTRE (X VOIR Y)` : le livre existe, donc on le voit.\nSi l’adjectif contient `X VOIR Y`, le nom remplit Y. *beau* : `X VOIR Y DC X AIMER Y` (*livre beau*).\nSi l’adjectif dit de Y un deuxième verbe que des noms du dictionnaire contiennent, il faut le trouver aussi. *tentant* : `X VOIR Y DC X VOULOIR AVOIR Y`. On voit le gâteau et on peut l’avoir (*gâteau tentant*) ; on voit la mer, mais on ne peut pas l’avoir : *mer tentant* échoue. *aimer* n’est dans aucun nom : c’est *beau* qui l’apporte.', '3A'],
    ['Yavoir', 'Enclenchement par Y : le quasi-bloc X AVOIR Y (X POUVOIR FAIRE W)', 'On regarde aussi, même si 3A réussit, si le [nom est une chose qu’on peut avoir](#etape=nomsAvoir) : un livre peut être beau, parce qu’on le voit, et utile, parce qu’on l’a. Les deux étapes peuvent réussir ensemble : *gâteau tentant*, on le voit, donc on veut l’avoir. Il hérite alors du quasi-bloc `X AVOIR Y (X POUVOIR FAIRE W)`, et il précise *faire* : on a un livre, donc on peut le lire ; on a un gâteau, donc on peut le manger.\nL’adjectif contient `X AVOIR Y` : *nécessaire* (*livre nécessaire*).\nL’adjectif dit qu’on se sert de Y. Le nom dit comment : *utile*, `X SE SERVIR DE Y` devient `X LIRE Y`. Si le nom dit aussi ce qu’on obtient, on le précise : `X LIRE Y DC X APPRENDRE W`, donc *avoir* devient *apprendre* (*livre utile*).\nLe verbe du nom mène au verbe de l’adjectif : *délicieux*, qui mange goûte (*gâteau délicieux*).\nLe verbe du nom est dans l’adjectif : *appétissant*, `X VOIR Y DC X VOULOIR MANGER Y` (*gâteau appétissant*, dans 3A et 3B).', '3B'],
    ['Y', 'Enclenchement par Y : les autres verbes', 'Si 3A et 3B échouent, on cherche dans le nom un autre verbe de l’adjectif : un livre est écrit, et *écrire* est une façon de *faire*.\nCe par quoi il faut passer pour avoir quelque chose, on peut l’atteindre. *prix* : `X VOULOIR AVOIR Y DC X DEVOIR PAYER W` ; *atteindre* : `X AVANCER VERS Y DC X AVOIR Y`. Un prix s’atteint donc avec effort (*haut*) ou sans effort (*bas*).\nCertains verbes acceptent n’importe quel Y : on peut vouloir *savoir* quelque chose sur tout. Le nom remplit alors Y sans condition (*objet curieux*).', '3C'],
    ['Yetre', 'Enclenchement par Y : être seul', 'Dire un nom présuppose que ce qu’il nomme **est** : si on l’a dit, c’est qu’il existe. **Tous** les noms héritent donc du quasi-bloc `Y ÊTRE (X DIRE Y)`, sous la forme de l’aspect `Y ÊTRE DC X DIRE Y`.\nSi l’adjectif dit seulement que Y est, n’importe quel nom remplit donc Y. *nouveau* : `PERF (Y\' ÊTRE) PT Y\'\' ÊTRE`, où Y\' et Y\'\' sont deux exemplaires du même type (*décision nouvelle*).\nSi l’adjectif dit quelque chose de plus spécifique (`X VOIR Y`, `X AVOIR Y`, `X FAIRE Y`), *être* ne suffit pas : cette sélection doit être satisfaite, en 3A, 3B ou 3C.', '3D'],
    ['xverbe', 'L’adjectif parle de celui qui fait l’acte', 'Le nom est tiré d’un verbe, mais l’adjectif ne parle que d’un être, X. Dans *décision prudente*, celui qui prend la décision est prudent : le X de l’adjectif est le X du verbe. De même, dans *choix anxieux*, c’est celui qui choisit qui est anxieux.', '4'],
    ['echoue', 'Calcul de sens échoué', 'L’algorithme n’a pas pu trouver le sens du syntagme. La raison est écrite sous chacun : le nom ne peut pas prendre la place, on ne retrouve pas dans le nom le verbe de l’adjectif, ou il manque une information dans le dictionnaire.\nIls sont rangés du plus probable au moins probable, selon leur fréquence dans les livres français.\nLe chiffre dit combien de fois on rencontre **les deux mots ensemble**, côte à côte, par milliard de mots (Google Books, 1980-2019) : au singulier ou au pluriel, et avec l’adjectif après le nom ou avant, quand il peut l’être.', '5']];
  const echecVerbe = C => (C.statut === "pas d'enclenchement" && (C.essais || []).find(e => e.acte)) || null;
  // Pourquoi le sens n'est pas trouvé ; null s'il l'est
  const raisonEchec = C => (C.statut === 'à compléter' ? 'completer' : C.statut !== 'réussi' ? (echecVerbe(C) ? 'verbe' : 'place') : !C.lien ? 'lien' : null);
  const parQuasiBloc = h => (h.de === 'AVOIR' ? 'Yavoir' : 'Yvoir');
  const etapeDe = C => (raisonEchec(C) ? 'echoue' : C.acte ? 'verbe' : C.duVerbe ? 'xverbe' : /^[XZ]/.test(C.par) ? (C.specification ? (C.specification.segment === 'agent' ? 'agent' : 'Xspec') : 'X') : C.presuppose ? 'Yetre' : C.herite ? parQuasiBloc(C.herite) : 'Y');
  // Un syntagme peut être dans deux étapes : 3A (VOIR) et 3B (AVOIR) ne s'excluent pas
  const etapesDe = C => (C.aussi && !raisonEchec(C) ? [etapeDe(C), parQuasiBloc(C.aussi)] : [etapeDe(C)]);

  // Tous les syntagmes : ceux du site, puis ceux que l'algorithme trouve dans le dictionnaire (chaque nom avec chaque adjectif).
  let tous = [];
  function chercherTous() {
    const vus = new Set(liste.map(cle)), mots = c => dico.filter(e => ((e.signification || {}).interne || []).some(x => x.categorie === c)).map(e => e.headword.toLowerCase());
    const noms = mots('nom'), rang = [...new Set(liste.map(s => s.adjectif))], r = a => (rang.indexOf(a) + 1 || 1000);
    const adjs = mots('adjectif').sort((a, b) => r(a) - r(b) || a.localeCompare(b, 'fr')), plus = [];
    for (const adjectif of adjs) for (const nom of noms) {
      const s = { nom, adjectif, info: {} };
      if (nom === adjectif || vus.has(cle(s))) continue;
      s.calcul = calc(s);
      plus.push(s);
    }
    tous = [...liste, ...plus];
  }
  // « X = celui qui répond » (ou « le X de MOURIR » si le dictionnaire n'a pas les formes du verbe)
  const quiEst = s => { const q = window.quiEstX(s.calcul, DICO); return `<p class="algo-msg">${formule(q.lettre, [], [], [q.lettre])} = ${esc(q.texte)} : c’est lui qui est ${esc(s.adjectif)}.</p>`; };
  const phraseDe = s => window.phrase(s.calcul.precis, s.nom, s.calcul.par, DICO, DICO[s.adjectif.toUpperCase()].aspect, s.calcul.accompli, window.quiEstX(s.calcul, DICO));
  // Fréquence dans les livres français (donnees/frequences.json, outils/frequences.py) ; sert seulement à ranger les échecs
  const frequence = s => ((D && D.frequences) || {})[cle(s).toLowerCase()];
  // Seule compte la rencontre des deux mots ; à égalité (0 : Ngram ignore ce qui paraît moins de 40 fois), l'ordre alphabétique
  function parFrequence(ids) {
    const f = i => { const x = frequence(tous[i]); return x === undefined ? -1 : x; };
    return ids.sort((a, b) => f(b) - f(a) || libelle(tous[a]).localeCompare(libelle(tous[b]), 'fr'));
  }
  const FREQUENCES = [['Courants', f => f >= 10, '10 fois ou plus par milliard de mots.'], ['Rares', f => f > 0 && f < 10, 'Moins de 10 fois par milliard de mots.'],
    ['Presque jamais rencontrés', f => f === 0, '0 : les deux mots ne se rencontrent pas ensemble, ou trop rarement pour être comptés. Ils sont rangés par ordre alphabétique.'], ['Pas encore mesurés', f => f === undefined, '']];
  const chiffre = s => { const f = frequence(s); return f ? `<span class="algo-freq">${f < 0.1 ? '&lt; 0,1' : f.toLocaleString('fr-FR', { maximumFractionDigits: f < 10 ? 1 : 0 })} par milliard</span>` : ''; };
  const deEtape = k => { const ids = tous.map((s, i) => i).filter(i => etapesDe(tous[i].calcul || {}).includes(k)); return k === 'echoue' ? parFrequence(ids) : ids; };

  // Les exemples : d'abord ceux de la liste de Lily, puis des adjectifs et des noms différents
  function exemples(ids) {
    const vus = {}, rang = i => {
      const s = tous[i];
      if (i < liste.length && s.calcul.statut === 'réussi') return 0;
      return 100 + 10 * (vus['a ' + s.adjectif] || 0) + (vus['n ' + s.nom] || 0) + (/\(/.test(s.nom) ? 1000 : 0);
    };
    const reste = [...ids], choisis = [];
    while (reste.length && choisis.length < EXEMPLES) {
      const i = reste.reduce((m, x) => (rang(x) < rang(m) ? x : m));
      choisis.push(i); reste.splice(reste.indexOf(i), 1);
      for (const k of ['a ' + tous[i].adjectif, 'n ' + tous[i].nom]) vus[k] = (vus[k] || 0) + 1;
    }
    return choisis;
  }

  // Le résultat du calcul, visible dès la liste : l'enchaînement en français, et l'aspect auquel il est associé
  function resultatListe(s) {
    const C = s.calcul || {};
    if (echecVerbe(C)) return `<p class="algo-msg">${esc(Maj(echecVerbe(C).raison))}.</p>`;
    if (C.statut === 'à compléter') return `<p class="algo-msg">Il manque : ${esc((C.manque || []).join(' ; '))}.</p>`;
    if (C.statut !== 'réussi' || !C.lien) return C.essais ? `<p class="algo-msg">${esc(Maj(C.essais[C.essais.length - 1].raison))}.</p>` : '';
    const p = phraseDe(s), parX = /^(X|agent)/.test(etapeDe(C)), M = s.nom.toUpperCase();
    // Étape 1 : l'aspect garde sa lettre, et on dit à côté quel nom la remplace : « X AVOIR PEUR DE Y PT X FAIRE Y   X = homme »
    const aspect = parX ? formule(C.precis.split(M).join(C.par), [], [], [C.par]) : formule(C.precis, [], [{ mot: M, L: C.par }]);
    const remplace = parX ? `<span class="algo-remplace">${esc(C.par)} = ${esc(s.nom)}</span>` : '';
    return `${p.ok ? `<div class="algo-liste-resultat">${cadres(p.texte)}</div>` : ''}<div class="algo-liste-aspect">${aspect}${remplace}</div>${C.duVerbe ? quiEst(s) : ''}`;
  }

  function ligne(i) {
    const s = tous[i], C = s.calcul || {}, note = D.store.notes[cle(s)];
    let b = C.statut !== 'réussi' ? '' : (C.lien ? '' : '<span class="algo-badge">lien non trouvé</span>')
      + (C.lien && C.specification ? `<span class="algo-badge algo-badge--spec">spécification ${esc(C.specification.de)} → ${esc(C.specification.en)}</span>` : '');
    if (note && note.avis && note.avis !== 'juste') b += `<span class="algo-badge algo-badge--${note.avis === 'juste' ? 'juste' : note.avis === 'faux' ? 'faux' : 'revoir'}">${esc(note.avis)}</span>`;
    b += etoile(s);
    if (note && note.avis && note.avis !== 'juste' && aspectChange(s)) b += '<span class="algo-badge algo-badge--acompleter">à revoir : l’aspect a changé</span>';
    return `<li><a href="#${encodeURIComponent(cle(s))}" data-i="${i}">${esc(libelle(s))}</a>${etapesDe(C).includes('echoue') ? chiffre(s) : ''}${b}${resultatListe(s)}</li>`;
  }

  let etape = null;                         // null : la page principale ; sinon la page d'une étape
  const ouvertes = new Set();               // les étapes dépliées par le lecteur ; au départ, toutes sont repliées
  // Dans une note : *mot* en italique (le mot dont on parle, en minuscules), `X VOIR Y` en formule, [texte](#adresse) en lien
  const minuscule = v => `<em>${esc(v.replace(/[A-ZÀ-Ý]{2,}/g, m => m.toLowerCase()))}</em>`;
  const noteHtml = n => n.split('`').map((x, i) => (i % 2 ? formule(x) : noteTexte(x))).join('');
  const noteTexte = n => esc(n).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/\*([^*]+)\*/g, '<em>$1</em>').replace(/\[([^\]]+)\]\((#[\w=]+)\)/g, '<a href="$2">$1</a>');
  // Les adjectifs qui ont un X, ou un Y, en pointillé (lus dans le dictionnaire), rangés selon l'ordre de leurs places
  const TYPES_Y = [['Y seulement', c => c.join() === 'Y'], ['X en priorité, puis Y', c => /^[XZ]/.test(c[0]) && c.includes('Y')]];
  const TYPES_X = [['X seulement', c => c.join() === 'X'], ['X en priorité, puis une autre place', c => c[0] === 'X' && c.length > 1], ['Z, un être aussi', c => c[0] === 'Z']];
  function pageAdjectifs(q, L, types, note) {
    const adjs = dico.filter(e => ((e.signification || {}).interne || []).some(x => x.categorie === 'adjectif')).map(e => e.headword)
      .filter(a => DICO[a] && DICO[a].aspect && (DICO[a].cellules || []).length && a.toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b, 'fr'));
    const groupes = types.map(([nomT, dans]) => [nomT, adjs.filter(a => dans(DICO[a].cellules))]).filter(g => g[1].length);
    return `<div class="algo-groupe"><div class="section-title">Adjectifs de type ${L}</div><p class="algo-explication">${note}</p>`
      + groupes.map(([nomT, g]) => `<details class="algo-pli"${q ? ' open' : ''}><summary class="algo-chemin">${nomT} (${g.length})</summary><ul>${g.map(a => `<li>${lienMot(a, a.toLowerCase())}<div class="algo-liste-aspect">${formule(DICO[a].aspect, DICO[a].cellules)}</div></li>`).join('')}</ul></details>`).join('')
      + (groupes.length ? '' : '<p class="algo-msg">Aucun adjectif ne correspond à la recherche.</p>') + '</div>';
  }
  const PAGES = {
    adjectifsX: q => pageAdjectifs(q, 'X', TYPES_X, 'Ces adjectifs ont un X en pointillé : ils attendent d’abord un être, que le nom vient remplir.'),
    adjectifsY: q => pageAdjectifs(q, 'Y', TYPES_Y, 'Ces adjectifs ont un Y en pointillé : ils attendent une chose, que le nom vient remplir. Si X est prioritaire, le nom ne remplit Y que s’il n’est pas un être.'),
    nomsX: q => pageNomsX(q),
    nomsBloc: q => pageNomsBloc(q),
    nomsVoir: q => pageNomsVoir(q),
    nomsAvoir: q => pageNomsAvoir(q),
    notes: () => pageNotes() };
  // Les notes (notes.js), avec les classes de la page « Règles » du dictionnaire ; les exemples sont calculés ici
  function pageNotes() {
    const exemple = ([n, a]) => { const i = tous.findIndex(s => s.nom === n && s.adjectif === a); return i < 0 ? '' : `<ul class="algo-note-exemple">${ligne(i)}</ul>`; };
    return `<div class="regles"><h2 class="headword">Notes</h2>${(window.NOTES || []).map(n => `<details class="regle-note"><summary>${noteHtml(n.titre)}</summary>`
      + n.texte.map(t => (t.exemple ? exemple(t.exemple) : `<p>${noteHtml(t)}</p>`)).join('') + '</details>').join('')}</div>`;
  }
  // Les noms dont la cellule est X : des êtres
  function pageNomsX(q) {
    const noms = dico.filter(e => ((e.signification || {}).interne || []).some(x => x.categorie === 'nom')).map(e => ({ mot: e.headword, e: (DICO[e.headword] || {}).commeNom || DICO[e.headword] }))
      .filter(n => n.e && n.e.aspect && /^[XZ]/.test((n.e.cellules || [])[0] || '') && n.mot.toLowerCase().includes(q)).sort((a, b) => a.mot.localeCompare(b.mot, 'fr'));
    const groupes = [['Noms de type X', noms, '']].filter(g => g[1].length);
    return `<div class="algo-groupe"><div class="section-title">Noms de type X</div><p class="algo-explication">Ces noms désignent un être : leur X est rempli, et ils remplissent le X de l’adjectif.</p>`
      + groupes.map(([nomT, g, note]) => `<details class="algo-pli"${q ? ' open' : ''}><summary class="algo-chemin">${nomT} (${g.length})</summary>${note ? `<p class="algo-msg">${note}</p>` : ''}<ul>${g.map(n => `<li>${lienMot(n.mot, n.mot.toLowerCase())}<div class="algo-liste-aspect">${formule(n.e.aspect, [], [], n.e.cellules)}</div></li>`).join('')}</ul></details>`).join('')
      + (groupes.length ? '' : '<p class="algo-msg">Aucun nom ne correspond à la recherche.</p>') + '</div>';
  }
  // Les noms qui héritent du quasi-bloc de ÊTRE : Y ÊTRE (X VOIR Y)
  function pageNomsVoir(q) {
    const noms = dico.filter(e => (e.herite_quasibloc || {}).de === 'ÊTRE' && ((e.signification || {}).interne || []).some(x => x.categorie === 'nom'))
      .map(e => ({ mot: e.headword, e: { ...DICO[e.headword], ...((DICO[e.headword] || {}).commeNom || {}) } }))
      .filter(n => n.mot.toLowerCase().includes(q)).sort((a, b) => a.mot.localeCompare(b.mot, 'fr'));
    return `<div class="algo-groupe"><div class="section-title">Noms de choses qu’on peut voir (${noms.length})</div><p class="algo-explication">Ces noms héritent du quasi-bloc ${formule('Y ÊTRE (X VOIR Y)', [])} : la chose existe, donc on la voit ; elle existe, pourtant on ne la voit pas.</p>`
      + (noms.length ? `<ul>${noms.map(n => `<li>${lienMot(n.mot, n.mot.toLowerCase())}<div class="algo-liste-aspect">${formule(n.e.aspect || '', [])}</div></li>`).join('')}</ul>` : '<p class="algo-msg">Aucun nom ne correspond à la recherche.</p>') + '</div>';
  }
  // Les noms qui héritent du quasi-bloc de AVOIR et le précisent : X AVOIR Y (X POUVOIR LIRE Y)
  function pageNomsAvoir(q) {
    const noms = dico.filter(e => (e.herite_precise || []).some(h => h.de === 'AVOIR') && ((e.signification || {}).interne || []).some(x => x.categorie === 'nom') && e.headword.toLowerCase().includes(q))
      .sort((a, b) => a.headword.localeCompare(b.headword, 'fr'));
    const ligneNom = e => { const h = e.herite_precise.find(x => x.de === 'AVOIR'); return `<li>${lienMot(e.headword, e.headword.toLowerCase())}${h.precise ? ` <span class="algo-remplace">${minuscule('FAIRE')} → ${minuscule(h.precise)}</span>` : ''}<div class="algo-liste-aspect">${formule(h.quasibloc || h.general, [])}</div></li>`; };
    return `<div class="algo-groupe"><div class="section-title">Noms de choses qu’on peut avoir (${noms.length})</div><p class="algo-explication">Ces noms héritent du quasi-bloc ${formule('X AVOIR Y (X POUVOIR FAIRE W)', [])}. Chacun peut préciser ce qu’on fait de la chose.</p>`
      + (noms.length ? `<ul>${noms.map(ligneNom).join('')}</ul>` : '<p class="algo-msg">Aucun nom ne correspond à la recherche.</p>') + '</div>';
  }
  // Les noms de type BLOC, avec le verbe dont ils sont tirés (nom_de) et ce dont ce verbe est une façon (est_un)
  function pageNomsBloc(q) {
    const noms = dico.filter(e => ((e.signification || {}).interne || []).some(x => x.categorie === 'nom')).map(e => ({ mot: e.headword, e: { ...DICO[e.headword], ...((DICO[e.headword] || {}).commeNom || {}) } }))
      .filter(n => n.e.bloc && `${n.mot} ${n.e.nomDe || ''}`.toLowerCase().includes(q)).sort((a, b) => a.mot.localeCompare(b.mot, 'fr'));
    const genre = n => { const v = DICO[n.e.nomDe.toUpperCase()]; return v && v.estUn ? ` <span class="algo-remplace">façon de ${minuscule(v.estUn)}</span>` : ''; };
    const groupes = [['Noms déverbaux', noms.filter(n => n.e.nomDe), ''], ['BLOC, mais sans verbe indiqué', noms.filter(n => !n.e.nomDe), 'Le dictionnaire ne dit pas de quel verbe ils sont tirés : le calcul ne peut pas se faire.']].filter(g => g[1].length);
    return `<div class="algo-groupe"><div class="section-title">Noms déverbaux du type BLOC</div><p class="algo-explication">Ces noms sont tirés d’un verbe et désignent toute la situation. C’est leur verbe qu’on cherche à enclencher dans l’aspect de l’adjectif.</p>`
      + groupes.map(([nomT, g, note]) => `<details class="algo-pli"${q ? ' open' : ''}><summary class="algo-chemin">${nomT} (${g.length})</summary>${note ? `<p class="algo-msg">${note}</p>` : ''}<ul>${g.map(n => `<li>${lienMot(n.mot, n.mot.toLowerCase())}${n.e.nomDe ? ` ← ${lienMot(n.e.nomDe, n.e.nomDe.toLowerCase())}${genre(n)}` : ''}<div class="algo-liste-aspect">${formule(n.e.aspect || '', [])}</div></li>`).join('')}</ul></details>`).join('')
      + (groupes.length ? '' : '<p class="algo-msg">Aucun nom ne correspond à la recherche.</p>') + '</div>';
  }
  function afficherListe() {
    const q = $('recherche').value.trim().toLowerCase(), filtre = ids => (q ? ids.filter(i => libelle(tous[i]).toLowerCase().includes(q)) : ids);
    const seule = ETAPES.findIndex(e => e[0] === etape);
    $('retour-liste').hidden = !etape; $('bloc-ajout').hidden = !!etape; document.querySelector('.algo-recherche').hidden = !etape || etape === 'notes';
    if (PAGES[etape]) { $('groupes').innerHTML = PAGES[etape](q); return; }
    const titre = (n, t) => `<div class="section-title">${n}. ${esc(t)}</div>`;
    let html = '';
    if (seule >= 0) {                       // la liste complète, par adjectif
      const [k, t, note, n] = ETAPES[seule], ids = filtre(deEtape(k)), adjs = [...new Set(ids.map(i => tous[i].adjectif))].sort((a, b) => a.localeCompare(b, 'fr'));
      html = `<div class="algo-groupe">${titre(n, t)}<p class="algo-explication">${noteHtml(note)}</p><p class="algo-msg">${ids.length} syntagme${ids.length > 1 ? 's' : ''}, calculés avec les mots du dictionnaire.</p>`
        + (k === 'echoue'
          ? FREQUENCES.map(([nomF, dans, seuil]) => { const g = ids.filter(i => dans(frequence(tous[i]))); return g.length ? `<h3 class="algo-chemin">${nomF} (${g.length})</h3>${seuil ? `<p class="algo-msg">${seuil}</p>` : ''}<ul>${g.map(ligne).join('')}</ul>` : ''; }).join('')
          : adjs.map(a => `<h3 class="algo-chemin">${esc(Maj(a))}</h3><ul>${ids.filter(i => tous[i].adjectif === a).map(ligne).join('')}</ul>`).join('')) + '</div>';
      if (q && !ids.length) html += '<p class="algo-msg">Aucun syntagme ne correspond à la recherche.</p>';
    } else {
      let groupe = null;
      html = ETAPES.map(([k, t, note, n]) => {
        const tousK = deEtape(k), ids = filtre(tousK); if (!ids.length) return '';
        const g = n[0], commun = TITRES_COMMUNS[g], tete = commun && g !== groupe ? `<div class="algo-titre-groupe"><h2>${g}. ${esc(commun[0])}</h2><p class="algo-explication">${noteHtml(commun[1])}</p></div>` : ''; groupe = g;
        const ex = q ? ids : k === 'echoue' ? ids.slice(0, EXEMPLES) : exemples(ids);
        return tete + `<details class="algo-groupe algo-etape-pli${commun ? ' algo-sous-etape' : ''}" data-etape="${k}"${q || ouvertes.has(k) ? ' open' : ''}><summary>${titre(n, t)}</summary><p class="algo-explication">${noteHtml(note)}</p><ul>${ex.map(ligne).join('')}</ul>`
          + (ids.length > ex.length ? `<p class="algo-suite"><a href="#etape=${k}">Voir la liste complète (${ids.length} syntagmes) →</a></p>` : '') + '</details>';
      }).join('') || '<p class="algo-msg">Aucun syntagme ne correspond à la recherche.</p>';
    }
    $('groupes').innerHTML = html;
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

  // Tous les quasi-blocs d'un mot : les siens, puis ceux qu'il hérite (ÊTRE : Y ÊTRE (X VOIR Y) ; AVOIR : X AVOIR Y (X POUVOIR FAIRE W), précisé ou non)
  // L'aspect que tous les noms héritent : dire Y présuppose que Y est. Y ÊTRE (X DIRE Y) → Y ÊTRE DC X DIRE Y
  const presupposeHTML = () => Object.entries(DICO).filter(([, x]) => x.presuppose).map(([v, x]) => `<br>${formule(x.presuppose.replace(/\*/g, '').replace(/ \((.*)\)$/, ' DC $1'), [], [], ['Y'])} <span class="algo-msg">hérité de <em>${lienMot(v, v.toLowerCase())}</em>, comme tous les noms</span>`).join('');
  function quasiBlocsHTML(e) {
    const net = q => q.replace(/\*/g, ''), de = v => `hérité de <em>${lienMot(v, v.toLowerCase())}</em>`, l = e.quasiBlocs.map(q => [formule(net(q)), '']);
    const p = e.heriteDe && DICO[e.heriteDe], q = p && p.quasiBlocs.find(x => /^\*([YW])\* .*\*\1\*\)$/.test(x));
    if (q) l.push([formule(net(q), [], [], ['Y']), de(e.heriteDe)]);
    for (const h of e.heritePrecise) l.push([formule(net(h.propre || h.general), [], [], ['Y']), de(h.de) + (h.propre ? `, précise ${formule(net(h.general))}` : '')]);
    return `<div class="algo-qb"><p class="algo-msg">quasi-blocs : ${l.length ? '' : 'aucun'}</p>${l.length ? `<ul>${l.map(([f, o]) => `<li>${f}${o ? ` <span class="algo-msg">${o}</span>` : ''}</li>`).join('')}</ul>` : ''}</div>`;
  }

  function etapesHTML(s) {
    const C = s.calcul, nm = s.nom, adj = s.adjectif, eN0 = DICO[nm.toUpperCase()], eN = eN0 && eN0.commeNom ? { ...eN0, ...eN0.commeNom } : eN0, eA = DICO[adj.toUpperCase()], out = [];
    // 1. Les deux aspects, lus dans le dictionnaire
    const colNom = `<div class="algo-col">${lienMot(nm)} <span class="cat-badge">nom</span><br>`
      + (!eN ? `${AC} <span class="algo-msg">(pas dans le dictionnaire)</span>`
        : champ(eN.aspect, a => formule(a, [], [], eN.cellules || [])) + (eN.autres || []).map(a => `<br>${formule(a, [], [], eN.cellules || [])}`).join('') + presupposeHTML()
          + `<p class="algo-msg">${eN.bloc ? `cellule : BLOC · nom de : ${champ(eN.nomDe, v => lienMot(v, v.toLowerCase()))}` : eN.nomDe ? `nom de : ${lienMot(eN.nomDe, eN.nomDe.toLowerCase())}` : `cellule : ${champ(eN.cellules, c => esc(c.join(', ')))}`} · ${eN.parents.length && !eN.estUn ? `hérite de : ${eN.parents.map(p => lienMot(p, p.toLowerCase())).join(', ')}` : `est un : ${champ(eN.estUn, x => lienMot(x, x.toLowerCase()))}`}</p>` + quasiBlocsHTML(eN)) + '</div>';
    const colAdj = `<div class="algo-col">${lienMot(adj)} <span class="cat-badge">adjectif</span><br>`
      + (!eA ? `${AC} <span class="algo-msg">(pas dans le dictionnaire)</span>`
        : champ(eA.aspect, a => formule(a, eA.cellules || []))
          + `<p class="algo-msg">ordre des cellules : ${champ(eA.cellules, c => esc(c.join(' puis ')))}</p>` + quasiBlocsHTML(eA)) + '</div>';
    out.push(section(1, 'Les deux aspects'));
    out.push(`<div class="aspect-group"><div class="aspect algo-etape-corps"><div class="algo-cote">${colNom}${colAdj}</div></div></div>`);

    // 2. Enclenchement
    out.push(section(2, 'Enclenchement', (C.essais || []).length ? '<button class="filter-btn" id="tout-deplier">Tout déplier</button>' : ''));
    for (const e of C.essais || [])
      out.push(pli(`${e.duVerbe ? `Enclenchement par le X du verbe (${esc(e.duVerbe)})` : e.acte ? `Enclenchement par nom déverbal (${esc(e.cellule)})` : `Enclenchement par ${formule(e.cellule, [e.cellule])}`} — ${e.ok && !e.lien ? '<span class="algo-acompleter">accepté, lien non trouvé</span>' : e.ok ? '<span class="algo-ok">réussi</span>' : '<span class="algo-ko">échoué</span>'}`, `<li>${esc(Maj(e.raison))}.</li>`));
    if (C.statut === 'à compléter') out.push(`<p><b>À compléter.</b> Il manque : ${(C.manque || []).map(motOuTexte).join(' ; ')}.</p>`);
    if (C.statut === "pas d'enclenchement") out.push('<p><b>Pas d’enclenchement.</b></p>');
    if (C.statut !== 'réussi') return out.join('');

    // 3. Spécification
    out.push(section(3, 'Spécification'));
    const sp = C.specification;
    if (sp && sp.segment === 'nom') {
      out.push(pli(`${esc(sp.de)} → ${esc(sp.en)}, le verbe du nom`, `<li>${esc(Maj(C.essais[C.essais.length - 1].raison))}.</li>`, true));
    } else if (sp && sp.segment === 'agent') {
      out.push(pli(`${esc(sp.de)} → ${esc(sp.en)}, le verbe du nom`, `<li>${lienMot(nm)} est le nom de celui qui fait l’acte de ${lienMot(sp.en, sp.en.toLowerCase())}, une façon de ${minuscule(sp.de)}.</li>`, true));
    } else if (sp) {
      const m = eN.aspect.match(/^(.*?) (DC|PT) (.*)$/);
      const seg = (t, on) => `<span class="${on ? 'algo-seg' : ''}">${formule(t, [], [], [], sp.en)}</span>`;
      const nomLigne = m ? `${seg(m[1], sp.segment === 'A')} <span class="conn">${m[2]}</span> ${seg(m[3], sp.segment === 'B')}` : formule(eN.aspect);
      out.push(pli(`${esc(sp.de)} → ${esc(sp.en)}, trouvé dans le ${esc(sp.segment)} du nom`,
        `<li><div class="algo-lien algo-lien--fleche"><div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(nm)}</span>${nomLigne}</div>`
        + `<svg class="algo-lien-trait" aria-hidden="true"></svg>`
        + `<div class="algo-lien-ligne"><span class="algo-lien-mot">${esc(adj)}</span>${formule(eA.aspect, [], [], [], sp.de)}</div></div></li>`, true));
    } else out.push('<p>Pas de spécification.</p>');
    if (C.obtenu) out.push(pli(`${esc(C.obtenu.de)} → ${esc(C.obtenu.en)}, ce qu’on obtient`, `<li>${lienMot(nm)} dit aussi : ${formule(C.obtenu.aspect, [])}.</li>`, true));

    // 4. Le résultat : d'abord le général, puis le précis s'il est différent
    out.push(section(4, 'Le résultat'));
    const NOM = nm.toUpperCase(), lignes = [[sp ? `Avec ${sp.de}` : 'Général', C.general]];
    if (C.precis !== C.general) lignes.push([sp ? `Avec ${sp.en}` : 'Précis', C.precis]);
    for (const [titre, aspect] of lignes) {
      if (lignes.length > 1) out.push(`<div class="algo-par">${esc(titre)}</div>`);
      out.push(`<div class="algo-sous">${formule(aspect, [], [{ mot: NOM, L: C.par }])}</div>`);
      if (C.duVerbe) out.push(quiEst(s));
      const p = window.phrase(aspect, nm, C.par, DICO, eA.aspect, C.accompli, window.quiEstX(C, DICO));
      out.push(p.ok ? grand(cadres(p.texte)) : `<p class="algo-pasdephrase">Phrase à compléter : il manque ${p.manque.map(motOuTexte).join(' ; ')}.</p>`);
      const ouvertes = new Map([...((p.ok && p.texte) || '').matchAll(/⟦o:([^|]*)\|([^⟧]*)⟧/g)].reverse().filter(m => !(C.duVerbe && m[1] === C.duVerbe.cellule)).map(m => [m[1], m[2]]));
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
    courant = i;
    const r = tous[courant];
    r.calcul = calc(r);                     // le calcul est refait en entier à chaque ouverture
    $('liste').hidden = true; $('detail').hidden = false;
    $('alerte-aspect').hidden = true;
    $('etapes').innerHTML = etapesHTML(r) + '<div id="validation"></div>';
    montrerValidation(r);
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
    $('detail').hidden = true; $('liste').hidden = false; courant = -1;
    history.replaceState(null, '', location.pathname + location.search + (etape ? '#etape=' + etape : ''));
    afficherListe();
  }
  // Précédent, suivant : dans la même étape
  function voisin(pas) {
    const ids = deEtape(etapeDe(tous[courant].calcul));
    ouvrir(ids[(ids.indexOf(courant) + pas + ids.length) % ids.length]);
  }
  // L'adresse dit quelle page montrer : #etape=verbe, #refus+courageux, ou rien (page principale)
  function selonAdresse() {
    const h = decodeURIComponent(location.hash.slice(1)), m = h.match(/^etape=(.+)$/), i = m ? -1 : tous.findIndex(s => cle(s) === h);
    if (i >= 0) return ouvrir(i);
    const k = m && (/^(echec|recale|sanslien|completer)$/.test(m[1]) ? 'echoue' : m[1]);          // anciennes adresses
    etape = k && (PAGES[k] || ETAPES.some(e => e[0] === k)) ? k : null;
    $('recherche').value = '';
    fermer(); $('content').scrollTop = 0; window.scrollTo(0, 0);
  }

  // ------------------------------------------------------------ chercher un syntagme : ce qu'on tape propose des syntagmes, un choix ouvre le calcul
  const PROPOSITIONS = 8;
  const simple = t => t.toLowerCase().replace(/œ/g, 'oe').replace(/[’']/g, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const morceaux = t => simple(t).split(/[^a-z]+/).filter(Boolean);
  // « erreur habituelle », « décisions prudentes » : le dictionnaire écrit l'adjectif au masculin singulier
  const masculins = m => [m, m.replace(/s$/, '')].flatMap(t => [t, t.replace(/e$/, ''), t.replace(/([lnts])\1e$/, '$1'), t.replace(/euse$/, 'eux'), t.replace(/ve$/, 'f'), t.replace(/elle$/, 'eau'), t.replace(/che$/, 'c'), t.replace(/gue$/, 'g')]);
  function chercherSyntagmes(texte) {
    const tousMots = morceaux(texte), sans = tousMots.filter(m => !/^(un|une|des|le|la|les|l|d)$/.test(m)), q = sans.length ? sans : tousMots;
    if (!q.length) return [];
    const formes = q.map(masculins), trouves = [];
    tous.forEach((s, i) => {
      const mots = morceaux(libelle(s)); let rang = 0;
      for (let k = 0; k < q.length; k++) {
        if (formes[k].some(f => mots.includes(f))) continue;         // le mot entier
        if (!mots.some(m => m.startsWith(q[k]))) return;              // ou son début
        rang++;
      }
      trouves.push({ i, rang, ordre: formes[0].some(f => mots[0].startsWith(f)) ? 0 : 1, echec: raisonEchec(s.calcul || {}) ? 1 : 0, f: frequence(s) || 0 });
    });
    return trouves.sort((a, b) => a.rang - b.rang || a.ordre - b.ordre || a.echec - b.echec || b.f - a.f || a.i - b.i).slice(0, PROPOSITIONS).map(x => x.i);
  }
  // Résolu (✓ et le numéro de l'étape, ou des deux étapes) ou échoué (✗)
  const etatHTML = C => (raisonEchec(C) ? '<small class="algo-etat algo-etat--echec">✗ échoué</small>'
    : `<small class="algo-etat algo-etat--resolu">✓ étape ${etapesDe(C).map(k => ETAPES.find(e => e[0] === k)[3]).join(' et ')}</small>`);
  let choix = [], actif = 0;
  function proposer() {
    const ouvert = !!$('aller').value.trim();
    $('aller-choix').hidden = !ouvert; $('aller').setAttribute('aria-expanded', ouvert);
    if (choix.length) $('aller').setAttribute('aria-activedescendant', 'choix-' + actif); else $('aller').removeAttribute('aria-activedescendant');
    $('aller-choix').innerHTML = choix.map((i, n) => `<li id="choix-${n}" role="option" data-i="${i}" aria-selected="${n === actif}"><span>${esc(libelle(tous[i]))}</span><span class="algo-etats">${etoile(tous[i])}${etatHTML(tous[i].calcul || {})}</span></li>`).join('')
      || '<li class="algo-msg">Aucun syntagme trouvé. Les deux mots doivent être dans le dictionnaire.</li>';
  }
  function fermerChoix() { choix = []; $('aller-choix').hidden = true; $('aller').setAttribute('aria-expanded', false); }
  function aller(i) { $('aller').value = ''; fermerChoix(); $('aller').blur(); ouvrir(i); window.scrollTo(0, 0); }
  const taper = () => { choix = chercherSyntagmes($('aller').value); actif = 0; proposer(); };
  $('aller').addEventListener('input', taper);
  $('aller').addEventListener('focus', taper);
  $('aller').addEventListener('blur', fermerChoix);
  $('aller').addEventListener('keydown', e => {
    if (e.key === 'Escape') return fermerChoix();
    if (!choix.length || e.isComposing) return;
    if (e.key === 'Enter') { e.preventDefault(); aller(choix[actif]); }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); actif = (actif + (e.key === 'ArrowDown' ? 1 : -1) + choix.length) % choix.length; proposer(); }
  });
  $('aller-choix').addEventListener('mousedown', e => e.preventDefault());      // garder le champ actif jusqu'au clic
  $('aller-choix').addEventListener('click', e => { const l = e.target.closest('li[data-i]'); if (l) aller(+l.dataset.i); });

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
  // Une recherche déplie tout sans rien retenir ; un clic sur le titre est retenu
  $('groupes').addEventListener('click', e => { const s = e.target.closest('.algo-etape-pli > summary'); if (!s || $('recherche').value.trim()) return; const d = s.parentNode; ouvertes[d.open ? 'delete' : 'add'](d.dataset.etape); });
  $('groupes').addEventListener('click', e => { const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); ouvrir(+a.dataset.i); } });
  $('retour').onclick = fermer;
  $('prec').onclick = () => voisin(-1);
  $('suiv').onclick = () => voisin(1);
  $('retour-liste').onclick = () => { location.hash = ''; };
  window.addEventListener('hashchange', selonAdresse);
  $('sync').onclick = () => synchroniser();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') synchroniser(); });
  window.addEventListener('focus', () => synchroniser());

  $('ajout').addEventListener('submit', async e => {
    e.preventDefault();
    const nom = $('ajout-nom').value.trim().toLowerCase(), adjectif = $('ajout-adj').value.trim().toLowerCase();
    try {
      await api('/api/syntagme', { nom, adjectif });
      $('ajout-nom').value = $('ajout-adj').value = '';
      await chargerSite(); recalculer();
      const i = liste.findIndex(s => s.nom === nom && s.adjectif === adjectif);
      $('ajout-msg').textContent = i >= 0 && liste[i].calcul.statut === 'à compléter' ? 'Ajouté, à compléter.' : 'Ajouté.';
    } catch (err) { $('ajout-msg').textContent = err.code === 401 || err.code === 403 ? 'Il faut d’abord se connecter (lien en bas de la page).' : err.message; }
  });

  // ------------------------------------------------------------ démarrage
  (async () => {
    await Promise.all([chargerSite().catch(err => { $('groupes').innerHTML = `<p class="err">Chargement impossible : ${esc(err.message)}</p>`; }), synchroniser()]);
    recalculer();
    selonAdresse();
  })();
})();
