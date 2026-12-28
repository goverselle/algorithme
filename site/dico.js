// dico.js : construit « dico » à partir du dictionnaire seulement (le JSON publié sur GitHub).
// { MOT: { aspect, cellules, estUn, quasiBlocs, formes, genre } }, clés en majuscules.
//   cellules : dans l'ordre de priorité (champ « priorite ») ; plusieurs cellules sans priorité → null (à compléter)
//   formes, genre : seulement pour écrire la phrase (formes des verbes, genre des noms)
// Un champ absent reste null : rien n'est inventé.
function construireDico(entrees) {
  const dico = {};
  for (const e of entrees || []) {
    const sig = e.signification || {}, a = (sig.interne || [])[0] || null;
    let cellules = null;
    if (a && Array.isArray(a.priorite) && a.priorite.length) cellules = a.priorite.flat();
    else if (a && Array.isArray(a.cellules)) {
      const c = a.cellules.filter(x => x !== 'BLOC');
      cellules = c.length === 1 ? c : null;
    }
    dico[e.headword.toUpperCase()] = {
      aspect: a && a.aspect ? a.aspect.replace(/\*/g, '') : null,
      cellules,
      estUn: e.est_un || null,
      nomDe: e.nom_de || null,          // le verbe dont le nom est tiré (REFUS : REFUSER)
      quasiBlocs: (sig.externe || []).map(q => q.quasibloc).filter(Boolean),
      formes: e.formes || null,
      genre: e.genre || null,
    };
  }
  return dico;
}
if (typeof module !== 'undefined') module.exports = { construireDico };
