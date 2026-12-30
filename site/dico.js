// dico.js : construit « dico » à partir du dictionnaire seulement (le JSON publié sur GitHub).
// { MOT: { aspect, cellules, estUn, quasiBlocs, formes, genre } }, clés en majuscules.
//   cellules : dans l'ordre de priorité (champ « priorite ») ; plusieurs cellules sans priorité → null (à compléter)
//   formes, genre : seulement pour écrire la phrase (formes des verbes, genre des noms)
// Un champ absent reste null : rien n'est inventé.
function construireDico(entrees) {
  const dico = {};
  const interne = m => (((entrees || []).find(x => x.headword === m) || {}).signification || {}).interne || [];
  for (const e of entrees || []) {
    // un mot qui hérite (GÂTEAU de PLAT et de NOURRITURE) : ses aspects sont lus dans les entrées parentes, dans l'ordre
    const parents = [].concat(e.herite || []), sig = { ...(e.signification || {}) };
    sig.interne = (sig.interne || []).map((x, i) => { const p = parents[i] && interne(parents[i])[0]; return p ? { ...x, aspect: p.aspect } : x; });
    const a = sig.interne[0] || null;
    const cellulesDe = x => {
      if (!x) return null;
      if (Array.isArray(x.priorite) && x.priorite.length) return x.priorite.flat();
      const c = (x.cellules || []).filter(y => y !== 'BLOC');
      return c.length === 1 ? c : null;
    };
    const cellules = cellulesDe(a), estBloc = x => !!x && (x.cellules || []).includes('BLOC');
    const n = sig.interne.find(x => x.categorie === 'nom');      // un mot à la fois adjectif et nom (MORT) : sa face de nom
    dico[e.headword.toUpperCase()] = {
      aspect: a && a.aspect ? a.aspect.replace(/\*/g, '') : null,
      cellules,
      bloc: estBloc(a),                 // le nom nomme toute la situation
      commeNom: n && n !== a ? { aspect: n.aspect.replace(/\*/g, ''), cellules: cellulesDe(n), bloc: estBloc(n) } : null,
      autres: (sig.interne || []).filter(x => x.categorie === 'nom' && x !== n && x.aspect).map(x => x.aspect.replace(/\*/g, '')),   // ses autres aspects de nom (LIVRE : X LIRE Y DC X APPRENDRE W)
      nom: !!n,                         // le mot a une face de nom
      estUn: e.est_un || null,
      parents,                          // GÂTEAU hérite de PLAT et de NOURRITURE
      pasFaconDe: e.pas_facon_de || [], // vérifié : FAIRE ne reprend pas DIRE
      primitif: /^Primitif sémantique/.test(e.nb || ''),   // AVOIR, POUVOIR, VOULOIR : une façon de rien
      nomDe: e.nom_de || null,          // le verbe dont le nom est tiré (REFUS : REFUSER)
      quasiBlocs: (sig.externe || []).map(q => q.quasibloc).filter(Boolean),
      gabarit: e.template_syntaxique || null,   // X PARTAGER Y AVEC Z
      heriteDe: (e.herite_quasibloc || {}).de || null,   // LIVRE hérite du quasi-bloc de ÊTRE : Y ÊTRE (X VOIR Y)
      // LIVRE hérite de X AVOIR Y (X POUVOIR FAIRE W), précisé : X AVOIR Y (X POUVOIR LIRE Y)
      heritePrecise: (e.herite_precise || []).map(h => ({ de: h.de, general: h.general, propre: h.quasibloc || null })),
      presuppose: ((sig.externe || []).find(q => q.presuppose === 'tous les noms') || {}).quasibloc || null,   // ÊTRE : tous les noms héritent de PERF (Y ÊTRE) (Y ÊTRE)
      objetLibre: !!e.objet_libre,      // SAVOIR : son objet peut être n'importe quoi
      formes: e.formes || null,
      genre: e.genre || null,
    };
  }
  return dico;
}
if (typeof module !== 'undefined') module.exports = { construireDico };
