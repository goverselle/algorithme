// ALGORITHME — nom + adjectif → aspect fils (TBS)
// Un seul fichier, une fonction par étape. L'interface (app.js) ne fait qu'afficher.
// Navigateur et Node.
//
//   etape1_lire        les deux aspects, tels que dans le dictionnaire
//   etape2_cellule     la cellule ouverte de l'adjectif
//   etape3_pyramides   la pyramide de chaque mot, déduite du dictionnaire
//   etape4_comparer    le terme commun aux deux pyramides
//   etape5_remplir     la cellule reçoit le nom
//   etape6_verbe       FAIRE devient le verbe fourni par le nom
//   etape7_fils        l'aspect fils
//   etape8_phrase      la phrase de compréhension (table de conjugaison)
//   calculer           enchaîne les étapes et dit où le calcul s'arrête

// Du nom + adjectif à l'aspect « fils ». Fonctionne dans le navigateur et avec Node.
function termes(aspect) {                       // coupe l'aspect en A, connecteur, B
  const m = aspect.match(/^(.*?) (DC|PT) (.*)$/);
  return { A: m[1], c: m[2], B: m[3] };
}
function proposition(t) {                       // "NEG X AVOIR PEUR DE Y" -> sujet, prédicat, objet
  t = t.replace(/^NEG /, '').replace(/^PERF \((.*)\)$/, '$1').replace(/^NEG /, '');
  const m = t.match(/^([XYZW]['’]*) (.*)$/);
  return m ? { sujet: m[1], reste: m[2].replace(/^NEG /, '').replace(/^(POUVOIR|DEVOIR) /, '') } : null;
}
// Étape 5-7 (code d'origine) : l'adjectif garde sa forme et son connecteur ; le nom précise FAIRE
function fils(adj, mot, nom, cellule, commeObjet) {
  const { A, c, B } = termes(adj.aspect), M = mot.toUpperCase();
  const f = t => {
    if (cellule === 'X' && nom.verbe_propre) t = t.replace(/^(NEG )?X FAIRE Y$/, (_, n) => (n || '') + 'X ' + nom.verbe_propre);
    if (cellule === 'Y' && !commeObjet && nom.verbe_usage) t = t.replace(/^(NEG )?X FAIRE Y$/, (_, n) => (n || '') + 'X ' + nom.verbe_usage + ' Y');
    return t.replace(new RegExp('(^|[ (])' + cellule + "(?=['’ )]|$)", 'g'), '$1' + M);
  };
  return `${f(A)} ${c} ${f(B)}`;
}

// ---------------------------------------------------------------- pyramides (étape 3)
// Étapes 3 et 4 : les pyramides se déduisent du dictionnaire.
// Pour un mot : ses deux termes fondateurs, puis les fondateurs de leurs entrées,
// et ainsi de suite, en suivant les arguments (qui est X, qui est Y par rapport
// au mot de départ). Navigateur et Node.

const LETTRES = /\b([XYZW](?:[₀-₉]+)?)(?=['’ )]|$)/g;
const INDICES = '₀₁₂₃₄₅₆₇₈₉';
const indice = n => String(n).split('').map(c => INDICES[+c]).join('');

function variables(texte) {                       // lettres dans l'ordre d'apparition
  const out = [];
  for (const m of (texte || '').replace(/\*/g, '').matchAll(LETTRES)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

function renommer(texte, table) {                 // remplacement simultané des lettres
  return texte.replace(/\*/g, '').replace(LETTRES, v => table[v] || v);
}

// Les propositions d'un aspect (A et B), sans NEG ni PERF
function propositions(aspect) {
  const m = aspect.match(/^(.*?) (DC|PT) (.*)$/);
  const cotes = m ? [m[1], m[3]] : [aspect];
  return cotes.map(t => {
    let s = t.trim();
    for (let i = 0; i < 4; i++) s = s.replace(/^NEG /, '').replace(/^PERF ?\((.*)\)$/, '$1').trim();
    return s;
  });
}

// L'entrée d'un terme fondateur : le terme tel quel, puis sans ÊTRE (ÊTRE GRAVE → GRAVE)
function entreeDe(terme, index) {
  for (const c of [terme, terme.replace(/^ÊTRE /, '')]) if (index[c]) return { cle: c, entree: index[c] };
  return null;
}
// Un terme composé sans entrée (VOULOIR AVOIR, DEVOIR RENDRE) se lit comme deux termes :
// le modal et le verbe, avec les mêmes arguments.
const MODAUX = ['VOULOIR', 'POUVOIR', 'DEVOIR'];
function decomposer(terme, index) {
  if (entreeDe(terme, index)) return [terme];
  const m = terme.match(/^(VOULOIR|POUVOIR|DEVOIR) (.+)$/);
  return m ? [m[1], m[2]] : [terme];
}

// Associe les lettres d'une entrée (son template) aux arguments de l'occurrence :
// chaque lettre est reconnue par le mot qui la précède (sujet : début de phrase).
function associer(template, occ) {
  const cles = t => { const out = {}, mots = t.replace(/\*/g, '').split(/\s+/); let prec = '^';
    for (const w of mots) { const v = w.match(/^([XYZW](?:[₀-₉]+)?)['’]?$/); if (v) out[prec] = out[prec] || v[1]; else prec = w; }
    return out; };
  const a = cles(template), b = cles(occ), table = {};
  for (const k of Object.keys(a)) if (b[k]) table[a[k]] = b[k];
  return table;
}

// Arguments du terme dans l'aspect du mot : le sujet, puis les lettres qui suivent
function occurrence(terme, aspect) {
  for (const p of propositions(aspect)) {
    const m = p.match(/^([XYZW](?:[₀-₉]+)?) (?:NEG )?(.*)$/);
    if (!m) continue;
    const reste = m[2].replace(/^NEG /, '');
    const mots = terme.replace(/^ÊTRE /, '');
    if (reste === terme || reste.startsWith(terme + ' ') || reste.startsWith(mots + ' ') || reste === mots
        || reste.startsWith('ÊTRE ' + mots))
      return { texte: p, args: [m[1], ...variables(reste)] };
  }
  return null;
}

// Construit la pyramide d'un mot. R = { primitives: [...], maxEtages }
function pyramide(mot, index, R = {}) {
  const prim = new Set(R.primitives || []), max = R.maxEtages || 8;
  const e = index[mot];
  const a = e && (e.signification.interne || [])[0];
  if (!a) return { terme: mot, etage: 0, etat: 'à compléter', raison: 'pas d’aspect', enfants: [] };
  const racine = { terme: mot, etage: 0, etat: 'ok', aspect: a.aspect.replace(/\*/g, ''), args: variables(a.aspect), enfants: [] };
  developper(racine, a, [mot], index, prim, max);
  return racine;
}

function developper(noeud, asp, chemin, index, prim, max) {
  const fondateurs = [asp.fondateur1, asp.fondateur2].filter(Boolean);
  for (const brut of fondateurs) for (const f of decomposer(brut, index)) {
    const occ = occurrence(brut, noeud.aspect);
    const enfant = { terme: f, etage: noeud.etage + 1, args: occ ? occ.args : [], texte: occ ? occ.texte : '', enfants: [] };
    if (f !== brut) enfant.compose = brut;
    noeud.enfants.push(enfant);
    const trouve = entreeDe(f, index);
    const sa = trouve && (trouve.entree.signification.interne || [])[0];
    if (chemin.includes(f) || (trouve && chemin.includes(trouve.cle))) { enfant.etat = 'boucle'; continue; }
    if (!sa) {
      enfant.etat = prim.has(f) || (trouve && prim.has(trouve.cle)) ? 'primitive' : 'à compléter';
      enfant.raison = trouve ? 'entrée sans aspect' : 'pas d’entrée';
      continue;
    }
    if (enfant.etage >= max) { enfant.etat = 'à compléter'; enfant.raison = 'trop profond'; continue; }
    // Les lettres de l'entrée → les arguments du mot de départ, dans l'ordre du template
    const tpl = trouve.entree.template_syntaxique || '';
    let table = {};
    if (occ && variables(tpl).length) {
      // le template, ramené au terme : « X PAYER Y À Z » face à « X PAYER À Z »
      const occTerme = occ.texte.replace(new RegExp('\\b' + (f === brut ? '' : brut.split(' ')[0] + ' ')), '');
      table = associer(tpl.replace(/^(.*?)\bÊTRE (UN |UNE |LE |LA )?/, '$1ÊTRE '), occTerme);
    }
    // « Y₁ ÊTRE ARGENT » : le sujet remplit la cellule du nom ou de l'adjectif (*Y* dans ARGENT)
    const cell = (sa.cellules || []).filter(c => c !== 'BLOC');
    if (occ && cell.length === 1 && /^\S+ (NEG )?ÊTRE /.test(occ.texte)) table = { [cell[0]]: occ.args[0] };
    else if (!Object.keys(table).length) {     // pas de template : l'ordre d'apparition
      const ordre = variables(tpl).length ? variables(tpl) : variables(sa.aspect);
      ordre.forEach((v, i) => { if (enfant.args[i]) table[v] = enfant.args[i]; });
    }
    for (const v of variables(sa.aspect)) if (!table[v]) table[v] = v + indice(enfant.etage);   // nouvel argument
    enfant.entree = trouve.cle;
    enfant.aspect = renommer(sa.aspect, table);
    enfant.etat = 'ok';
    developper(enfant, sa, [...chemin, f, trouve.cle], index, prim, max);
  }
}

// Tous les termes d'une pyramide, avec leur étage et leurs arguments
function termesDe(p, out = []) {
  for (const n of p.enfants) { out.push(n); termesDe(n, out); }
  return out;
}
function manquants(p) {
  return termesDe(p).filter(n => n.etat === 'à compléter').map(n => n.terme);
}
const complete = p => p.etat !== 'à compléter' && manquants(p).length === 0;

// Étape 4 : un terme commun, portant sur la cellule visée de l'adjectif et sur la cellule du nom
function comparer(pAdj, celluleAdj, pNom, celluleNom, generaux) {
  const trop = new Set(generaux || ['ÊTRE', 'FAIRE', 'POUVOIR', 'DEVOIR']);
  const dAdj = termesDe(pAdj).filter(n => !trop.has(n.terme) && n.args.includes(celluleAdj));
  const dNom = termesDe(pNom).filter(n => !trop.has(n.terme) && n.args.includes(celluleNom));
  const communs = [];
  for (const a of dAdj) for (const b of dNom)
    if (a.terme === b.terme && !communs.some(c => c.terme === a.terme))
      communs.push({ terme: a.terme, etageAdj: a.etage, etageNom: b.etage, argsAdj: a.args, argsNom: b.args });
  if (communs.length) return { statut: 'terme commun', communs };
  const manque = [...new Set([...manquants(pAdj), ...manquants(pNom)])];
  if (manque.length) return { statut: 'à compléter', manque };
  return { statut: 'pas de terme commun' };
}


// ---------------------------------------------------------------- étapes

const GENERAUX = ['ÊTRE', 'FAIRE', 'POUVOIR', 'DEVOIR'];

function premierAspect(index, mot) {
  const e = index[(mot || '').toUpperCase()];
  return e ? { entree: e, aspect: (e.signification.interne || [])[0] } : null;
}

// Étape 1 : lire les deux aspects
function etape1_lire(nom, adj, index) {
  const A = premierAspect(index, adj);
  if (!A) return { ok: false, manque: [`« ${adj} » n'est pas dans le dictionnaire`] };
  if (!A.aspect) return { ok: false, selection: true, manque: [`« ${adj} » n'a pas d'aspect`] };
  if (!nom) return { ok: true, adj: { mot: adj, aspect: A.aspect.aspect.replace(/\*/g, ''), cellules: A.aspect.cellules || [] }, nom: null };
  const N = premierAspect(index, nom);
  if (!N) return { ok: false, manque: [`« ${nom} » n'est pas dans le dictionnaire`] };
  if (!N.aspect) return { ok: false, manque: [`« ${nom} » n'a pas d'aspect`] };
  return { ok: true,
    adj: { mot: adj, aspect: A.aspect.aspect.replace(/\*/g, ''), cellules: A.aspect.cellules || [] },
    nom: { mot: nom, aspect: N.aspect.aspect.replace(/\*/g, ''), cellules: N.aspect.cellules || [] } };
}

// Étape 2 : la cellule ouverte de l'adjectif (celle du dictionnaire)
function etape2_cellule(lu) {
  const c = lu.adj.cellules.filter(x => x !== 'BLOC');
  return c.length ? { ok: true, cellules: c } : { ok: false, manque: [`la cellule de « ${lu.adj.mot} » n'est pas indiquée`] };
}

// Étape 3 : les pyramides
function etape3_pyramides(lu, index, reglages) {
  const R = { primitives: (reglages && reglages.primitives) || [] };
  return { ok: true, adj: pyramide(lu.adj.mot.toUpperCase(), index, R), nom: lu.nom ? pyramide(lu.nom.mot.toUpperCase(), index, R) : null };
}

// Étape 4 : le terme commun (cellule de l'adjectif / cellule du nom)
function etape4_comparer(lu, cellule, pyr, reglages) {
  if (!lu.nom) return { statut: 'sans nom', texte: 'pas de nom : la cellule est remplie par l’article' };
  const cNom = lu.nom.cellules.filter(x => x !== 'BLOC')[0];
  if (!cNom) return { statut: 'à compléter', manque: [`la cellule de « ${lu.nom.mot} »`] };
  return comparer(pyr.adj, cellule, pyr.nom, cNom, (reglages && reglages.generaux) || GENERAUX);
}

// Étape 5 : remplir la cellule
function etape5_remplir(lu, cellule) {
  return { cellule, par: lu.nom ? lu.nom.mot : 'l’article (un)' };
}

// Étape 6 : FAIRE devient le verbe que le nom fournit (dans le conséquent de son aspect)
function etape6_verbe(lu, cellule) {
  if (!/(^| )X FAIRE Y( |$)/.test(lu.adj.aspect.replace(/NEG /g, ''))) return { change: false, texte: 'pas de FAIRE à préciser' };
  if (!lu.nom) return { change: false, texte: 'FAIRE reste (pas de nom)' };
  const cNom = lu.nom.cellules.filter(x => x !== 'BLOC')[0];
  const B = propositions(lu.nom.aspect)[1] || '';
  const m = B.match(/^([XYZW]) (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?(.*)$/);
  if (!m) return { change: false, texte: 'FAIRE reste' };
  if (cellule === 'X' && m[1] === cNom) { const v = m[2].replace(/ Y$/, ''); return { change: true, verbe_propre: v + ' Y', verbe: v, texte: `FAIRE devient ${v}` }; }
  if (cellule === 'Y' && new RegExp(' ' + cNom + '$').test(m[2])) { const v = m[2].replace(/ [XYZW]$/, ''); return { change: true, verbe_usage: v, verbe: v, texte: `FAIRE devient ${v}` }; }
  return { change: false, texte: 'FAIRE reste : le nom ne fournit pas de verbe' };
}

// Étape 7 : l'aspect fils (fonction fils d'origine)
function etape7_fils(lu, cellule, verbe) {
  const nom = { verbe_propre: verbe.verbe_propre, verbe_usage: verbe.verbe_usage };
  const mot = lu.nom ? lu.nom.mot : 'UN';
  return fils({ aspect: lu.adj.aspect }, mot, nom, cellule);
}

// Étape 8 : la phrase de compréhension. Mêmes mots que l'aspect ; Y inconnu → « quelque chose ».
// Une forme absente de la table → pas de phrase.
function etape8_phrase(lu, cellule, aspectFils, F) {
  const NOM = lu.nom ? lu.nom.mot.toUpperCase() : 'UN';
  const genre = (lu.nom && (F.genres || {})[lu.nom.mot.toLowerCase()]) || 'm';
  const voy = s => /^[aeiouyhéèêàâîôûœ]/i.test(s);
  const le = g => (g === 'f' ? 'la' : 'le');
  const dejaVu = new Set();
  const ref = (tok, role) => {             // un argument → mots
    const premier = !dejaVu.has(tok); dejaVu.add(tok);
    if (tok === NOM) {
      if (role === 'sujet') return { mots: genre === 'f' ? 'elle' : 'il' };
      if (premier && lu.nom) { const n = lu.nom.mot.toLowerCase(); return { mots: voy(n) ? 'l’' + n : le(genre) + ' ' + n }; }
      return { clitique: true, genre };
    }
    if (/^[XZ]/.test(tok)) return role === 'sujet' ? { mots: premier ? 'quelqu’un' : 'il' } : (premier ? { mots: 'quelqu’un' } : { clitique: true, genre: 'm' });
    if (/^[YW]/.test(tok)) return role === 'sujet' ? { mots: premier ? 'quelque chose' : 'il' } : (premier ? { mots: 'quelque chose' } : { clitique: true, genre: 'm' });
    return null;
  };
  const manque = [];
  const rendre = texte => {
    let s = texte.trim(), neg = false;
    for (let i = 0; i < 3; i++) { if (/^NEG /.test(s)) { neg = !neg; s = s.slice(4); } if (/^PERF/.test(s)) { manque.push('passé composé (PERF) : ' + s); return null; } }
    const m = s.match(/^(\S+) (.*)$/); if (!m) { manque.push(s); return null; }
    let reste = m[2], n2 = false;
    if (/^NEG /.test(reste)) { n2 = true; reste = reste.slice(4); }
    if (n2) neg = !neg;
    const cles = Object.keys(F.verbes).filter(k => reste === k || reste.startsWith(k + ' ')).sort((a, b) => b.length - a.length);
    if (!cles.length) { manque.push('forme de « ' + reste + ' »'); return null; }
    const forme = F.verbes[cles[0]], objet = reste.slice(cles[0].length).trim();
    const sujet = ref(m[1], 'sujet'); if (!sujet) { manque.push(m[1]); return null; }
    let gv;
    if (!objet) gv = forme.forme.replace(/ ?\{O\}/, '');
    else {
      const o = ref(objet, 'objet'); if (!o) { manque.push(objet); return null; }
      if (o.clitique) {
        if (!forme.reprise) { manque.push('reprise de « ' + cles[0] + ' »'); return null; }
        gv = forme.reprise.replace('{le}', w => '').trim();
        const cl = o.genre === 'f' ? 'la' : 'le';
        gv = forme.reprise.replace(/\{le\} ?(\S)/, (_, c) => (voy(c) ? 'l’' : cl + ' ') + c);
      } else gv = forme.forme.replace('{O}', o.mots).replace(/\bde le\b/, 'du').replace(/\bà le\b/, 'au').replace(/\bde les\b/, 'des').replace(/\bà les\b/, 'aux');
    }
    if (neg) {                                // ne … pas autour du verbe conjugué
      const c = gv.match(/^((?:(?:le|la|lui|en|se|y) )*(?:l’|s’)?)(\S+)(.*)$/);
      const debut = c[1] + c[2];
      gv = (voy(debut) ? 'n’' : 'ne ') + c[1] + c[2] + ' pas' + c[3];
    }
    return sujet.mots + ' ' + gv;
  };
  const t = termes(aspectFils);
  const a = rendre(t.A), b = rendre(t.B);
  if (!a || !b) return { ok: false, manque };
  const adjMot = lu.adj.mot.toLowerCase();
  const adjAcc = genre === 'f' ? ((F.feminins || {})[adjMot] || feminin(adjMot)) : adjMot;
  const avant = (F.avant || []).includes(adjMot);
  const gn = lu.nom ? (genre === 'f' ? 'une ' : 'un ') + (avant ? adjAcc + ' ' + lu.nom.mot.toLowerCase() : lu.nom.mot.toLowerCase() + ' ' + adjAcc) : 'un ' + adjMot;
  return { ok: true, phrase: `C’est ${gn} : ${a}, ${t.c === 'DC' ? 'donc' : 'pourtant'} ${b}.` };
}

function feminin(a) {
  if (/e$/.test(a)) return a;
  if (/eux$/.test(a)) return a.replace(/x$/, 'se');
  if (/f$/.test(a)) return a.replace(/f$/, 've');
  if (/(el|en|on)$/.test(a)) return a + a.slice(-1) + 'e';
  if (/er$/.test(a)) return a.replace(/er$/, 'ère');
  return a + 'e';
}

// Enchaîne les étapes ; s'arrête à la première qui échoue
function calculer(nom, adj, index, F, reglages) {
  const etapes = [];
  const lu = etape1_lire(nom, adj, index);
  etapes.push({ n: 1, titre: 'Lire les deux aspects', ...lu });
  if (!lu.ok) return { arret: 1, etapes, resultats: [] };
  const c = etape2_cellule(lu);
  etapes.push({ n: 2, titre: 'Cellule ouverte de l’adjectif', ...c });
  if (!c.ok) return { arret: 2, etapes, resultats: [] };
  const pyr = etape3_pyramides(lu, index, reglages);
  const resultats = c.cellules.map(cellule => {
    const comp = etape4_comparer(lu, cellule, pyr, reglages);
    const rempli = etape5_remplir(lu, cellule);
    const verbe = etape6_verbe(lu, cellule);
    const filsAsp = etape7_fils(lu, cellule, verbe);
    const phrase = etape8_phrase(lu, cellule, filsAsp, F);
    return { cellule, comparaison: comp, rempli, verbe, fils: filsAsp, phrase };
  });
  return { arret: null, lu, pyramides: pyr, etapes, resultats };
}

if (typeof module !== 'undefined') module.exports = { calculer, etape1_lire, etape2_cellule, etape3_pyramides, etape4_comparer,
  etape5_remplir, etape6_verbe, etape7_fils, etape8_phrase, pyramide, comparer, termesDe };
if (typeof window !== 'undefined') window.ALGO = { calculer };
