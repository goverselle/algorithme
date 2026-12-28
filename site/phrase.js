// phrase.js : la phrase française d'un aspect calculé (r.general, r.precis).
// Aucun mot du lexique ici : les formes des verbes (champ « formes » : présent, imparfait, passé composé,
// subjonctif, infinitif) et le genre des noms (champ « genre ») sont lus dans le dictionnaire.
// Seule la grammaire est écrite : articles, pronoms, ne… pas, que, de, à.
// Une lettre ouverte est marquée ⟦o:X|…⟧, le nom ⟦p:Y|…⟧ : l'interface les encadre.
const voyelle = s => /^[aeiouyhéèêëàâîïôûœ]/i.test(s.replace(/⟦[^|]*\|/g, ''));
const LETTRE_SEULE = /^[XYZW]['’]*$/;

// DC / PT au premier niveau (hors parenthèses)
function couper(t) {
  let p = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') p++; else if (t[i] === ')') p--;
    else if (p === 0 && (t.startsWith(' DC ', i) || t.startsWith(' PT ', i))) return { A: t.slice(0, i), c: t.substr(i + 1, 2), B: t.slice(i + 4) };
  }
  return null;
}

// Le plus long mot du dictionnaire par lequel t commence (avec ou sans formes)
function motEn(t, dico, avecFormes) {
  let k0 = null;
  for (const k in dico) if ((!avecFormes || dico[k].formes) && (t === k || t.startsWith(k + ' ')) && (!k0 || k.length > k0.length)) k0 = k;
  return k0;
}

function segment(t, M, dico, manque) {
  const s = { neg: false, perf: false, modal: null, prep: null, objet: null };
  let m; t = t.trim();
  if (/^NEG /.test(t)) { s.neg = true; t = t.slice(4); }
  if ((m = t.match(/^PERF ?\((.*)\)$/))) { s.perf = true; t = m[1].trim(); if (/^NEG /.test(t)) { s.neg = !s.neg; t = t.slice(4); } }
  if (M && (t === M || t.startsWith(M + ' '))) { s.sujet = M; t = t.slice(M.length).trim(); }
  else if ((m = t.match(/^([XYZW]['’]*) (.*)$/))) { s.sujet = m[1]; t = m[2]; }
  else { manque.push(`sujet de « ${t} »`); return null; }
  if (/^NEG /.test(t)) { s.neg = !s.neg; t = t.slice(4); }
  if ((m = t.match(/^(DEVOIR|POUVOIR|VOULOIR) (?=\S)/))) { s.modal = m[1]; t = t.slice(m[0].length); }
  const v = motEn(t, dico, true);
  if (!v) { manque.push(`formes de ${motEn(t, dico, false) || t.split(' (')[0]}`); return null; }
  s.verbe = v; t = t.slice(v.length).trim();
  if ((m = t.match(/^(DE|À|AVEC|SUR|DANS) (.*)$/))) { s.prep = m[1]; t = m[2]; }
  if (t) s.objet = t;
  return s;
}

// de + le N → du N ; à + le → au ; de + voyelle → d’
function avecPrep(prep, txt) {
  if (!prep) return txt;
  const p = prep.toLowerCase(), m = txt.match(/^(⟦[^|]*\|)?(.*)$/), cadre = m[1] || '', mots = m[2];
  if (p === 'de' && /^le /.test(mots)) return 'du ' + cadre + mots.slice(3);
  if (p === 'à' && /^le /.test(mots)) return 'au ' + cadre + mots.slice(3);
  if (p === 'de' && voyelle(mots)) return 'd’' + cadre + mots;
  return p + ' ' + cadre + mots;
}

// accompli : les verbes de l'acte (CHOIX : CHOISIR ; LIVRE : FAIRE, ÉCRIRE) ; l'acte est accompli, donc passé composé,
// et ce qui le précède est à l'imparfait : « avait peur de choisir, pourtant il a choisi »
function phrase(aspect, nom, L, dico, aspectAdj, accompli) {
  const M = (nom || '').toUpperCase(), manque = [], vus = new Set();
  const t = couper(aspect || '');
  if (!t) return { ok: false, manque: ['aspect illisible'] };
  const genre = M && dico[M] ? dico[M].genre : null;
  const gn = () => {
    if (!genre) { manque.push(`genre de ${M}`); return '?'; }
    const n = nom.toLowerCase();
    return `⟦p:${L}|${voyelle(n) ? 'l’' : genre === 'f' ? 'la ' : 'le '}${n}⟧`;
  };
  const forme = (v, temps) => {
    const f = dico[v] && dico[v].formes && dico[v].formes[temps];
    if (!f) { manque.push(`${temps} de ${v}`); return '?'; }
    return f;
  };
  const il = () => (genre === 'f' ? 'elle' : 'il');

  function sujet(tok, sub) {
    const premier = !vus.has(tok); vus.add(tok);
    if (tok === M) return premier ? gn() : il();
    if (/^[XZ]/.test(tok)) return sub ? `⟦o:${tok}|on⟧` : premier ? `⟦o:${tok}|quelqu’un⟧` : 'il';
    return premier ? `⟦o:${tok}|quelque chose⟧` : 'il';
  }

  // Le verbe conjugué, avec un pronom complément éventuel et la négation
  function verbe(s, temps, clitique) {
    const v = s.modal ? `${forme(s.modal, temps)} ${forme(s.verbe, 'infinitif')}` : forme(s.verbe, temps);
    const elide = (c, w) => (c === 'le' || c === 'la') && voyelle(w) ? 'l’' + w : c + ' ' + w;
    if (temps === 'infinitif') return (s.neg ? 'ne pas ' : '') + (clitique ? elide(clitique, v) : v);
    const [premier, ...reste] = v.split(' ');
    let tete = clitique ? elide(clitique, premier) : premier;
    if (s.neg) tete = (voyelle(tete) ? 'n’' : 'ne ') + tete + ' pas';
    return [tete, ...reste].join(' ');
  }

  // Ce qui suit le verbe : { clitique } ou { apres }
  function objet(s) {
    const o = s.objet;
    if (!o) return {};
    if (o.startsWith('(') && o.endsWith(')')) {                       // une proposition
      const p = segment(o.slice(1, -1), M, dico, manque); if (!p) return { apres: '?' };
      if (p.sujet === s.sujet) {                                       // même sujet : de + infinitif
        const pa = (aspectAdj || '').match(new RegExp(s.verbe + ' (DE|À) '));
        const ob = objet(p);
        return { apres: avecPrep(pa ? pa[1] : null, verbe(p, 'infinitif', ob.clitique) + (ob.apres ? ' ' + ob.apres : '')) };
      }
      const su = sujet(p.sujet, true), ob = objet(p);                  // autre sujet : que + subjonctif
      return { apres: (voyelle(su) ? 'qu’' : 'que ') + su + ' ' + verbe(p, 'subjonctif', ob.clitique) + (ob.apres ? ' ' + ob.apres : '') };
    }
    if (o === M) return { apres: avecPrep(s.prep, gn()) };            // le nom : toujours nommé
    if (LETTRE_SEULE.test(o)) {
      const premier = !vus.has(o); vus.add(o);
      if (premier) return { apres: avecPrep(s.prep, `⟦o:${o}|${/^[XZ]/.test(o) ? 'quelqu’un' : 'quelque chose'}⟧`) };
      return { clitique: s.prep === 'DE' ? 'en' : s.prep ? 'lui' : 'le' };
    }
    if (dico[o] && dico[o].formes) return { apres: avecPrep(s.prep, forme(o, 'infinitif')) };   // un verbe
    manque.push(`« ${o} »`); return { apres: '?' };
  }

  const estActe = s => !!accompli && accompli.includes(s.verbe) && !s.modal;
  const rendre = (texte, avantActe) => {
    const s = segment(texte, M, dico, manque); if (!s) return null;
    const su = sujet(s.sujet, false), ob = objet(s);
    return su + ' ' + verbe(s, s.perf || estActe(s) ? 'passé composé' : avantActe ? 'imparfait' : 'présent', ob.clitique) + (ob.apres ? ' ' + ob.apres : '');
  };
  const sB = accompli ? segment(t.B, M, dico, []) : null;
  const a = rendre(t.A, !!sB && estActe(sB)), b = rendre(t.B);
  if (!a || !b || manque.length) return { ok: false, manque: [...new Set(manque)] };
  const texte = `${a}, ${t.c === 'DC' ? 'donc' : 'pourtant'} ${b}.`.replace(/^(⟦[^|]*\|)?(\S)/, (m0, p, c) => (p || '') + c.toUpperCase());
  return { ok: true, texte, simple: texte.replace(/⟦[^|]*\|([^⟧]*)⟧/g, '$1') };
}
if (typeof module !== 'undefined') module.exports = { phrase };
