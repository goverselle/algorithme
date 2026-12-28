// ALGORITHME — nom + adjectif → aspect fils (TBS)
// Un seul fichier, une fonction par étape. L'interface (app.js) ne fait qu'afficher.
// Navigateur et Node.
//
//   etape1_lire           la phrase et les deux aspects (propre et hérité)
//   etape2_cherche        ce que cherche l'adjectif : ses cellules, dans l'ordre du dictionnaire
//   etape3_enclenchement  chaque cellule, dans l'ordre : le nom s'y enclenche-t-il ? sur quel terme ?
//   etape4_resultat       l'aspect fils, sa phrase, et ce qui reste ouvert
//   calculer              enchaîne les étapes et dit où le calcul s'arrête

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
  for (const v of variables(pa.aspect)) if (!table[v]) table[v] = libres.length ? libres.shift() : v + indice(n.etage);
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
  for (const v of variables(pa.aspect)) if (!table[v]) table[v] = libres.length ? libres.shift() : v + '′';
  return { de: e.est_un, aspect: renommer(pa.aspect, table), cellule: cEnfant };
}

function lireEntree(index, mot) {             // { mot, aspect, cellules, herite } ou une raison
  const e = index[(mot || '').toUpperCase()];
  if (!e) return { mot, absent: `l’entrée ${String(mot).toUpperCase()} n’existe pas dans le dictionnaire` };
  const a = (e.signification.interne || [])[0];
  if (!a) return { mot, absent: `l’entrée ${String(mot).toUpperCase()} n’a pas d’aspect` };
  return { mot, aspect: a.aspect.replace(/\*/g, ''), cellules: (a.cellules || []).filter(c => c !== 'BLOC'),
           herite: aspectHerite(e, index) };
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

// Étape 2 : ce que cherche l'adjectif — l'enchaînement générique et ses cellules, dans l'ordre du dictionnaire
function etape2_cherche(adj, F) {
  if (adj.absent) return { ok: false, manque: [adj.absent] };
  const lettres = variables(adj.aspect).filter(l => /^[XYZW]$/.test(l));
  const cellules = adj.cellules.map(L => ({ L, ...cherche(adj.aspect, L, F) }));
  const aCompleter = lettres.filter(l => !adj.cellules.includes(l));
  return { ok: adj.cellules.length > 0, cellules, aCompleter, enchainement: enchainement(adj.aspect, null, F),
           manque: adj.cellules.length ? [] : [`les cellules de ${adj.mot.toUpperCase()} ne sont pas indiquées dans le dictionnaire`] };
}

// Étape 3 : l'enclenchement — on essaie chaque cellule, dans l'ordre
function etape3_enclenchement(nom, adj, nomE, cellules, index, reglages, F) {
  const essais = [];
  if (!nom) return { ok: true, cellule: cellules[0].L, parArticle: true, essais };
  if (nomE.absent) return { ok: false, aCompleter: [nom.toUpperCase()], raison: nomE.absent, essais };
  const R = { primitives: (reglages && reglages.primitives) || [] };
  const pAdj = pyramide(adj.mot.toUpperCase(), index, R), pNom = pyramide(nom.toUpperCase(), index, R);
  const chemin = heritage(pNom).map(h => h.terme);
  const cNom = nomE.cellules[0];
  for (const c of cellules) {
    if (c.etre) {
      // X ou Z : le nom doit être un être (est un ÊTRE (NOM)) ; le terme commun passe par l'héritage
      if (!chemin.length) { essais.push({ L: c.L, ok: false, aCompleter: true, raison: `${nom.toUpperCase()} n’a pas de « est un » (être ou chose)` }); continue; }
      if (chemin.includes('CHOSE')) { essais.push({ L: c.L, ok: false, raison: `${article(nom, F) === 'une' ? 'Une' : 'Un'} ${nom} est une chose : ${genreDe(nom, F) === 'f' ? 'elle' : 'il'} ne veut rien faire`, chose: true }); continue; }
      const comp = comparer(pAdj, c.L, pNom, cNom, (reglages && reglages.generaux) || GENERAUX);
      if (comp.statut === 'terme commun') {
        const t = comp.communs[0];
        essais.push({ L: c.L, ok: true, terme: t.terme, aspectNom: nomE.herite && nomE.herite.aspect, de: nomE.herite && nomE.herite.de });
        return { ok: true, cellule: c.L, terme: t.terme, essais, pAdj, pNom, chemin, aspectNom: nomE.herite && nomE.herite.aspect, de: nomE.herite && nomE.herite.de };
      }
      essais.push({ L: c.L, ok: false, raison: 'aucun terme commun', manque: comp.manque });
    } else if (c.verbe) {
      // Y ou W : le nom doit être ce que le verbe de l'adjectif fait (son aspect le dit : … VERBE *cellule*)
      const re = new RegExp('(^| )' + c.verbe.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' ' + cNom + '( |$)');
      if (cNom && propositions(nomE.aspect).some(p => re.test(p))) {
        essais.push({ L: c.L, ok: true, terme: c.verbe, aspectNom: nomE.aspect });
        return { ok: true, cellule: c.L, terme: c.verbe, essais, pAdj, pNom, chemin, aspectNom: nomE.aspect, de: null };
      }
      essais.push({ L: c.L, ok: false, raison: `${article(nom, F) === 'une' ? 'Une' : 'Un'} ${nom} n’est pas ${c.quoi}` });
    } else essais.push({ L: c.L, ok: false, aCompleter: true, raison: `ce que cherche ${c.L} n’est pas lisible dans l’aspect` });
  }
  const aCompleter = essais.some(e => e.aCompleter);
  return { ok: false, essais, pAdj, pNom, chemin, aCompleter: aCompleter ? [nom.toUpperCase()] : null };
}

// Étape 4 : le résultat — l'aspect fils, sa phrase, et ce qui reste ouvert
function etape4_resultat(nom, adj, enc, F) {
  const aspect = fils({ aspect: adj.aspect }, nom || 'UN', {}, enc.cellule);
  const ouvertes = variables(aspect).filter(l => /^[XYZW]$/.test(l));
  const questions = ouvertes.map(L => ({ L, question: question(aspect, L, nom, F) }));
  return { aspect, enchainement: enchainement(aspect, nom, F, enc.cellule), ouvertes: questions };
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

function enchainement(aspect, nom, F, cellNom) {
  const NOM = nom ? nom.toUpperCase() : null, genre = genreDe(nom, F);
  const dejaVu = new Set(), manque = [];
  const ref = (tok, role) => {
    const premier = !dejaVu.has(tok); dejaVu.add(tok);
    const tok0 = cellNom || '';
    if (NOM && tok === NOM) {
      if (role === 'sujet') return { mots: premier ? `⟦p:${tok0}|${article(nom, F)} ${nom.toLowerCase()}⟧` : (genre === 'f' ? 'elle' : 'il') };
      if (premier) { const n = nom.toLowerCase(); return { mots: `⟦p:${tok0}|${voyelle(n) ? 'l’' + n : (genre === 'f' ? 'la ' : 'le ') + n}⟧` }; }
      return { clitique: true, genre };
    }
    if (/^[XZ]/.test(tok)) return role === 'sujet' ? { mots: premier ? `⟦o:${tok}|quelqu’un⟧` : 'il' } : (premier ? { mots: `⟦o:${tok}|quelqu’un⟧` } : { clitique: true, genre: 'm' });
    if (/^[YW]/.test(tok)) return role === 'sujet' ? { mots: premier ? `⟦o:${tok}|quelque chose⟧` : 'il' } : (premier ? { mots: `⟦o:${tok}|quelque chose⟧` } : { clitique: true, genre: 'm' });
    return null;
  };
  const rendre = texte => {
    let s = texte.trim(), neg = false;
    for (let i = 0; i < 3; i++) { if (/^NEG /.test(s)) { neg = !neg; s = s.slice(4); } if (/^PERF/.test(s)) { manque.push('passé composé (PERF) : ' + s); return null; } }
    const m = s.match(/^(\S+) (.*)$/); if (!m) { manque.push(s); return null; }
    let reste = m[2];
    if (/^NEG /.test(reste)) { neg = !neg; reste = reste.slice(4); }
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


// Enchaîne les étapes
function calculer(nom, adj, index, F, reglages) {
  const e1 = etape1_lire(nom, adj, index, F);
  const e2 = etape2_cherche(e1.adj, F);
  if (!e2.ok) return { arret: 2, e1, e2 };
  const e3 = etape3_enclenchement(nom, e1.adj, e1.nom, e2.cellules, index, reglages, F);
  if (!e3.ok) return { arret: 3, e1, e2, e3 };
  const e4 = etape4_resultat(nom, e1.adj, e3, F);
  return { arret: null, e1, e2, e3, e4, type: nom ? `enclenchement par ${e3.cellule}` : null };
}

if (typeof module !== 'undefined') module.exports = { calculer, etape1_lire, etape2_cherche, etape3_enclenchement, etape4_resultat,
  enchainement, pyramide, comparer, termesDe, heritage };
if (typeof window !== 'undefined') window.ALGO = { calculer };
