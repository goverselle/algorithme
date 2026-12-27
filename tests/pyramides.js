// Construit les pyramides de tous les mots du dictionnaire et affiche les plus parlantes.
const fs = require('fs'), os = require('os');
const { pyramide, termesDe, manquants, complete } = require('../site/algorithme.js');
const dico = JSON.parse(fs.readFileSync(os.homedir() + '/Documents/dictionnaire/data/dictionnaire.json', 'utf8'));
const index = Object.fromEntries(dico.map(e => [e.headword, e]));
function dessiner(n, pref = '') {
  const etat = n.etat === 'ok' ? '' : `  [${n.etat}${n.raison ? ' : ' + n.raison : ''}]`;
  const asp = n.aspect ? `  ${n.aspect}` : (n.texte ? `  (dans : ${n.texte})` : '');
  console.log(`${pref}${n.etage}. ${n.terme}${n.args.length ? ' (' + n.args.join(', ') + ')' : ''}${asp}${etat}`);
  for (const c of n.enfants) dessiner(c, pref + '   ');
}
const mots = process.argv.slice(2);
const tous = dico.filter(e => (e.signification.interne || []).length).map(e => e.headword);
const R = process.env.PRIM ? { primitives: dico.filter(e => !(e.signification.interne || []).length).map(e => e.headword) } : {};
const stats = tous.map(m => { const p = pyramide(m, index, R); return { m, p, n: termesDe(p).length, c: complete(p), manque: manquants(p) }; });
console.log('pyramides complètes :', stats.filter(s => s.c).length, '/', stats.length);
const bloq = {}; stats.forEach(s => new Set(s.manque).forEach(t => bloq[t] = (bloq[t] || 0) + 1));
console.log('termes les plus bloquants :', Object.entries(bloq).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([t, n]) => `${t} (${n})`).join(', '));
for (const m of mots) { console.log('\n=== ' + m); dessiner(stats.find(s => s.m === m).p); }
if (process.env.LISTE) console.log(stats.filter(s => s.c).sort((a, b) => b.n - a.n).slice(0, 15).map(s => s.m + ':' + s.n).join(' '));
