// algorithme.js, version 3 : calculer(nom, adjectif, dico). Aucun mot du lexique n'est écrit ici.
// dico = le dictionnaire : { MOT: { aspect, cellules, estUn, quasiBlocs } }, clés en majuscules.
//   cellules   : dans l'ordre de priorité pour un adjectif ; une seule pour un nom
//   nomDe      : pour un nom, le verbe dont il est tiré (REFUS : REFUSER)
//   estUn      : hyperonyme (pour un verbe : de quoi il est une façon)
//   quasiBlocs : liste de quasi-blocs
// Seuls mots connus du programme : les modaux, NEG et PERF.
// estUn d'un verbe : « FAIRE » (une façon de FAIRE) ou « FAIRE Y » (une façon de FAIRE Y : son objet est ce qu'on fait).
const MODAUX = /^(DEVOIR|POUVOIR|VOULOIR|AVOIR BESOIN DE(?= [A-ZÀ-Ý]{2})) (?=\S)/;      // AVOIR BESOIN DE FAIRE W, mais pas AVOIR BESOIN DE Y
const LETTRE = "[XYZW]['’]*";

function lireSegment(t) {
  const s = { neg: false, perf: false, modal: null };
  let m;
  if (/^NEG /.test(t)) { s.neg = true; t = t.slice(4); }
  if ((m = t.match(/^PERF ?\((.*)\)$/))) { s.perf = true; t = m[1]; if (/^NEG /.test(t)) { s.neg = true; t = t.slice(4); } }
  m = t.match(new RegExp(`^(${LETTRE}) (.*)$`)); if (!m) return null;
  s.sujet = m[1]; let r = m[2];
  if ((m = r.match(MODAUX))) { s.modal = m[1]; r = r.replace(MODAUX, ''); }
  m = r.match(new RegExp(`^(.*?)(?: (DE|À|AVEC|SUR|DANS))? (${LETTRE})( .*)?$`));   // avec un objet
  if (m) { s.verbe = m[1]; s.prep = m[2] || null; s.objet = m[3]; s.reste = m[4] || ''; }
  else { s.verbe = r; s.prep = null; s.objet = null; s.reste = ''; }
  return s;
}
function lireAspect(a) {
  const m = a.match(/^(.*?) (DC|PT) (.*)$/); if (!m) return null;
  const A = lireSegment(m[1]), B = lireSegment(m[3]);
  return A && B ? { A, c: m[2], B } : null;
}
function ecrire(s, rempl = {}) {
  const r = x => rempl[x] || x;
  let t = [r(s.sujet) + (s.exemplaire || ''), s.modal, s.verbe, s.prep, s.objet && r(s.objet)].filter(Boolean).join(' ') + (s.reste || '').replace(new RegExp(LETTRE + '(?= |$)', 'g'), r);
  if (s.perf) t = `PERF (${t})`;
  return (s.neg ? 'NEG ' : '') + t;
}

// NOUVEAU : PERF (Y' ÊTRE) PT Y'' ÊTRE. Y' et Y'' sont deux exemplaires d'un même type : le nom remplit les deux, et chacun garde sa marque
const exemplaires = D => { if (D) for (const s of [D.A, D.B]) { const m = s.sujet.match(/^([XYZW])(['’]+)$/); if (m) { s.sujet = m[1]; s.exemplaire = m[2]; } } return D; };
const entree = (dico, mot) => dico[mot.toUpperCase()] || null;

// « FAIRE Y » → { verbe: 'FAIRE', objet: true } ; « FAIRE » → { verbe: 'FAIRE', objet: false }
const genreDe = e => { const g = e.estUn.toUpperCase(), v = g.replace(new RegExp(` ${LETTRE}$`), ''); return { verbe: v, objet: v !== g }; };

// Le dictionnaire dit que ce n'est pas une façon de H : vérifié (DIRE), ou c'est un primitif (AVOIR)
const nonFacon = (e, H) => !!e && (e.primitif || (e.pasFaconDe || []).includes(H));
// Le verbe v est-il une façon de H ? true, false, ou null si le dictionnaire ne le dit pas
function faconDe(v, H, dico, vus = new Set()) {
  if (v === H) return true;
  if (vus.has(v)) return false; vus.add(v);
  const e = entree(dico, v); if (!e) return null;
  if (nonFacon(e, H)) return false;
  if (e.estUn) return faconDe(genreDe(e).verbe, H, dico, vus) === true;
  const a = lireAspect(e.aspect || ''); if (!a) return null;
  return !a.A.neg && a.A.sujet === 'X' && a.A.verbe === H;          // ex. X FAIRE Y DC X AVOIR Y
}
// Le verbe v est-il une façon de « H Y » ? true, false, ou null si le dictionnaire ne le dit pas
function faconDeObjet(v, H, dico, vus = new Set()) {
  if (v === H) return true;
  if (vus.has(v)) return false; vus.add(v);
  const e = entree(dico, v); if (nonFacon(e, H)) return false; if (!e || !e.estUn) return null;
  const g = genreDe(e);
  return g.objet && faconDeObjet(g.verbe, H, dico, vus) === true;
}
// Le dictionnaire connaît-il des façons de « H Y » ?
const aDesFacons = (H, dico) => Object.values(dico).some(e => { if (!e.estUn) return false; const g = genreDe(e); return g.objet && g.verbe === H; });

// L'origine de Y dans le nom : le verbe H lui-même, ou une façon de « H Y » (de préférence sous PERF)
function origine(N, cel, H, prep, dico, inconnus) {
  const c = [N.A, N.B].filter(s => {
    if (s.objet !== cel || s.neg) return false;
    if (s.verbe === H) return s.prep === prep;
    if (prep || s.prep) return false;                                 // X ÉCRIRE DANS Y n'est pas une façon de FAIRE Y
    const f = faconDeObjet(s.verbe, H, dico);
    if (f === null) inconnus.add(s.verbe);
    return f;
  });
  return c.find(s => s.perf) || c[0] || null;
}
// Le quasi-bloc dont le nom hérite : *Y* ÊTRE (X VOIR *Y*) → VOIR. Ce que le nom nomme existe, donc on le voit.
function verbeHerite(en, dico) {
  const p = en && en.heriteDe && entree(dico, en.heriteDe);
  for (const q of (p && p.quasiBlocs) || []) { const m = q.match(/^\*([YW])\* \S+ \([XZ] (.+) \*\1\*\)$/); if (m) return m[2]; }
  return null;
}
// L'adjectif contient-il « X V c » ? Niveau 1 : dans son aspect (BEAU : X VOIR Y). Niveau 2 : dans l'aspect d'un mot qu'il dit de c (Y ÊTRE BEAU ; aucun adjectif du dictionnaire n'est dans ce cas pour l'instant).
function contient(D, V, c, dico) {
  const dit = (a, x) => [a.A, a.B].some(s => /^[XZ]/.test(s.sujet) && s.verbe === V && s.objet === x && !s.prep && !s.neg);
  if (dit(D, c)) return { niveau: 1 };
  for (const s of [D.A, D.B]) {
    const m = s.sujet === c && !s.neg && !s.objet && s.verbe.match(/^ÊTRE (.+)$/), e = m && entree(dico, m[1]), a = e && lireAspect(e.aspect || '');
    if (a && dit(a, (e.cellules || [])[0])) return { niveau: 2, mot: m[1] };
  }
  return null;
}
// « X AVOIR Y (X POUVOIR LIRE Y) » → { A: X AVOIR Y, B: X POUVOIR LIRE Y }
function lireQuasiBloc(q) {
  const m = q.replace(/\*/g, '').match(/^([^()]+) \((.+)\)$/), A = m && lireSegment(m[1]), B = m && lireSegment(m[2]);
  return A && B ? { A, B } : null;
}
// Le nom hérite de « X AVOIR Y (X POUVOIR FAIRE W) » et le précise (FAIRE → LIRE). Quatre façons pour l'adjectif de le retrouver :
//   avoir : il dit X AVOIR c (NÉCESSAIRE) ;
//   usage : il dit X V c, et V est une façon de l'avoir pour en faire quelque chose (SE SERVIR, façon de UTILISER : X AVOIR Y DC X FAIRE W) ;
//   propre : il dit X V c, et V est le verbe du nom lui-même (APPÉTISSANT : X MANGER Y ; un gâteau, on peut le manger) ;
//   suite : il dit X V c, et le verbe du nom y mène par un quasi-bloc, pour le même X (X MANGER Y mène à X GOÛTER Y, mais pas Z DIRE Y à X FAIRE Y).
function parHeritage(en, D, c, dico, seulement) {
  for (const h of (en && en.heritePrecise) || []) {
    const G = lireQuasiBloc(h.general), P = h.propre && lireQuasiBloc(h.propre); if (!G) continue;
    const propre = P && /^[YW]/.test(P.B.objet || '') && P.B.objet === P.A.objet ? P.B : null;      // ACHETER W ne parle pas de l'argent lui-même
    for (const f of [D.A, D.B].filter(s => /^[XZ]/.test(s.sujet) && s.objet === c && !s.neg && (!seulement || s === seulement))) {
      if (f.verbe === G.A.verbe && f.prep === G.A.prep) return { f, comment: 'avoir', de: h.de };
      if (propre && f.verbe === propre.verbe && f.prep === propre.prep) return { f, comment: 'propre', propre, de: h.de };
      for (let v = f.verbe, vus = new Set(); v && !vus.has(v);) {
        vus.add(v);
        const e = entree(dico, v), a = e && lireAspect(e.aspect || '');
        if (a && a.c === 'DC' && a.A.verbe === G.A.verbe && a.A.objet && !a.A.neg && a.B.verbe === G.B.verbe && !a.B.neg) return { f, comment: 'usage', propre, de: h.de };
        v = e && e.estUn ? genreDe(e).verbe : null;
      }
      const ev = propre && entree(dico, propre.verbe);
      if (((ev && ev.quasiBlocs) || []).some(q => { const b = lireQuasiBloc(q); return b && b.A.verbe === propre.verbe && b.A.sujet === b.B.sujet && !b.A.neg && !b.B.neg && b.A.objet && b.B.objet === b.A.objet && b.B.verbe === f.verbe && b.B.prep === f.prep; })) return { f, comment: 'suite', propre, de: h.de };
    }
  }
  return null;
}
// Ce par quoi il faut passer pour avoir. Le nom dit : X VOULOIR AVOIR Y DC X DEVOIR V c (PRIX : pour avoir Y, il faut payer W) → c est une étape vers AVOIR.
// Un verbe qui dit « aller vers c, donc avoir » (ATTEINDRE : X AVANCER VERS Y DC X AVOIR Y) peut alors prendre c. Aucun mot n'est nommé : tout se lit dans les aspects.
function etape(N, c) {
  const { A, B } = N || {};
  return !!(c && A && N.c === 'DC' && !A.neg && !B.neg && A.modal === 'VOULOIR' && A.verbe === 'AVOIR' && B.modal === 'DEVOIR' && B.sujet === A.sujet && B.objet === c && A.objet !== c);
}
function versAvoir(verbe, dico) {
  const e = entree(dico, verbe), a = e && !e.nom && lireAspect(e.aspect || '');
  return !!(a && a.c === 'DC' && !a.A.neg && !a.B.neg && /(^| )VERS$/.test(cleVerbe(a.A)) && a.B.verbe === 'AVOIR' && !a.B.modal && a.B.objet === a.A.objet);
}
// Les verbes que des noms du dictionnaire disent de ce qu'ils nomment : hérités (VOIR, AVOIR), précisés (MANGER, LIRE) ou dans leur aspect (ÉCRIRE).
// Rien n'est écrit à la main : un nouveau nom dans le dictionnaire suffit pour ajouter un verbe.
const cleVerbe = s => s.verbe + (s.prep ? ' ' + s.prep : ''), VERBES = new WeakMap();
function verbesDesNoms(dico) {
  if (VERBES.has(dico)) return VERBES.get(dico);
  const v = new Set();
  for (const e0 of Object.values(dico)) {
    if (!e0.nom) continue;
    const e = e0.commeNom ? { ...e0, ...e0.commeNom } : e0, c = (e.cellules || [])[0], N = lireAspect(e.aspect || ''), V = verbeHerite(e, dico);
    if (V) v.add(V);
    for (const h of e.heritePrecise || []) for (const q of [h.general, h.propre]) {
      const b = q && lireQuasiBloc(q); if (!b) continue;
      v.add(cleVerbe(b.A)); if (b.B.objet && b.B.objet === b.A.objet) v.add(cleVerbe(b.B));
    }
    if (etape(N, c)) for (const m of Object.keys(dico)) if (versAvoir(m, dico)) v.add(m);
    if (c && N) for (const s of [N.A, N.B]) if (/^[XZ]/.test(s.sujet) && s.objet === c && !s.neg) v.add(cleVerbe(s));
  }
  VERBES.set(dico, v); return v;
}
// La règle commune à 3A, 3B et 3C : chaque terme que l'adjectif dit de c (X V c) doit se retrouver dans le nom, si V est un verbe que des noms contiennent.
// Les autres verbes (AIMER, COMPRENDRE) sont ce que l'adjectif apporte au nom. → le premier terme qui manque, ou null
function termeManquant(en, N, cel, D, c, dico) {
  const V = verbeHerite(en, dico), connus = verbesDesNoms(dico);
  return [D.A, D.B].find(s => /^[XZ]/.test(s.sujet) && s.objet === c && !s.neg && connus.has(cleVerbe(s)) && !(etape(N, cel) && versAvoir(s.verbe, dico)) && !(entree(dico, s.verbe) || {}).objetLibre
    && !(s.verbe === V && !s.prep) && !parHeritage(en, D, c, dico, s) && !origine(N, cel, s.verbe, s.prep, dico, new Set())) || null;
}
const estEtre = (N, cel) => /^[XZ]/.test(cel);      // X et Z sont des êtres, Y et W des choses (CHOSE : Y ÊTRE DC NEG Y FAIRE)

function calculer(motNom, motAdj, dico) {
  const en0 = entree(dico, motNom), en = en0 && en0.commeNom ? { ...en0, ...en0.commeNom } : en0, ea = entree(dico, motAdj), manque = [];
  let N = en && lireAspect(en.aspect || ''); const D = ea && exemplaires(lireAspect(ea.aspect || ''));
  const acte = en && en.bloc && en.nomDe ? en.nomDe.toUpperCase() : null;      // un nom BLOC tiré d'un verbe : le tout renvoie à ce verbe
  const illisible = !N && !!acte && !!en.aspect;                                // aspect sans X ni Z (INTERDICTION : VOULOIR PT NEG AVOIR LE DROIT) : le verbe peut suffire
  if (illisible) N = { A: {}, B: {} };
  if (!N) manque.push(`aspect de ${motNom}`); if (!D) manque.push(`aspect de ${motAdj}`);
  const cel = en && (en.cellules || [])[0];
  // 3D. ÊTRE est présupposé par tous les noms, car dire Y présuppose que Y est : Y ÊTRE (X DIRE Y). Si l'adjectif ne dit de c que cela (NOUVEAU), n'importe quel nom remplit c.
  // Dès qu'il dit plus (ÊTRE BON, VOIR, AVOIR), c'est une sélection plus spécifique, qui doit être satisfaite (3A, 3B, 3C)
  const seulEtre = c => { const l = D ? [D.A, D.B].filter(s => s.sujet === c || s.objet === c) : []; return /^[YW]/.test(c) && l.length > 0 && l.every(s => s.sujet === c && !s.objet && (entree(dico, s.verbe) || {}).presuppose) ? l[0].verbe : null; };
  const toutNom = D && (ea.cellules || []).some(seulEtre);
  if (N && !cel && !acte && !toutNom) manque.push(en.bloc ? `le verbe dont ${motNom} est le nom` : `cellule de ${motNom}`); if (D && !(ea.cellules || []).length) manque.push(`ordre des cellules de ${motAdj}`);
  if (manque.length) return { statut: 'à compléter', manque };
  const M = motNom.toUpperCase(), S = [D.A, D.B], inconnus = new Set(), essais = [];
  let o = null, dit = null, herite = null, aussi = null, usage = null, H = null, generique = false, lien = true;

  // L'enclenchement par NOM DÉVERBAL : le nom est un BLOC, tiré d'un verbe (acte).
  // H = ce que l'adjectif dit qu'on fait (X FAIRE Y, X DONNER Y À Z). Il faut retrouver H :
  //   a. dans le verbe, s'il hérite de H : une façon de « H » (REFUSER : FAIRE) prend la place de H Y ; une façon de « H Y » (RENDRE : DONNER Y) garde son objet ;
  //   b. sinon dans l'aspect du nom : H, ou une façon de « H Y », fait par celui que désigne le verbe (SACRIFICE : Z DONNER Y À X, SACRIFIER désigne Z).
  // Un verbe qui hérite seulement de FAIRE ne suffit pas si H est plus spécifique (DONNER) : échec.
  // c : la cellule de l'adjectif ; sans c (l'adjectif n'ouvre pas Y), l'acte ne doit pas être nié par l'adjectif (NEG X FAIRE Y)
  function parVerbe(c) {
    const ss = S.filter(s => /^[XZ]/.test(s.sujet) && (c ? s.objet === c : /^[YW]/.test(s.objet || '')) && !s.prep), ev = entree(dico, acte);
    const debut = `${motNom} est un BLOC, dérivé du verbe ${acte}`;
    const mettre = (s, ok, raison, garde) => { H = s.verbe; lien = ok; essais.push({ cellule: H, acte: true, lettre: s.objet, garde, ok, lien, raison: `${debut}, ${raison}` }); return ok; };
    const herite = s => faconDe(acte, s.verbe, dico), g = ev && ev.estUn && genreDe(ev).verbe,
      specifique = s => !!g && g !== s.verbe && faconDe(s.verbe, g, dico) === true,      // DONNER est une façon de FAIRE ; AVOIR ne l'est pas
      dansNom = s => specifique(s) && [N.A, N.B].find(x => x.objet && !x.prep && !x.neg && !x.modal
      && ((ev && ev.cellules) || []).includes(x.sujet) && (x.verbe === s.verbe || faconDeObjet(x.verbe, s.verbe, dico)));
    const nie = !c && ss.find(s => s.neg && !s.modal && (herite(s) || dansNom(s)));
    if (nie) return mettre(nie, false, `mais ${motAdj} dit que l'acte n'est pas fait : ${ecrire(nie)}`);
    for (const s of ss) if (herite(s)) return mettre(s, true, `et ${acte} hérite de ${s.verbe}`, faconDeObjet(acte, s.verbe, dico) === true);
    for (const s of ss) if (!s.neg && dansNom(s)) return mettre(s, true, `et ${s.verbe} est dans ${motNom} : ${ecrire(dansNom(s))}`, true);
    const s = ss.find(x => aDesFacons(x.verbe, dico)); if (!s) return false;
    if (faconDe(acte, s.verbe, dico) === null) { inconnus.add(acte); return mettre(s, false, `et on ne sait pas si ${acte} hérite de ${s.verbe}`); }
    return mettre(s, false, specifique(s) ? `mais ${acte} hérite seulement de ${g} : ${s.verbe} est plus spécifique que ${g}, et on ne le trouve pas dans ${motNom}`
      : `et ${acte} n'hérite pas de ${s.verbe}`);
  }

  // 1. ENCLENCHEMENT
  for (const c of ea.cellules) {
    let ok, raison;
    const pre = seulEtre(c);
    if (pre) { lien = true; H = pre; essais.push({ cellule: c, ok: true, lien, presuppose: pre, raison: `${motAdj} dit seulement ${c} ${pre}, et tous les noms présupposent ${pre} : ${motNom} remplit ${c}` }); break; }
    if (acte && !/^[XZ]/.test(c) && parVerbe(c)) break;       // avant Y : le nom déverbal
    if (/^[XZ]/.test(c)) { ok = estEtre(N, cel); raison = ok ? `${motNom} est un ${cel}` : `${motNom} n'est pas un ${c}`; }
    else {
      let exige = null; lien = false;
      // 3A. Le quasi-bloc hérité Y ÊTRE (X VOIR Y) : ce que le nom nomme existe, donc on le voit ; si l'adjectif contient X VOIR c, le nom remplit c
      const V = cel && verbeHerite(en, dico), vu = V && contient(D, V, c, dico);
      if (vu) { lien = true; H = V; herite = { de: en.heriteDe, verbe: V, niveau: vu.niveau }; raison = `${motNom} hérite de ${c} ÊTRE (X ${V} ${c}), et X ${V} ${c} est dans ${vu.mot ? `${vu.mot}, qui est dans ${motAdj}` : motAdj}`; }
      // 3B. Le quasi-bloc hérité et précisé X AVOIR Y (X POUVOIR FAIRE W) : ce qu'on a, on peut en faire quelque chose
      //     3A et 3B ne s'excluent pas : on regarde 3B même si 3A a réussi, et le syntagme peut être dans les deux
      const p = cel ? parHeritage(en, D, c, dico) : null;
      if (p) {
        const h = { de: p.de, verbe: p.f.verbe, comment: p.comment }, dja = herite ? `${raison} ; et ` : '';
        if (herite) aussi = h; else herite = h;
        lien = true; H = p.f.verbe;
        raison = dja + (p.comment === 'avoir' ? `${motNom} est une chose qu'on a, et X ${H} ${c} est dans ${motAdj}`
          : p.comment === 'propre' ? `${motNom} est une chose qu'on a, dont on peut ${ecrire({ ...p.propre, modal: null }).replace(/^\S+ /, '')}, et X ${ecrire({ ...p.f, modal: null }).replace(/^\S+ /, '')} est dans ${motAdj}`
          : p.comment === 'suite' ? `${motNom} : on peut le ${p.propre.verbe}, et ${p.propre.verbe} mène à ${H}`
          : p.propre ? `${H} ${motNom}, c'est ${p.propre.verbe}` : `${motNom} est une chose qu'on a, dont on peut ${H}`);
        if (p.comment === 'usage' && p.propre) usage = p;
      }
      // 3C. Tout le reste : un autre verbe que l'adjectif dit de c, et qu'on retrouve dans le nom
      if (!lien) for (const f of S.filter(s => s.objet === c || s.sujet === c)) {
        const h = f.verbe, objet = f.objet === c, gen = objet && !f.prep && aDesFacons(h, dico);   // gen : ex. X FAIRE Y (mais pas X FAIRE À Y)
        if (gen) exige = exige || h;
        if (objet && cel) {                                           // h, ou une façon de h, a-t-il l'objet que nomme le nom ?
          const s = origine(N, cel, h, f.prep, dico, gen ? inconnus : new Set());
          if (s) { lien = true; H = h; o = s; generique = gen; raison = `${h} ${motNom} : ${ecrire(s)}`; break; }
          if (!f.neg && !f.prep && etape(N, cel) && versAvoir(h, dico)) { lien = true; H = h; raison = `${motNom} est ce par quoi il faut passer pour avoir (${ecrire(N.A)} DC ${ecrire(N.B)}), et ${h}, c'est aller vers quelque chose, donc avoir`; break; }
        }
        if (!objet && cel) {                                          // le nom dit-il la même chose de ce qu'il nomme ?
          const s = [N.A, N.B].find(x => x.sujet === cel && !x.neg && x.verbe === h);
          if (s) { lien = true; H = h; raison = `${motNom} : ${ecrire(s)}`; break; }
          // ou une façon de le dire : SENTIR est une façon de SE VOIR ; ce qu'on sent (l'objet de SENTIR) est ce qui se voit (le sujet de SE VOIR)
          const v = !f.objet && [N.A, N.B].find(x => !x.neg && !x.prep && (x.sujet === cel || x.objet === cel) && faconDe(x.verbe, h, dico) === true);
          if (v) { lien = true; H = h; dit = { f, v }; raison = `${motNom} : ${ecrire(v)}, et ${v.verbe} est une façon de ${h}`; break; }
        }
      }
      // Un verbe dont l'objet peut être n'importe quoi (SAVOIR) : le nom remplit c sans condition
      const deC = S.filter(s => s.objet === c || s.sujet === c), libre = !lien && !exige && deC.length && deC.every(s => s.objet === c && !s.prep && (entree(dico, s.verbe) || {}).objetLibre);
      if (libre) { lien = true; H = deC[0].verbe; raison = `l'objet de ${H} peut être n'importe quoi : ${motNom} remplit ${c}`; }
      // Un terme ne suffit pas si l'autre manque : MER TENTANT, on voit la mer (3A), mais on ne peut pas l'avoir
      const manquant = lien && cel ? termeManquant(en, N, cel, D, c, dico) : null;
      if (manquant) { lien = false; herite = aussi = usage = o = dit = null; generique = false; H = manquant.verbe; }
      ok = lien || !exige;
      if (manquant) raison = `${motAdj} dit X ${cleVerbe(manquant)} ${c}, et on ne trouve pas ${cleVerbe(manquant)} dans ${motNom}`;
      else if (!lien) {
        const verbes = [...new Set(S.filter(s => s.objet === c || s.sujet === c).map(s => s.verbe))].join(', ');
        if (exige) H = exige;
        raison = !exige ? `aucun verbe de ${motAdj} (${verbes}) ne se retrouve dans ${motNom}` : inconnus.size ? 'on ne sait pas'
          : !cel ? `${motNom} est un BLOC, pas un ${c}` : `dans ${motNom}, ${cel} n'est pas l'objet de ${H} ni d'une façon de ${H} ${c}`;
      }
    }
    essais.push({ cellule: c, ok, lien, raison }); if (ok) break;
  }
  if (acte && !essais.some(x => x.ok) && ea.cellules.every(c => /^[XZ]/.test(c))) parVerbe();          // l'adjectif n'ouvre pas Y (GÉNÉREUX)
  // 4. EN DERNIER. L'enclenchement par LE X DU VERBE : l'adjectif ne parle que d'un être (INTELLIGENT : X) et ne dit pas ce qu'il fait (ni FAIRE ni DONNER).
  // Le nom n'est pas un être, mais son verbe en désigne un : le X de RÉPONDRE est celui qui répond ; il prend la place du X de l'adjectif.
  const cx = ea.cellules.find(c => /^[XZ]/.test(c));
  if (acte && cx && !essais.some(x => x.ok || x.acte)) {
    const cv = ((entree(dico, acte) || {}).cellules || [])[0];
    const ok = /^[XZ]/.test(cv || '');
    if (ok) essais.push({ cellule: cx, duVerbe: acte, ok, lien: ok, raison: `${motNom} est un BLOC, dérivé du verbe ${acte}, et ${acte} désigne un être, son ${cv} : c'est lui, le ${cx} de ${motAdj}` });
  }
  const e = essais[essais.length - 1];
  if (!e.ok && illisible && essais.some(x => x.acte)) return { statut: 'à compléter', essais, manque: [`qui est X, qui est Z dans l'aspect de ${motNom}`] };
  if (!e.ok) return inconnus.size ? { statut: 'à compléter', essais, manque: [...inconnus].map(v => `${v} : est-ce une façon de ${H} Y ?`) } : { statut: "pas d'enclenchement", essais };
  const parX = /^[XZ]/.test(e.cellule), g = e.duVerbe ? {} : { [e.lettre || e.cellule]: M };
  const r = { statut: 'réussi', par: e.cellule, lien, essais, general: `${ecrire(D.A, g)} ${D.c} ${ecrire(D.B, g)}`, specification: null };
  if (e.presuppose) r.presuppose = e.presuppose;
  if (aussi) r.aussi = aussi;
  if (herite) r.herite = herite;                                      // par le quasi-bloc dont le nom hérite : une étape à part
  r.precis = r.general;

  // 2. SPÉCIFICATION
  if (e.duVerbe) r.duVerbe = { verbe: acte, cellule: e.cellule };          // l'aspect de l'adjectif reste entier : son X est celui du verbe
  else if (parX) {
    for (const h of new Set(S.filter(s => s.objet).map(s => s.verbe))) {
      const v = [N.B, N.A].find(s => { if (s.sujet !== cel || s.neg || s.verbe === h) return false; const f = faconDe(s.verbe, h, dico); if (f === null) inconnus.add(s.verbe); return f; });
      if (!v) continue;
      const y = S.find(s => s.verbe === h).objet;
      r.specification = { de: h, en: v.verbe, segment: v === N.B ? 'B' : 'A' };
      const ec = s => s.verbe === h ? ecrire({ ...s, verbe: v.verbe, objet: null, prep: null }, g) : ecrire(s, { ...g, [y]: v.verbe });
      r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`; break;
    }
    // 2B. Le nom désigne celui qui fait l'acte d'un verbe (TÉMOIN : celui qui TÉMOIGNE). Si son aspect n'a rien donné, on retrouve ce verbe,
    // et s'il est une façon du verbe de l'adjectif (TÉMOIGNER : FAIRE), il prend sa place.
    const va = !r.specification && !en.bloc && en.nomDe && en.nomDe.toUpperCase(), eva = va && entree(dico, va);
    const sa = eva && (eva.cellules || []).includes(cel) && S.find(s => s.objet && s.sujet === e.cellule && s.verbe !== va && faconDe(va, s.verbe, dico) === true);
    if (sa) {
      r.specification = { de: sa.verbe, en: va, segment: 'agent' }; inconnus.clear();      // le verbe du nom répond : plus rien à vérifier
      const ec = s => s.verbe === sa.verbe ? ecrire({ ...s, verbe: va, objet: null, prep: null }, g) : ecrire(s, { ...g, [sa.objet]: va });
      r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
    }
  } else if (e.acte) {
    // Par nom déverbal : le verbe du nom prend la place de H Y et de Y, dans les deux segments ; le nom lui-même n'y entre pas
    r.acte = acte;
    r.accompli = [acte];                                              // les verbes de l'acte accompli : passé composé dans la phrase
    r.specification = { de: H, en: acte, segment: 'nom' };
    // l'autre participant prend la préposition du verbe : DONNER Y À Z, mais PARTAGER Y AVEC Z
    const pg = ((entree(dico, acte) || {}).gabarit || '').match(/ [YW] (\S+) [XZ]$/), reste = s => (pg ? (s.reste || '').replace(/^ \S+ (?=[XZ]$)/, ` ${pg[1]} `) : s.reste);
    const ec = s => s.verbe === H ? ecrire(e.garde ? { ...s, verbe: acte, reste: reste(s) } : { ...s, verbe: acte, objet: null, prep: null }) : ecrire(s, e.garde ? {} : { [e.lettre]: acte });
    r.general = r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  } else if (o) {
    const enA = o === N.A;
    if (generique) r.accompli = [H, o.verbe];                         // la chose nommée est faite : l'acte est accompli
    if (o.verbe !== H) r.specification = { de: H, en: o.verbe, segment: enA ? 'A' : 'B' };
    // 3. RÉPARTITION : H prend l'origine de Y ; l'autre segment prend la suite (B du nom), ou l'acte lui-même si l'origine est déjà le B.
    // Un participant que l'adjectif ne demande pas (À Z) n'est pas repris.
    o = { ...o, reste: '' };
    const suite = enA ? { ...N.B, modal: ['DEVOIR', 'POUVOIR'].includes(N.B.modal) ? null : N.B.modal } : { ...o, perf: false, modal: null }, n = { [cel]: M };
    // Celui qui le fait est X dans l'adjectif, mais Z dans le nom (IMPÉRATIF : Z FAIRE Y) : c'est le même être, l'adjectif prend la lettre du nom
    const f0 = S.find(s => s.verbe === H && s.objet === e.cellule), autre = f0 && f0.sujet !== o.sujet && /^[XZ]$/.test(f0.sujet) && /^[XZ]$/.test(o.sujet);
    const swap = t => (t ? t.replace(/\b[XZ]\b/g, m => (m === 'X' ? 'Z' : 'X')) : t);
    const ec = s0 => ec1(autre ? { ...s0, sujet: swap(s0.sujet), objet: swap(s0.objet), reste: swap(s0.reste) } : s0);
    const ec1 = s => s.verbe === H && s.objet === e.cellule ? ecrire({ ...o, neg: s.neg, modal: s.modal }, n)
      : s.objet === e.cellule && s.prep === 'DE' && generique ? `${ecrire({ ...s, objet: null, prep: null })} (${ecrire(suite, n)})`
      : ecrire(o.perf && s.sujet === o.sujet && (s.objet === e.cellule ? !s.modal : generique && s.modal) ? { ...s, perf: true } : s, g);     // même agent, même objet : même temps ; et ce qu'il a dû faire pour cela (DIFFICILE)
    r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  } else if (usage) {
    // Le verbe que le nom précise prend la place de celui de l'adjectif : SE SERVIR DE LIVRE → LIRE LIVRE
    const { f, propre } = usage;
    r.specification = { de: H, en: propre.verbe, segment: f === D.A ? 'A' : 'B' };
    // Si le nom dit aussi ce qu'on obtient ainsi (LIVRE : X LIRE Y DC X APPRENDRE W), son deuxième terme précise X AVOIR W : APPRENDRE W
    const t = f === D.A ? D.B : D.A, ouvert = t.sujet === f.sujet && t.verbe === usage.de && t.objet && t.objet !== e.cellule && !t.prep && !t.modal;
    const gain = ouvert && (en.autres || []).map(lireAspect).find(a => a && a.c === 'DC' && a.A.verbe === propre.verbe && a.A.prep === propre.prep && a.A.objet === propre.objet
      && !a.A.neg && !a.B.neg && !a.B.modal && !a.B.prep && a.B.sujet === a.A.sujet && a.B.objet === t.objet);
    if (gain) r.obtenu = { de: t.verbe, en: gain.B.verbe, aspect: `${ecrire(gain.A)} DC ${ecrire(gain.B)}` };
    const ec = s => ecrire(s === f ? { ...s, verbe: propre.verbe, prep: propre.prep } : gain && s === t ? { ...s, verbe: gain.B.verbe } : s, g);
    r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  } else if (dit) {
    // Le verbe du nom prend la place de celui de l'adjectif, avec ses participants : DOULEUR SE VOIR → X SENTIR DOULEUR
    r.specification = { de: H, en: dit.v.verbe, segment: dit.v === N.A ? 'A' : 'B' };
    const ec = s => s === dit.f || (s.exemplaire && s.verbe === dit.f.verbe) ? ecrire({ ...dit.v, exemplaire: s.exemplaire, neg: s.neg, modal: s.modal, perf: s.perf, reste: '' }, { [cel]: M }) : ecrire(s, g);
    r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  }
  if (inconnus.size) r.aVerifier = [...inconnus];
  return r;
}
if (typeof module !== 'undefined') module.exports = { calculer, lireAspect };
