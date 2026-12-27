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

if (typeof module !== 'undefined') module.exports = { pyramide, comparer, termesDe, manquants, complete, variables };
