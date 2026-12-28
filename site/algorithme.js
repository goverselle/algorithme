// ALGORITHME — nom + adjectif → aspect fils (TBS)
// Un seul fichier, une fonction par étape. L'interface (app.js) ne fait qu'afficher.
// Navigateur et Node.
//
//   etape1_lire            la phrase et les deux aspects (propre et hérité)
//   ordreCellules          l'ordre des tentatives : la priorité des cellules, lue dans le dictionnaire
//   tentative              étape 2 : une cellule reçoit-elle le nom ? (règle 1 : être ou non)
//   aspectEnclenche        étape 2 : l'aspect obtenu par l'enclenchement
//   etape3_specification   étape 3 : l'hyperonyme (FAIRE…) se spécifie-t-il dans le nom ?
//   etape4_resultat        étape 4 : la phrase de l'aspect final
//   calculer               enchaîne les étapes ; arrêt à la première tentative qui réussit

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
  heriter(racine, e, [mot], index, prim, max);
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

// Héritage « est un » (HOMME est un ÊTRE (NOM)) : l'aspect du parent, lu dans son entrée.
// Seule la cellule est commune (X de l'homme = X de l'être) ; les autres lettres du
// parent sont de nouveaux arguments (Y₁…), sans lien avec celles de l'aspect propre.
function heriter(noeud, e, chemin, index, prim, max) {
  const parent = e && e.est_un;
  if (!parent) return;
  const pe = index[parent], pa = pe && (pe.signification.interne || [])[0];
  const n = { terme: parent, etage: noeud.etage + 1, herite: true, args: [], enfants: [] };
  noeud.enfants.push(n);
  if (chemin.includes(parent)) { n.etat = 'boucle'; return; }
  if (!pa) { n.etat = prim.has(parent) ? 'primitive' : 'à compléter'; n.raison = pe ? 'entrée sans aspect' : 'pas d’entrée'; return; }
  const cellEnfant = ((e.signification.interne || [])[0] || {}).cellules || [];
  const cellParent = (pa.cellules || []).filter(c => c !== 'BLOC');
  const table = {};
  if (cellParent[0] && cellEnfant[0]) table[cellParent[0]] = cellEnfant[0];
  // nouvelles lettres : W, puis Z, si elles sont libres dans l'aspect du nom ; sinon Y₁…
  const pris = new Set([...variables(((e.signification.interne || [])[0] || {}).aspect || ''), ...Object.values(table)]);
  const libres = ['W', 'Z'].filter(l => !pris.has(l));
  for (const v of variables(pa.aspect)) if (!table[v]) {
    if (!pris.has(v)) { table[v] = v; pris.add(v); continue; }
    const l = libres.find(x => !pris.has(x)); table[v] = l || v + indice(n.etage); if (l) pris.add(l);
  }
  n.entree = parent; n.etat = 'ok';
  n.aspect = renommer(pa.aspect, table);
  n.args = [...new Set(Object.values(table).filter(v => variables(n.aspect).includes(v)))];
  developper(n, pa, [...chemin, parent], index, prim, max);
  heriter(n, pe, [...chemin, parent], index, prim, max);
  marquer(n);
}
function marquer(n) { n.parHeritage = true; (n.enfants || []).forEach(marquer); }

// Le chemin d'héritage d'une pyramide : [nœuds hérités, du plus proche au plus lointain]
function heritage(p) {
  const out = []; let n = p;
  while (n) { const h = (n.enfants || []).find(c => c.herite); if (!h) break; out.push(h); n = h; }
  return out;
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
// Un terme trop général (FAIRE…) ne compte pas, sauf s'il vient de l'héritage du nom
// (être, chose) : « homme est un être, qui veut faire » donne le FAIRE de courageux.
function comparer(pAdj, celluleAdj, pNom, celluleNom, generaux) {
  const trop = new Set(generaux || ['ÊTRE', 'FAIRE', 'POUVOIR', 'DEVOIR']);
  const dAdj = termesDe(pAdj).filter(n => n.args.includes(celluleAdj));
  const dNom = termesDe(pNom).filter(n => n.args.includes(celluleNom));
  const communs = [];
  for (const a of dAdj) for (const b of dNom)
    if (a.terme === b.terme && (!trop.has(a.terme) || b.parHeritage) && !communs.some(c => c.terme === a.terme))
      communs.push({ terme: a.terme, etageAdj: a.etage, etageNom: b.etage, argsAdj: a.args, argsNom: b.args,
                     parHeritage: !!b.parHeritage });
  if (communs.length) return { statut: 'terme commun', communs };
  const manque = [...new Set([...manquants(pAdj), ...manquants(pNom)])];
  if (manque.length) return { statut: 'à compléter', manque };
  return { statut: 'pas de terme commun' };
}


// ---------------------------------------------------------------- étapes

const GENERAUX = ['ÊTRE', 'FAIRE', 'POUVOIR', 'DEVOIR'];

// L'aspect hérité, avec les lettres du nom : la cellule du parent devient celle du nom,
// les autres lettres prennent W, puis Z (jamais Y₁).
function aspectHerite(e, index) {
  if (!e || !e.est_un) return null;
  const pe = index[e.est_un], pa = pe && (pe.signification.interne || [])[0];
  if (!pa) return { de: e.est_un, aspect: null };
  const propre = ((e.signification.interne || [])[0] || {});
  const cEnfant = (propre.cellules || [])[0], cParent = (pa.cellules || []).filter(c => c !== 'BLOC')[0];
  const table = {};
  if (cParent && cEnfant) table[cParent] = cEnfant;
  const pris = new Set([...variables(propre.aspect || ''), ...Object.values(table)]);
  const libres = ['W', 'Z'].filter(l => !pris.has(l));
  for (const v of variables(pa.aspect)) if (!table[v]) {      // la même lettre si elle est libre, sinon W, Z
    if (!pris.has(v)) { table[v] = v; pris.add(v); continue; }
    const l = libres.find(x => !pris.has(x)); table[v] = l || v + '′'; if (l) pris.add(l);
  }
  return { de: e.est_un, aspect: renommer(pa.aspect, table), cellule: cEnfant };
}

function lireEntree(index, mot) {             // { mot, aspect, cellules, herite } ou une raison
  const e = index[(mot || '').toUpperCase()];
  if (!e) return { mot, absent: `l’entrée ${String(mot).toUpperCase()} n’existe pas dans le dictionnaire` };
  const a = (e.signification.interne || [])[0];
  if (!a) return { mot, absent: `l’entrée ${String(mot).toUpperCase()} n’a pas d’aspect` };
  return { mot, aspect: a.aspect.replace(/\*/g, ''), cellules: (a.cellules || []).filter(c => c !== 'BLOC'),
           roles: a.roles || {}, herite: aspectHerite(e, index) };
}

// Étape 1 : la phrase et les deux aspects
function etape1_lire(nom, adj, index, F) {
  return { phrase: `C’est ${groupeNominal(nom, adj, F)}.`, adj: lireEntree(index, adj), nom: nom ? lireEntree(index, nom) : null };
}

// Ce qu'une cellule cherche : X ou Z, un être ; Y ou W, ce que le verbe de l'adjectif en fait
function cherche(adjAspect, L, F) {
  if (/^[XZ]/.test(L)) return { quoi: 'un être', etre: true };
  const props = propositions(adjAspect).reverse();         // le conséquent d'abord
  for (const p of props) {
    const m = p.match(new RegExp('^\\S+ (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?(.+?) ' + L + '$'));
    if (m) {
      const verbe = m[1], inf = verbe.toLowerCase().replace(/ (de|à)$/, ' $1');
      return { quoi: `ce qu’on peut ${inf}`.replace(/ de$/, '').replace(/ à$/, ''), verbe };
    }
  }
  return { quoi: null };
}

// L'ordre des tentatives : la priorité des cellules, lue dans le dictionnaire (champ « priorite »).
// Une seule cellule : elle est prioritaire. Plusieurs sans priorité : on demande à Lily.
// Deux cellules à égalité : [["X", "Y"]] — on essaie les deux.
function ordreCellules(adj) {
  const e = adj.entree, a = e && (e.signification.interne || [])[0];
  const cells = adj.cellules || [];
  if (!cells.length) return { manque: `les cellules de ${adj.mot.toUpperCase()} ne sont pas indiquées dans le dictionnaire` };
  if (a && Array.isArray(a.priorite) && a.priorite.length) return { groupes: a.priorite.map(g => (Array.isArray(g) ? g : [g])) };
  if (cells.length === 1) return { groupes: [[cells[0]]] };
  return { question: `quelle cellule de ${adj.mot.toUpperCase()} est prioritaire : ${cells.join(' ou ')} ?` };
}

// Ce que cherche une cellule : X ou Z, un être ; Y ou W, rien — sauf si le verbe le précise
// (FAIRE Y : ce qu'on peut faire). Les verbes qui précisent sont dans les réglages.
function cherche(adjAspect, L, reglages) {
  if (/^[XZ]/.test(L)) return { quoi: 'un être', etre: true };
  const precisent = (reglages && reglages.precisent) || ['FAIRE', 'MANGER', 'GOÛTER', 'LIRE', 'BOIRE'];
  for (const p of propositions(adjAspect).reverse()) {           // le conséquent d'abord
    const m = p.match(new RegExp('^\\S+ (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?(.+?) ' + L + '$'));
    if (m && precisent.includes(m[1])) return { quoi: `ce qu’on peut ${m[1].toLowerCase()}`, verbe: m[1] };
  }
  return { quoi: 'rien de particulier', libre: true };
}

// Une tentative : la cellule L reçoit-elle le nom ?
function tentative(nom, nomE, adj, L, index, reglages, F) {
  const t = { L, ...cherche(adj.aspect, L, reglages) };
  const Un = s => (article(nom, F) === 'une' ? 'Une' : 'Un') + ' ' + s;
  if (!nom) return { ...t, ok: true, par: 'un', raison: 'pas de nom : l’article remplit la cellule' };
  if (nomE.absent) return { ...t, inconnu: true, manque: [nom.toUpperCase()], raison: nomE.absent };
  const R = { primitives: (reglages && reglages.primitives) || [] };
  const pAdj = pyramide(adj.mot.toUpperCase(), index, R), pNom = pyramide(nom.toUpperCase(), index, R);
  const chemin = heritage(pNom).map(h => h.terme);
  Object.assign(t, { pAdj, pNom, chemin });
  if (t.etre) {
    // Règle 1 : la cellule du nom dans son propre aspect — X ou Z : un être ; Y ou W : non (« chose » n'en est jamais un)
    const cNom = nomE.cellules[0];
    if (!cNom) return { ...t, inconnu: true, manque: [nom.toUpperCase() + ' (cellule)'], raison: `la cellule de ${nom.toUpperCase()} n’est pas indiquée` };
    const etreOk = /^[XZ]/.test(cNom) && nom.toUpperCase() !== 'CHOSE';
    Object.assign(t, { celluleNom: cNom, aspectPropre: nomE.aspect });
    if (!etreOk) return { ...t, ok: false, etreOk: false, raison: `${Un(nom).toLowerCase()} n’est pas un être` };
    const comp = comparer(pAdj, L, pNom, cNom, (reglages && reglages.generaux) || GENERAUX);
    if (comp.statut !== 'terme commun') return { ...t, ok: false, etreOk: true, raison: 'aucun terme commun', manque: comp.manque };
    return { ...t, ok: true, etreOk: true, terme: comp.communs[0].terme, aspectNom: nomE.herite && nomE.herite.aspect, de: nomE.herite && nomE.herite.de };
  }
  if (t.libre) return { ...t, ok: true, raison: `${L} n’exige rien` };
  const facons = (((reglages && reglages.generiques) || {})[t.verbe] || {}).specifications || [];
  for (const v of [t.verbe, ...facons]) {
    const re = new RegExp('(^| )' + v + ' ' + nomE.cellules[0] + '( |$)');
    if (nomE.cellules[0] && propositions(nomE.aspect).some(p => re.test(p)))
      return { ...t, ok: true, terme: t.verbe, via: v !== t.verbe ? v : null, aspectNom: nomE.aspect };
  }
  return { ...t, ok: false, raison: `${Un(nom).toLowerCase()} n’est pas ${t.quoi}` };
}

// Règle 2 : un terme générique de l'adjectif (FAIRE…) cherche toujours à se spécifier dans
// l'aspect propre du nom : un verbe qui est une façon de le faire, avec la cellule du nom pour sujet.
// Deux candidats : celui du second segment. Une façon de FAIRE : dans la liste (generiques.json),
// ou un verbe dont l'aspect, dans le dictionnaire, contient FAIRE avec le même sujet.
function specification(adj, nomE, L, G, index) {
  const gens = Object.keys(G || {}).filter(k => !k.startsWith('_'));
  for (const T of gens) {
    const p = propositions(adj.aspect).find(q => new RegExp('^\\S+ (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?' + T + '( |$)').test(q));
    if (!p) continue;
    const objet = (p.match(new RegExp(T + ' ([XYZW])$')) || [])[1] || null;
    if (!nomE || nomE.absent) return { terme: T, objet, spec: null };
    const cNom = 'X';                                    // « une façon de FAIRE, avec X pour sujet »
    const facon = v => ((G[T] || {}).specifications || []).includes(v) || (() => {
      const e = index[v], a = e && (e.signification.interne || [])[0];
      if (!a) return false;
      const sujet = variables(e.template_syntaxique || a.aspect)[0];
      return propositions(a.aspect.replace(/\*/g, '')).some(q => new RegExp('^' + sujet + ' (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?' + T + '( |$)').test(q));
    })();
    const segs = propositions(nomE.aspect);
    const cands = segs.map((q, i) => {
      const m = q.match(new RegExp('^' + cNom + ' (?:NEG )?(?:(?:POUVOIR|DEVOIR|VOULOIR) )?([A-ZÀ-Ý\' ]+?)(?: [XYZW](?: |$).*)?$'));
      return m && m[1] !== T && facon(m[1].trim()) ? { verbe: m[1].trim(), seg: i } : null;
    }).filter(Boolean);
    const choix = cands.find(c => c.seg === segs.length - 1) || cands[0];
    const brut = choix ? (nomE.aspect.match(/^(.*?) (?:DC|PT) (.*)$/) || [null, nomE.aspect])[choix.seg + 1] : '';
    return { terme: T, objet, spec: choix ? choix.verbe : null, segment: choix ? (choix.seg === segs.length - 1 && segs.length > 1 ? 'B' : 'A') : null,
             perf: /^(NEG )?PERF/.test((brut || '').trim()), sujet: cNom, candidats: cands.map(c => c.verbe) };
  }
  return null;
}

// Étape 2 (fin) : l'aspect obtenu par l'enclenchement — le nom (ou « un ») prend la cellule
function aspectEnclenche(nom, adj, L) {
  return fils({ aspect: adj.aspect }, nom || 'UN', {}, L);
}

// Étape 3 : la spécification. Elle part de l'aspect obtenu à l'étape 2.
// FAIRE Y → COMBATTRE, puis Y → COMBATTRE partout où il apparaît.
function etape3_specification(nom, adj, nomE, L, aspectAvant, G, index) {
  const sp = specification(adj, nomE, L, G, index);
  if (!sp) return { hyperonyme: null, aspect: aspectAvant, resume: 'aucune' };
  let aspect = aspectAvant;
  if (sp.spec) {
    if (L === sp.objet && nom) {          // la cellule visée est l'objet : le nom reste l'objet (FAIRE LIVRE → ÉCRIRE LIVRE)
      aspect = aspect.replace(new RegExp('\\b' + sp.terme + ' ' + nom.toUpperCase() + '\\b', 'g'), sp.spec + ' ' + nom.toUpperCase());
    } else {                              // l'objet est ouvert : FAIRE Y → COMBATTRE, puis Y → COMBATTRE
      aspect = aspect.replace(new RegExp('\\b' + sp.terme + (sp.objet ? ' ' + sp.objet : '') + '\\b', 'g'), sp.spec);
      if (sp.objet) aspect = aspect.replace(new RegExp('\\b' + sp.objet + '\\b', 'g'), sp.spec);
    }
    if (sp.perf) {                        // le verbe trouvé est au PERF dans le nom : on garde le PERF
      const t = termes(aspect), dedans = x => new RegExp('(^| )' + sp.spec + '( |$)').test(x) && !/^(NEG )?PERF/.test(x);
      const perf = x => x.replace(/^(NEG )?(.*)$/, (_, n, r) => (n || '') + 'PERF (' + r + ')');
      if (dedans(t.B)) aspect = `${t.A} ${t.c} ${perf(t.B)}`; else if (dedans(t.A)) aspect = `${perf(t.A)} ${t.c} ${t.B}`;
    }
  }
  return { hyperonyme: sp.terme, spec: sp.spec, segment: sp.segment, perf: !!(sp.spec && sp.perf), sujet: sp.sujet, candidats: sp.candidats || [], objet: sp.objet, aspect,
           resume: sp.spec ? `${sp.terme} → ${sp.spec}` : 'aucune' };
}

// Étape 4 : le résultat — la phrase de l'aspect final ; une cellule restante est remplie
// par un pronom indéfini (quelque chose, quelqu'un) pour que l'énoncé existe.
function etape4_resultat(nom, L, aspect, spec, F) {
  const ouvertes = variables(aspect).filter(l => /^[XYZW]$/.test(l));
  return { L, aspect, enchainement: enchainement(aspect, nom, F, L, spec), ouvertes: ouvertes.map(o => ({ L: o })) };
}

// « De quoi a-t-il peur ? » : lue dans la table (questions par verbe), sinon rien
function question(aspect, L, nom, F) {
  const pron = genreDe(nom, F) === 'f' ? 'elle' : 'il';
  for (const p of propositions(aspect)) {
    const m = p.match(/^(\S+) (?:NEG )?(.*)$/); if (!m) continue;
    const cles = Object.keys(F.verbes || {}).filter(k => m[2] === k || m[2].startsWith(k + ' ')).sort((a, b) => b.length - a.length);
    if (!cles.length) continue;
    const v = F.verbes[cles[0]], objet = m[2].slice(cles[0].length).trim();
    if (objet === L && v.question_objet) return v.question_objet.replace('{il}', pron);
    if (m[1] === L && v.question_sujet) {
      const n = nom ? nom.toLowerCase() : 'cela';
      const gn = /^[aeiouyhéèê]/i.test(n) ? 'l’' + n : (genreDe(nom, F) === 'f' ? 'la ' : 'le ') + n;
      return v.question_sujet.replace('{O}', gn).replace(/\bde le\b/, 'du').replace(/\bà le\b/, 'au');
    }
  }
  return null;
}

// ---------------------------------------------------------------- phrases (table de conjugaison)
// Les mots de l'aspect, sans synonymes. Un argument ouvert est marqué ⟦o:X|…⟧,
// un argument rempli ⟦p:X|…⟧ (X = sa lettre) : l'interface les encadre (pointillés / plein).

const genreDe = (nom, F) => (nom && (F.genres || {})[nom.toLowerCase()]) || 'm';
const article = (nom, F) => (genreDe(nom, F) === 'f' ? 'une' : 'un');
const voyelle = s => /^[aeiouyhéèêàâîôûœ]/i.test(s);

function groupeNominal(nom, adj, F) {
  const a = adj.toLowerCase();
  if (!nom) return 'un ' + a;
  const g = genreDe(nom, F), acc = g === 'f' ? ((F.feminins || {})[a] || feminin(a)) : a;
  const n = nom.toLowerCase();
  return article(nom, F) + ' ' + ((F.avant || []).includes(a) ? acc + ' ' + n : n + ' ' + acc);
}

function enchainement(aspect, nom, F, cellNom, spec) {
  const NOM = nom ? nom.toUpperCase() : null, genre = genreDe(nom, F);
  const dejaVu = new Set(), manque = [];
  const ref = (tok, role) => {
    const premier = !dejaVu.has(tok); dejaVu.add(tok);
    const tok0 = cellNom || '';
    if (spec && tok === spec) return { mots: spec.toLowerCase() };   // « a peur de combattre »
    if (NOM && tok === NOM) {
      if (role === 'sujet') return { mots: premier ? `⟦p:${tok0}|${voyelle(nom) ? 'l’' : genre === 'f' ? 'la ' : 'le '}${nom.toLowerCase()}⟧` : (genre === 'f' ? 'elle' : 'il') };
      if (premier) { const n = nom.toLowerCase(); return { mots: `⟦p:${tok0}|${voyelle(n) ? 'l’' + n : (genre === 'f' ? 'la ' : 'le ') + n}⟧` }; }
      return { clitique: true, genre };
    }
    if (/^[XZ]/.test(tok)) return role === 'sujet' ? { mots: premier ? `⟦o:${tok}|quelqu’un⟧` : 'il' } : (premier ? { mots: `⟦o:${tok}|quelqu’un⟧` } : { clitique: true, genre: 'm' });
    if (/^[YW]/.test(tok)) return role === 'sujet' ? { mots: premier ? `⟦o:${tok}|quelque chose⟧` : 'il' } : (premier ? { mots: `⟦o:${tok}|quelque chose⟧` } : { clitique: true, genre: 'm' });
    return null;
  };
  // Un segment au PERF : passé composé ; l'autre segment passe alors à l'imparfait.
  const avecPerf = termes(aspect), passe = [avecPerf.A, avecPerf.B].some(x => /^(NEG )?PERF/.test(x.trim()));
  const rendre = texte => {
    let s = texte.trim(), neg = false, temps = passe ? 'imparfait' : null;
    for (let i = 0; i < 3; i++) {
      if (/^NEG /.test(s)) { neg = !neg; s = s.slice(4); }
      const p = s.match(/^PERF ?\((.*)\)$/); if (p) { s = p[1].trim(); temps = 'passe'; }
    }
    const m = s.match(/^(\S+) (.*)$/); if (!m) { manque.push(s); return null; }
    let reste = m[2];
    if (/^NEG /.test(reste)) { neg = !neg; reste = reste.slice(4); }
    const cles = Object.keys(F.verbes).filter(k => reste === k || reste.startsWith(k + ' ')).sort((a, b) => b.length - a.length);
    if (!cles.length) { manque.push('forme de « ' + reste + ' »'); return null; }
    const v0 = F.verbes[cles[0]], objet = reste.slice(cles[0].length).trim();
    if (temps && !v0[temps]) { manque.push(`${temps === 'passe' ? 'passé composé' : 'imparfait'} de « ${cles[0]} »`); return null; }
    const forme = temps ? { forme: v0[temps], reprise: v0[temps + '_reprise'] } : v0;
    const sujet = ref(m[1], 'sujet'); if (!sujet) { manque.push(m[1]); return null; }
    let gv;
    if (!objet) gv = forme.forme.replace(/ ?\{O\}/, '');
    else {
      const o = ref(objet, 'objet'); if (!o) { manque.push(objet); return null; }
      if (o.clitique) {
        if (!forme.reprise) { manque.push('reprise de « ' + cles[0] + ' »'); return null; }
        const cl = o.genre === 'f' ? 'la' : 'le';
        gv = forme.reprise.replace(/\{le\} ?(\S)/, (_, c) => (voyelle(c) ? 'l’' : cl + ' ') + c);
      } else gv = forme.forme.replace('{O}', o.mots).replace(/\bde (⟦p:[^|]*\|)le /, 'du $1').replace(/\bà (⟦p:[^|]*\|)le /, 'au $1');
    }
    if (neg) {
      const c = gv.match(/^((?:(?:le|la|lui|en|se|y) )*(?:l’|s’)?)(\S+)(.*)$/);
      gv = (voyelle(c[1] + c[2]) ? 'n’' : 'ne ') + c[1] + c[2] + ' pas' + c[3];
    }
    return sujet.mots + ' ' + gv;
  };
  const t = termes(aspect), a = rendre(t.A), b = rendre(t.B);
  if (!a || !b) return { ok: false, manque };
  const texte = `${a}, ${t.c === 'DC' ? 'donc' : 'pourtant'} ${b}.`;
  const majuscule = texte.replace(/^(⟦[^|]*\|)?(\S)/, (m0, p, c) => (p || '') + c.toUpperCase());
  return { ok: true, texte: majuscule, simple: majuscule.replace(/⟦[^|]*\|([^⟧]*)⟧/g, '$1') };
}

function feminin(a) {
  if (/e$/.test(a)) return a;
  if (/eux$/.test(a)) return a.replace(/x$/, 'se');
  if (/f$/.test(a)) return a.replace(/f$/, 've');
  if (/(el|en|on)$/.test(a)) return a + a.slice(-1) + 'e';
  if (/er$/.test(a)) return a.replace(/er$/, 'ère');
  return a + 'e';
}


// Les tentatives, dans l'ordre de priorité. On s'arrête à la première qui réussit
// (ou au premier groupe à égalité qui réussit) ; une entrée manque : on ne sait pas.
function calculer(nom, adj, index, F, reglages) {
  const e1 = etape1_lire(nom, adj, index, F);
  if (e1.adj.absent) return { statut: 'on ne sait pas', e1, manque: [adj.toUpperCase()], tentatives: [], resultats: [] };
  e1.adj.entree = index[adj.toUpperCase()];
  const generique = enchainement(e1.adj.aspect, null, F);
  const ordre = ordreCellules(e1.adj);
  if (ordre.manque) return { statut: 'on ne sait pas', e1, generique, manque: [ordre.manque], tentatives: [], resultats: [] };
  if (ordre.question) return { statut: 'priorité ?', e1, generique, question: ordre.question, tentatives: [], resultats: [] };
  const tentatives = [];
  let n = 0;
  for (const groupe of ordre.groupes) {
    const essais = groupe.map(L => ({ n: ++n, prioritaire: n === 1, egalite: groupe.length > 1, ...tentative(nom, e1.nom, e1.adj, L, index, reglages, F) }));
    tentatives.push(...essais);
    if (essais.some(t => t.inconnu)) return { statut: 'on ne sait pas', e1, generique, tentatives, resultats: [], manque: essais.filter(t => t.inconnu).flatMap(t => t.manque) };
    const ok = essais.filter(t => t.ok);
    if (ok.length) {
      const resultats = ok.map(t => {
        t.aspectObtenu = aspectEnclenche(nom, e1.adj, t.L);
        const sp = nom ? etape3_specification(nom, e1.adj, e1.nom, t.L, t.aspectObtenu, (reglages && reglages.generiques) || {}, index)
                       : { hyperonyme: null, aspect: t.aspectObtenu, resume: 'aucune' };
        const r = etape4_resultat(nom, t.L, sp.aspect, sp.spec, F);
        r.specification = sp;
        if (sp.spec) r.avant = etape4_resultat(nom, t.L, t.aspectObtenu, null, F);     // d'abord avec FAIRE
        if (sp.spec && e1.nom && e1.nom.roles) r.ouvertes.forEach(o => { if (o.L === sp.sujet && e1.nom.roles[o.L]) o.role = e1.nom.roles[o.L]; });
        return r;
      });
      return { statut: 'ok', e1, generique, tentatives, resultats,
               type: nom ? ok.map(t => `enclenchement par ${t.L}`).join(' et ') : null };
    }
  }
  return { statut: 'pas d’enclenchement', e1, generique, tentatives, resultats: [] };
}

if (typeof module !== 'undefined') module.exports = { calculer, etape1_lire, ordreCellules, cherche, tentative, aspectEnclenche, etape3_specification, etape4_resultat,
  enchainement, pyramide, comparer, termesDe, heritage };
if (typeof window !== 'undefined') window.ALGO = { calculer };
