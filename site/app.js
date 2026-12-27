// Interface : n'affiche que ce que renvoie calculer() (algorithme.js).
(function () {
  const BASE = location.pathname.replace(/\/[^/]*$/, '');   // /algorithme
  let D = null, index = {}, liste = [], courant = -1;

  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cle = s => `${s.nom}+${s.adjectif}`;
  const libelle = s => (s.nom ? `${s.nom} ${s.adjectif}` : `un ${s.adjectif}`);

  async function api(chemin, corps) {
    const r = await fetch(BASE + chemin, corps ? { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corps), credentials: 'same-origin' } : { credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.erreur || r.statusText), { code: r.status });
    return j;
  }

  // Formule : cellules en pointillés (ouvertes) ou en trait plein (remplies)
  function formule(texte, ouvertes, remplies) {
    let h = esc(texte);
    for (const m of remplies || []) h = h.replace(new RegExp('(^|[ (])(' + m + ')(?=[ )]|$)', 'g'), '$1<span class="cel pleine">$2</span>');
    for (const c of ouvertes || []) h = h.replace(new RegExp('(^|[ (])(' + c + ')(?=[ )]|$)', 'g'), '$1<span class="cel ouverte">$2</span>');
    return `<span class="formule">${h}</span>`;
  }

  // ------------------------------------------------------------ données
  async function charger(sync) {
    D = await api('/api/donnees' + (sync ? '?sync=1' : ''));
    index = Object.fromEntries(D.dictionnaire.map(e => [e.headword, e]));
    const vus = new Set(); liste = [];
    const ajouter = (nom, adjectif) => { const s = { nom: nom || '', adjectif }; if (!vus.has(cle(s))) { vus.add(cle(s)); liste.push(s); } };
    for (const [n, a] of (D.depart.syntagmes || [])) ajouter(n, a);
    for (const s of Object.values(D.store.syntagmes || {})) ajouter(s.nom, s.adjectif);
    for (const s of liste) s.calcul = window.ALGO.calculer(s.nom, s.adjectif, index, D.formes, D.depart.reglages);
    const quand = D.lu ? new Date(D.lu * 1000).toLocaleString('fr-FR') : '—';
    $('etat').innerHTML = `Dictionnaire : ${D.dictionnaire.length} entrées, lu le ${esc(quand)}`
      + (D.erreur ? ` <span class="err">(copie de secours : ${esc(D.erreur)})</span>` : '')
      + ` · <button class="lien" id="sync">Synchroniser</button>`;
    $('sync').onclick = () => charger(true).then(afficherListe);
    $('connexion').hidden = D.connectee;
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
      `<div class="groupe"><div class="groupe-titre">${esc(adj.toUpperCase())}</div><ul>` +
      groupes[adj].map(i => {
        const s = liste[i], note = D.store.notes[cle(s)];
        const ac = s.calcul.arret ? ' <span class="badge acompleter">à compléter</span>' : '';
        const av = note && note.avis ? ` <span class="badge avis-${esc(note.avis.replace(' ', '-'))}">${esc(note.avis)}</span>` : '';
        return `<li><a href="#${encodeURIComponent(cle(s))}" data-i="${i}">${esc(libelle(s))}</a>${ac}${av}</li>`;
      }).join('') + '</ul></div>').join('');
    $('groupes').innerHTML = html || '<p class="vide">Aucun syntagme ne correspond.</p>';
  }

  // ------------------------------------------------------------ écran 2
  function etapeHTML(r) {
    const C = r.calcul, out = [];
    const e1 = C.etapes[0];
    if (!e1.ok) return [`<li class="arret"><b>Étape 1 — lire les deux aspects :</b> le calcul s’arrête ici. ${esc(e1.manque.join(' ; '))} → à compléter.</li>`];
    out.push(`<li><b>${esc(r.adjectif)}</b> : ${formule(e1.adj.aspect, e1.adj.cellules)}</li>`);
    out.push(e1.nom ? `<li><b>${esc(r.nom)}</b> : ${formule(e1.nom.aspect)}</li>` : `<li><b>pas de nom</b> : la cellule est remplie par l’article « un »</li>`);
    const e2 = C.etapes[1];
    if (!e2.ok) { out.push(`<li class="arret"><b>Étape 2 — cellule ouverte :</b> le calcul s’arrête ici. ${esc(e2.manque.join(' ; '))} → à compléter.</li>`); return out; }
    for (const x of C.resultats) {
      if (C.resultats.length > 1) out.push(`<li class="sep">Cellule ${esc(x.cellule)}</li>`);
      out.push(`<li>${esc(x.cellule)} = <span class="cel pleine">${esc(r.nom || 'un')}</span></li>`);
      out.push(`<li>${esc(x.verbe.texte)}</li>`);
      out.push(`<li class="resultat">Résultat : ${formule(x.fils, [], [(r.nom || 'un').toUpperCase()])}</li>`);
    }
    return out;
  }

  function pourquoiHTML(r) {
    const C = r.calcul;
    if (C.arret) return `<p>On ne peut pas encore le savoir : ${esc(C.etapes[C.arret - 1].manque.join(' ; '))}.</p>`;
    return C.resultats.map(x => {
      const c = x.comparaison, t = C.resultats.length > 1 ? `<b>Cellule ${esc(x.cellule)} :</b> ` : '';
      if (c.statut === 'sans nom') return `<p>${t}Pas de nom à comparer : l’article remplit la cellule.</p>`;
      if (c.statut === 'terme commun') return `<p>${t}Terme commun : ` + c.communs.map(m =>
        `<b>${esc(m.terme)}</b> (étage ${m.etageAdj} dans la pyramide de ${esc(r.adjectif)}, étage ${m.etageNom} dans celle de ${esc(r.nom)})`).join(' ; ') + '.</p>';
      if (c.statut === 'pas de terme commun') return `<p>${t}Pas de terme commun : l’adjectif apporte quelque chose de nouveau au nom.</p>`;
      return `<p>${t}À compléter : il manque l’aspect de ${c.manque.map(m => `<b>${esc(m)}</b>`).join(', ')} pour le savoir.</p>`;
    }).join('');
  }

  function ouvrir(i) {
    courant = (i + liste.length) % liste.length;
    const r = liste[courant], C = r.calcul;
    $('liste').hidden = true; $('detail').hidden = false;
    $('titre').textContent = libelle(r);
    const phrases = C.arret ? [] : C.resultats.map(x => x.phrase);
    $('comprehension').innerHTML = C.arret
      ? `<p class="pasdephrase">Pas de phrase : le calcul s’arrête à l’étape ${C.arret}.</p>`
      : phrases.map(p => p.ok ? `<p>${esc(p.phrase)}</p>` : `<p class="pasdephrase">Pas de phrase : il manque ${esc(p.manque.join(' ; '))}.</p>`).join('');
    $('calcul').innerHTML = etapeHTML(r).join('');
    $('pourquoi').innerHTML = pourquoiHTML(r);
    const note = D.store.notes[cle(r)] || {};
    document.querySelectorAll('input[name=avis]').forEach(x => { x.checked = x.value === note.avis; });
    $('commentaire').value = note.commentaire || '';
    $('avis-msg').textContent = note.quand ? `Enregistré le ${note.quand}` : '';
    if (location.hash.slice(1) !== encodeURIComponent(cle(r))) history.replaceState(null, '', '#' + encodeURIComponent(cle(r)));
    window.scrollTo(0, 0);
  }

  function fermer() {
    $('detail').hidden = true; $('liste').hidden = false;
    history.replaceState(null, '', location.pathname);
    afficherListe();
  }

  // ------------------------------------------------------------ événements
  $('recherche').addEventListener('input', afficherListe);
  $('groupes').addEventListener('click', e => { const a = e.target.closest('a[data-i]'); if (a) { e.preventDefault(); ouvrir(+a.dataset.i); } });
  $('retour').onclick = fermer;
  $('prec').onclick = () => ouvrir(courant - 1);
  $('suiv').onclick = () => ouvrir(courant + 1);

  $('avis').addEventListener('submit', async e => {
    e.preventDefault();
    const r = liste[courant], v = (document.querySelector('input[name=avis]:checked') || {}).value || '';
    try {
      const n = await api('/api/note', { cle: cle(r), avis: v, commentaire: $('commentaire').value });
      D.store.notes[cle(r)] = n;
      $('avis-msg').textContent = `Enregistré le ${n.quand}`;
    } catch (err) { $('avis-msg').textContent = err.code === 401 ? 'Connecte-toi d’abord (en bas de la page).' : err.message; }
  });

  $('ajout').addEventListener('submit', async e => {
    e.preventDefault();
    const nom = $('ajout-nom').value.trim().toLowerCase(), adjectif = $('ajout-adj').value.trim().toLowerCase();
    try {
      await api('/api/syntagme', { nom, adjectif });
      $('ajout-nom').value = $('ajout-adj').value = '';
      await charger(); afficherListe();
      const i = liste.findIndex(s => s.nom === nom && s.adjectif === adjectif);
      $('ajout-msg').textContent = i >= 0 && liste[i].calcul.arret ? 'Ajouté, à compléter.' : 'Ajouté.';
    } catch (err) { $('ajout-msg').textContent = err.code === 401 ? 'Connecte-toi d’abord (en bas de la page).' : err.message; }
  });

  $('connexion').addEventListener('submit', async e => {
    e.preventDefault();
    try { await api('/api/connexion', { mot_de_passe: $('mdp').value }); $('mdp').value = ''; D.connectee = true; $('connexion').hidden = true; }
    catch (err) { $('cx-msg').textContent = err.message; }
  });

  charger().then(() => {
    afficherListe();
    const h = decodeURIComponent(location.hash.slice(1));
    const i = liste.findIndex(s => cle(s) === h);
    if (i >= 0) ouvrir(i);
  }).catch(err => { $('groupes').innerHTML = `<p class="err">Chargement impossible : ${esc(err.message)}</p>`; });
})();
