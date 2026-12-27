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
// Étapes 2-3 : ce que l'adjectif demande à la cellule, avec le chemin qui l'explique
function demandes(aspect, cellule, P) {
  const { A, B } = termes(aspect), out = [];
  for (const t of [A, B]) {
    const p = proposition(t); if (!p) continue;
    if (p.sujet === cellule) {
      const connus = [...Object.keys(P.pyramide), ...Object.keys(P.demandes.sujet)];
      const v = connus.filter(k => p.reste === k || p.reste.startsWith(k + ' ')).sort((a, b) => b.length - a.length)[0];
      if (v) { const chemin = [v]; let q = v; while (P.pyramide[q]) { q = P.pyramide[q]; chemin.push(q); }
        out.push({ terme: P.demandes.sujet[q], chemin }); }
    }
    for (const [v, terme] of Object.entries(P.demandes.objet))
      if (p.reste === v + ' ' + cellule) out.push({ terme, chemin: [v] });
  }
  return out;
}
// Étape 5 : l'adjectif garde sa forme et son connecteur ; le nom précise FAIRE
function fils(adj, mot, nom, cellule, commeObjet) {
  const { A, c, B } = termes(adj.aspect), M = mot.toUpperCase();
  const f = t => {
    if (cellule === 'X' && nom.verbe_propre) t = t.replace(/^(NEG )?X FAIRE Y$/, (_, n) => (n || '') + 'X ' + nom.verbe_propre);
    if (cellule === 'Y' && !commeObjet && nom.verbe_usage) t = t.replace(/^(NEG )?X FAIRE Y$/, (_, n) => (n || '') + 'X ' + nom.verbe_usage + ' Y');
    return t.replace(new RegExp('(^|[ (])' + cellule + "(?=['’ )]|$)", 'g'), '$1' + M);
  };
  return `${f(A)} ${c} ${f(B)}`;
}
function composer(motNom, motAdj, D) {
  const nom = D.noms[motNom], adj = D.adjectifs[motAdj];
  if (!nom || !adj) return { statut: 'mot absent' };
  if (!adj.aspect) return { statut: 'sélection', resultats: [] };          // blanc, présent... : pas d'aspect
  const essais = adj.cellules.map(cellule => {
    const dem = demandes(adj.aspect, cellule, D.predicats);
    const manque = dem.filter(d => !nom.chaine.includes(d.terme));
    return { cellule, demandes: dem, manque };
  });
  const ok = essais.filter(e => !e.manque.length);
  if (ok.length) return { statut: 'direct', resultats: ok.map(e => ({ ...e, fils: fils(adj, motNom, nom, e.cellule) })) };
  if (nom.chaine.includes('ACTE') && adj.cellules[0] === 'X' && / Y( |$)/.test(adj.aspect))   // choix courageux
    return { statut: 'transfert', resultats: [{ ...essais[0], cellule: 'Y', fils: fils(adj, motNom, nom, 'Y', false).replace(/X FAIRE Y/, 'X FAIRE ' + motNom.toUpperCase()) }] };
  return { statut: 'figure', resultats: essais.map(e => ({ ...e, fils: fils(adj, motNom, nom, e.cellule) })) };
}
if (typeof module !== 'undefined') module.exports = { composer, demandes };
