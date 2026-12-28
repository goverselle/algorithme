// algorithme.js, version 3 : calculer(nom, adjectif, dico). Aucun mot du lexique n'est écrit ici.
// dico = le dictionnaire : { MOT: { aspect, cellules, estUn, quasiBlocs } }, clés en majuscules.
//   cellules   : dans l'ordre de priorité pour un adjectif ; une seule pour un nom
//   nomDe      : pour un nom, le verbe dont il est tiré (REFUS : REFUSER)
//   estUn      : hyperonyme (pour un verbe : de quoi il est une façon)
//   quasiBlocs : liste de quasi-blocs
// Seuls mots connus du programme : les modaux, NEG et PERF.
// estUn d'un verbe : « FAIRE » (une façon de FAIRE) ou « FAIRE Y » (une façon de FAIRE Y : son objet est ce qu'on fait).
const MODAUX = /^(DEVOIR|POUVOIR|VOULOIR) (?=\S)/;
const LETTRE = "[XYZW]['’]*";

function lireSegment(t) {
  const s = { neg: false, perf: false, modal: null };
  let m;
  if (/^NEG /.test(t)) { s.neg = true; t = t.slice(4); }
  if ((m = t.match(/^PERF \((.*)\)$/))) { s.perf = true; t = m[1]; if (/^NEG /.test(t)) { s.neg = true; t = t.slice(4); } }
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
  let t = [r(s.sujet), s.modal, s.verbe, s.prep, s.objet && r(s.objet)].filter(Boolean).join(' ') + (s.reste || '').replace(new RegExp(LETTRE + '(?= |$)', 'g'), r);
  if (s.perf) t = `PERF (${t})`;
  return (s.neg ? 'NEG ' : '') + t;
}

const entree = (dico, mot) => dico[mot.toUpperCase()] || null;

// « FAIRE Y » → { verbe: 'FAIRE', objet: true } ; « FAIRE » → { verbe: 'FAIRE', objet: false }
const genreDe = e => { const g = e.estUn.toUpperCase(), v = g.replace(new RegExp(` ${LETTRE}$`), ''); return { verbe: v, objet: v !== g }; };

// Le verbe v est-il une façon de H ? true, false, ou null si le dictionnaire ne le dit pas
function faconDe(v, H, dico, vus = new Set()) {
  if (v === H) return true;
  if (vus.has(v)) return false; vus.add(v);
  const e = entree(dico, v); if (!e) return null;
  if (e.estUn) return faconDe(genreDe(e).verbe, H, dico, vus) === true;
  const a = lireAspect(e.aspect || ''); if (!a) return null;
  return !a.A.neg && a.A.sujet === 'X' && a.A.verbe === H;          // ex. X FAIRE Y DC X AVOIR Y
}
// Le verbe v est-il une façon de « H Y » ? true, false, ou null si le dictionnaire ne le dit pas
function faconDeObjet(v, H, dico, vus = new Set()) {
  if (v === H) return true;
  if (vus.has(v)) return false; vus.add(v);
  const e = entree(dico, v); if (!e || !e.estUn) return null;
  const g = genreDe(e);
  return g.objet && faconDeObjet(g.verbe, H, dico, vus) === true;
}
// Le dictionnaire connaît-il des façons de « H Y » ?
const aDesFacons = (H, dico) => Object.values(dico).some(e => { if (!e.estUn) return false; const g = genreDe(e); return g.objet && g.verbe === H; });

// L'origine de Y dans le nom : le verbe H lui-même, ou une façon de « H Y » (de préférence sous PERF)
function origine(N, cel, H, dico, inconnus) {
  const c = [N.A, N.B].filter(s => {
    if (s.objet !== cel || s.neg) return false;
    if (s.verbe === H) return true;
    const f = faconDeObjet(s.verbe, H, dico);
    if (f === null) inconnus.add(s.verbe);
    return f;
  });
  return c.find(s => s.perf) || c[0] || null;
}
const estEtre = (N, cel) => /^[XZ]/.test(cel) && ![N.A, N.B].some(s => s.sujet === cel && s.neg && s.modal === 'VOULOIR');

function calculer(motNom, motAdj, dico) {
  const en = entree(dico, motNom), ea = entree(dico, motAdj), manque = [];
  const N = en && lireAspect(en.aspect || ''), D = ea && lireAspect(ea.aspect || '');
  if (!N) manque.push(`aspect de ${motNom}`); if (!D) manque.push(`aspect de ${motAdj}`);
  const cel = en && (en.cellules || [])[0];
  const acte = en && en.nomDe ? en.nomDe.toUpperCase() : null;      // un nom d'acte se calcule par son verbe, même sans cellule
  if (N && !cel && !acte) manque.push(`cellule de ${motNom}`); if (D && !(ea.cellules || []).length) manque.push(`ordre des cellules de ${motAdj}`);
  if (manque.length) return { statut: 'à compléter', manque };
  const M = motNom.toUpperCase(), S = [D.A, D.B], inconnus = new Set(), essais = [];
  let o = null, H = null, parActe = false;

  // 1. ENCLENCHEMENT
  for (const c of ea.cellules) {
    let ok, raison;
    if (/^[XZ]/.test(c)) { ok = estEtre(N, cel); raison = ok ? `${motNom} est un ${cel}` : `${motNom} n'est pas un ${c}`; }
    else {
      const f = S.find(s => s.objet === c && !s.prep && aDesFacons(s.verbe, dico));      // ex. X FAIRE Y (mais pas X FAIRE À Y)
      H = f ? f.verbe : null;
      const fa = f && acte ? faconDe(acte, H, dico) : false;           // le nom nomme-t-il une façon de H ?
      if (fa === null) inconnus.add(acte);
      parActe = fa === true;
      o = f && !parActe && cel ? origine(N, cel, H, dico, inconnus) : null;
      ok = !f || parActe || !!o;
      raison = !f ? `${c} accepte tout nom` : parActe ? `${motNom} est le nom de ${acte}, qui est une façon de ${H}` : o ? `${H} ${motNom} : ${ecrire(o)}` : inconnus.size ? 'on ne sait pas' : !cel ? `${motNom} n'est pas le nom d'une façon de ${H}` : `dans ${motNom}, ${cel} n'est pas l'objet de ${H} ni d'une façon de ${H} ${c}`;
    }
    essais.push({ cellule: c, ok, raison }); if (ok) break;
  }
  const e = essais[essais.length - 1];
  if (!e.ok) return inconnus.size ? { statut: 'à compléter', essais, manque: [...inconnus].map(v => `${v} : est-ce une façon de ${H} Y ?`) } : { statut: "pas d'enclenchement", essais };
  const parX = /^[XZ]/.test(e.cellule), g = { [e.cellule]: M };
  const r = { statut: 'réussi', par: e.cellule, essais, general: `${ecrire(D.A, g)} ${D.c} ${ecrire(D.B, g)}`, specification: null };
  r.precis = r.general;

  // 2. SPÉCIFICATION
  if (parX) {
    for (const h of new Set(S.filter(s => s.objet).map(s => s.verbe))) {
      const v = [N.B, N.A].find(s => { if (s.sujet !== cel || s.neg || s.verbe === h) return false; const f = faconDe(s.verbe, h, dico); if (f === null) inconnus.add(s.verbe); return f; });
      if (!v) continue;
      const y = S.find(s => s.verbe === h).objet;
      r.specification = { de: h, en: v.verbe, segment: v === N.B ? 'B' : 'A' };
      const ec = s => s.verbe === h ? ecrire({ ...s, verbe: v.verbe, objet: null, prep: null }, g) : ecrire(s, { ...g, [y]: v.verbe });
      r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`; break;
    }
  } else if (parActe) {
    // Nom d'acte : H Y devient le verbe du nom, dans les deux segments
    r.specification = { de: H, en: acte, segment: 'nom' };
    const ec = s => s.verbe === H ? ecrire({ ...s, verbe: acte, objet: null, prep: null }, g) : ecrire(s, { ...g, [e.cellule]: acte });
    r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  } else if (o) {
    const enA = o === N.A;
    if (o.verbe !== H) r.specification = { de: H, en: o.verbe, segment: enA ? 'A' : 'B' };
    // 3. RÉPARTITION : H prend l'origine de Y ; l'autre segment prend la suite (B du nom), ou l'acte lui-même si l'origine est déjà le B.
    // Un participant que l'adjectif ne demande pas (À Z) n'est pas repris.
    o = { ...o, reste: '' };
    const suite = enA ? { ...N.B, modal: N.B.modal === 'DEVOIR' ? null : N.B.modal } : { ...o, perf: false, modal: null }, n = { [cel]: M };
    const ec = s => s.verbe === H && s.objet === e.cellule ? ecrire({ ...o, neg: s.neg, modal: s.modal }, n)
      : s.objet === e.cellule ? `${ecrire({ ...s, objet: null, prep: null })} (${ecrire(suite, n)})` : ecrire(s, g);
    r.precis = `${ec(D.A)} ${D.c} ${ec(D.B)}`;
  }
  if (inconnus.size) r.aVerifier = [...inconnus];
  return r;
}
if (typeof module !== 'undefined') module.exports = { calculer, lireAspect };
