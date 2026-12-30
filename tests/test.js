// Test avec le vrai dictionnaire (la dernière version poussée sur GitHub ; sinon le clone local).
// Calcule tous les syntagmes de donnees/depart.json ; quand un syntagme a une phrase « attendu »,
// la phrase calculée doit être exactement celle-là.   node tests/test.js
const fs = require('fs'), path = require('path');
const { calculer } = require('../site/algorithme.js');
const { construireDico } = require('../site/dico.js');
const { phrase, quiEstX } = require('../site/phrase.js');

const API = 'https://api.github.com/repos/goverselle/dictionnaryTBS/contents/data/dictionnaire.json';
const LOCAL = path.join(process.env.HOME, 'Documents/dictionnaire/data/dictionnaire.json');
const apos = s => s.replace(/’/g, "'");

(async () => {
  let entrees, source;
  try {
    if (process.env.ALGO_DICO) throw new Error('ALGO_DICO');
    const r = await fetch(API, { headers: { Accept: 'application/vnd.github.raw', 'User-Agent': 'algorithme-tbs' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    entrees = await r.json(); source = 'GitHub';
  } catch (e) { entrees = JSON.parse(fs.readFileSync(process.env.ALGO_DICO || LOCAL, 'utf8')); source = 'clone local (' + e.message + ')'; }
  const dico = construireDico(entrees);
  // Pas encore de nom tiré de RENDRE dans le dictionnaire : un nom fictif vérifie « une façon de DONNER Y »
  dico['(NOM DE RENDRE)'] = { aspect: dico.RENDRE.aspect, cellules: null, bloc: true, nomDe: 'RENDRE', quasiBlocs: [] };
  // Pas encore d'adjectif qui contienne à la fois X VOIR Y et X AVOIR Y : un adjectif fictif vérifie que 3A et 3B ne s'excluent pas
  // Adjectif fictif pour le niveau 2 : X VOIR Y est dans BEAU, que l'adjectif dit de Y
  dico['(VIEUX ET BEAU)'] = { aspect: 'Y ÊTRE VIEUX PT Y ÊTRE BEAU', cellules: ['Y'], quasiBlocs: [] };
  dico['(VOIR ET AVOIR)'] = { aspect: 'X VOIR Y DC X VOULOIR AVOIR Y', cellules: ['Y'], quasiBlocs: [] };
  const depart = JSON.parse(fs.readFileSync(path.join(__dirname, '../donnees/depart.json'), 'utf8'));
  console.log(`Dictionnaire : ${source}, ${entrees.length} entrées\n`);
  let echecs = 0;
  // D'autres adjectifs, vérifiés sans être dans la liste du site
  const AUTRES = [
    ['livre', 'anonyme', { aspect: 'PERF (X ÉCRIRE LIVRE) PT NEG PERF (X SIGNER LIVRE)' }],
    ['refus', 'habituel', { aspect: 'X REFUSER DC REFUSER ÊTRE NORMAL' }],
    ['réponse', 'douloureux', { aspect: 'X RÉPONDRE DC X AVOIR MAL' }],
    ['preuve', 'courageux', { aspect: 'X AVOIR PEUR DE PROUVER PT X PROUVER', attendu: "Quelqu'un avait peur de prouver, pourtant il a prouvé." }],
    ['mort', 'courageux', { statut: "pas d'enclenchement" }],
    ['(nom de rendre)', 'généreux', { par: 'DONNER', aspect: 'Z AVOIR BESOIN DE Y DC X RENDRE Y À Z' }],
    ['sacrifice', 'avare', { statut: "pas d'enclenchement" }],   // l'adjectif nie l'acte
    ['décision', 'compulsif', { aspect: "NEG X VOULOIR DÉCIDER PT NEG X POUVOIR S'EMPÊCHER DÉCIDER" }],
    ['douleur', 'psychosomatique', { attendu: "Quelqu'un n'est pas malade, pourtant il sent la douleur.", aspect: 'NEG X ÊTRE MALADE PT X SENTIR DOULEUR', lien: true }],
    ['homme', 'libre', { attendu: "L'homme veut faire quelque chose, donc il peut le faire.", par: 'X' }],
    ['choix', 'libre', { attendu: "Quelqu'un veut choisir, donc il peut choisir.", lien: true }],
    ['partage', 'égal', { attendu: "Quelqu'un a partagé quelque chose avec quelqu'un d'autre, donc il est le même que lui.", lien: true }],
    ['porte', 'parallèle', { attendu: "La porte suit quelque chose, pourtant elle ne le rejoint pas.", lien: false }],
    ['témoin', 'courageux', { attendu: "Le témoin a peur de témoigner, pourtant il témoigne.", par: 'X' }],
    ['témoin', 'irresponsable', { attendu: "Le témoin doit témoigner, pourtant il ne témoigne pas.", par: 'X' }],
    ['témoignage', 'courageux', { attendu: "Quelqu'un avait peur de témoigner, pourtant il a témoigné.", lien: true }],
    ['soldat', 'volontaire', { attendu: "Le soldat n'est pas obligé de combattre, pourtant il combat.", par: 'X' }],
    ['témoin', 'volontaire', { attendu: "Le témoin n'est pas obligé de témoigner, pourtant il témoigne.", par: 'X' }],
    ['soldat', 'fiable', { attendu: "Le soldat doit combattre, donc quelqu'un se fie à lui.", par: 'X' }],
    ['soldat', 'curieux', { attendu: "Le soldat ne sait pas quelque chose, pourtant il veut le savoir.", par: 'X' }],
    ['livre', 'curieux', { attendu: "Quelqu'un ne sait pas quelque chose sur le livre, pourtant il veut le savoir.", par: 'Y' }],
    ['livre', 'beau', { attendu: "Quelqu'un voit le livre, donc il l'aime.", par: 'Y', lien: true }],
    ['porte', 'laid', { attendu: "Quelqu'un voit la porte, donc il ne l'aime pas.", par: 'Y', lien: true }],
    ['homme', 'repoussant', { attendu: "Quelqu'un voit l'homme, donc il veut s'en éloigner.", par: 'Y', lien: true }],
    ['décision', 'laid', { lien: false }],
    ['gâteau', 'appétissant', { attendu: "Quelqu'un voit le gâteau, donc il veut le manger.", par: 'Y', lien: true }],
    ['livre', 'étrange', { attendu: "Quelqu'un voit le livre, pourtant il ne le comprend pas.", par: 'Y', lien: true }],
    ['livre', '(vieux et beau)', { attendu: "Le livre est vieux, pourtant il est beau.", par: 'Y', lien: true }],   // niveau 2 : X VOIR Y est dans BEAU
    ['livre', 'curieux', { herite: undefined }],                 // étape 3C : SAVOIR accepte n'importe quel Y
    ['livre', 'psychosomatique', { lien: false }],               // Y SE VOIR n'est pas X VOIR Y
    ['livre', 'stagnant', { lien: false }],
    ['douleur', 'beau', { lien: false }],                        // DOULEUR n'hérite pas du quasi-bloc
    ['livre', 'nécessaire', { attendu: "Quelqu'un a besoin de faire quelque chose, donc il doit avoir le livre.", par: 'Y', lien: true }],
    ['livre', 'utile', { attendu: "Quelqu'un lit le livre, donc il apprend quelque chose.", par: 'Y', lien: true }],
    ['livre', 'inutile', { attendu: "Quelqu'un lit le livre, pourtant il n'apprend rien.", par: 'Y', lien: true }],
    ['bouton', 'inutile', { attendu: "Quelqu'un appuie sur le bouton, pourtant il n'a rien.", par: 'Y', lien: true }],
    ['gâteau', 'délicieux', { attendu: "Quelqu'un goûte le gâteau, donc il l'aime.", par: 'Y', lien: true }],
    ['livre', 'délicieux', { lien: false }],                     // on ne le mange pas
    ['mot', 'difficile', { statut: "pas d'enclenchement" }],                        // DIRE n'est pas une façon de FAIRE : FAIRE ne le reprend pas
    ['impératif', 'courageux', { attendu: "Quelqu'un avait peur de faire l'impératif, pourtant il l'a fait.", par: 'Y', lien: true }],   // Z FAIRE Y : le X de l'adjectif devient Z
    ['décision', 'facile', { attendu: "Quelqu'un veut décider, pourtant il n'est pas obligé de faire un effort.", lien: true }],
    ['gâteau', 'difficile', { attendu: "Quelqu'un a voulu cuisiner le gâteau, donc il a dû faire un effort.", par: 'Y', lien: true }],   // GÂTEAU hérite de PLAT
    ['gâteau', 'facile', { attendu: "Quelqu'un a voulu cuisiner le gâteau, pourtant il n'a pas été obligé de faire un effort.", par: 'Y', lien: true }],
    ['prix', 'bas', { attendu: "Quelqu'un ne fait pas d'effort, pourtant il atteint le prix.", par: 'Y', lien: true }],
    ['prix', 'haut', { attendu: "Quelqu'un fait un effort, donc il atteint le prix.", par: 'Y', lien: true }],
    ['livre', 'bas', { lien: false }],
    ['livre', 'nouveau', { attendu: "Il y avait déjà un livre, pourtant il y a un autre livre.", par: 'Y', lien: true }],
    ['circonstance', 'nouveau', { attendu: "Il y avait déjà une circonstance, pourtant il y a une autre circonstance.", par: 'Y', lien: true }],
    ['décision', 'nouveau', { attendu: "Il y avait déjà une décision, pourtant il y a une autre décision.", par: 'Y', lien: true }],   // être : présupposé par tous les noms
    ['pomme', 'facile', { statut: "pas d'enclenchement" }],
    ['mot', 'courageux', { statut: "pas d'enclenchement" }],
    ['gâteau', '(voir et avoir)', { attendu: "Quelqu'un voit le gâteau, donc il veut l'avoir.", lien: true, deux: 'ÊTRE+AVOIR' }],
    ['mer', '(voir et avoir)', { lien: false, deux: '' }],
    ['chose', 'tentant', { attendu: "Quelqu'un voit la chose, donc il veut l'avoir.", lien: true, deux: 'ÊTRE+AVOIR' }],
    ['chose', 'utile', { lien: true, deux: 'AVOIR' }],
    ['mer', 'tentant', { lien: false, deux: '' }],                 // on la voit, mais on ne peut pas l'avoir
    ['mot', 'tentant', { lien: false, deux: '' }],                 // on l'a, mais MOT n'hérite pas de VOIR
    ['porte', 'appétissant', { lien: false, deux: '' }],
    ['pomme', 'appétissant', { lien: true, deux: 'ÊTRE+AVOIR' }],
    ['gâteau', 'tentant', { attendu: "Quelqu'un voit le gâteau, donc il veut l'avoir.", lien: true, deux: 'ÊTRE+AVOIR' }],
    ['livre', 'beau', { deux: 'ÊTRE' }],
    ['livre', 'utile', { deux: 'AVOIR' }],
    ['mer', 'utile', { lien: false }],                           // MER n'hérite pas de X AVOIR Y (X POUVOIR FAIRE W)
    ['décision', 'prudent', { attendu: "Quelque chose est dangereux, donc celui qui décide y est attentif." }],
    ['homme', 'cool', { attendu: "Quelque chose n'est pas grave, donc l'homme ne s'en inquiète pas." }],
    ['porte', 'vacant', { attendu: "Personne n'occupe la porte, donc quelqu'un peut l'occuper." }],
    ['homme', 'vigilant', { attendu: "Rien n'arrive encore, pourtant l'homme reste attentif." }],
    ['homme', 'généreux', { attendu: "Quelqu'un a besoin de quelque chose, donc l'homme le lui donne.", aspect: 'Z AVOIR BESOIN DE Y DC HOMME DONNER Y À Z' }],
    ['homme', 'vacant', { lien: false }],
    ['vent', 'courageux', { statut: "pas d'enclenchement" }],
    ['cahier', 'courageux', { statut: "pas d'enclenchement" }],        // AVOIR est un primitif : pas une façon de FAIRE
  ];
  for (const [nom, adj, info] of [...depart.syntagmes, ...AUTRES]) {
    const r = calculer(nom, adj, dico);
    console.log(`== ${nom} ${adj} : ${r.statut}${r.par ? ' par ' + r.par : ''}`);
    for (const e of r.essais || []) console.log(`   ${e.cellule} ${e.ok ? (e.lien ? 'réussi' : 'accepté, lien non trouvé') : 'échoué'} — ${e.raison}`);
    if (r.manque) console.log('   à compléter : ' + r.manque.join(' ; '));
    let finale = null;
    if (r.statut === 'réussi') {
      if (r.specification) console.log(`   spécification : ${r.specification.de} → ${r.specification.en} (${r.specification.segment === 'nom' ? 'verbe du nom' : r.specification.segment + ' du nom'})`);
      for (const [k, a] of [['général', r.general], ['précis', r.precis]]) {
        if (k === 'précis' && a === r.general) continue;
        const p = phrase(a, nom, r.par, dico, dico[adj.toUpperCase()].aspect, r.accompli, quiEstX(r, dico));
        console.log(`   ${k} : ${a}\n      ${p.ok ? p.simple : 'phrase à compléter : ' + p.manque.join(' ; ')}`);
        finale = p.ok ? p.simple : null;
      }
      if (!finale) { echecs++; console.log('   ÉCHEC : pas d\'enchaînement en français'); }
      if (r.aVerifier) console.log('   à vérifier : ' + r.aVerifier.join(', '));
    }
    if (info && info.aspect) {
      const ok = r.precis === info.aspect;
      if (!ok) echecs++;
      console.log(`   enchaînement attendu : ${info.aspect}  → ${ok ? 'OK' : 'ÉCHEC'}`);
    }
    r.deux = [r.herite, r.aussi].filter(Boolean).map(h => h.de).join('+');
    for (const k of ['statut', 'lien', 'par', 'herite', 'deux']) if (info && k in info) {
      const ok = r[k] === info[k];
      if (!ok) echecs++;
      console.log(`   ${k} attendu : ${info[k]}  → ${ok ? 'OK' : 'ÉCHEC'}`);
    }
    if (info && info.attendu) {
      const ok = finale && apos(finale) === apos(info.attendu);
      if (!ok) echecs++;
      console.log(`   attendu : ${info.attendu}  → ${ok ? 'OK' : 'ÉCHEC'}`);
    }
    console.log('');
  }
  console.log(echecs ? `${echecs} échec(s)` : 'Tous les résultats attendus sont obtenus.');
  process.exit(echecs ? 1 : 0);
})();
