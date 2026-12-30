// phrase.js : l'enchaînement français d'un aspect calculé (r.general, r.precis).
// Aucun mot du lexique ici : les formes des verbes et le genre des noms sont lus dans le dictionnaire,
// ou dans formes.js pour les verbes qui n'y ont pas d'entrée. Seule la grammaire est écrite ici.
// Une lettre ouverte est marquée ⟦o:X|…⟧, le nom ⟦p:Y|…⟧ : l'interface les encadre.
const GRAMMAIRE = typeof require !== 'undefined' ? require('./formes.js') : { FORMES, ATTRIBUTS, SANS_OBJET, SANS_OBJET_NEG, PRONOM_SANS_OBJET, OBJET_NOMME, PREPOSITION, A_LUI };
const voyelle = s => /^[aeiouyhéèêëàâîïôûœ]/i.test(s.replace(/⟦[^|]*\|/g, ''));
const LETTRE_SEULE = /^[XYZW]['’]*$/;
const PREPS = 'DE|À|AVEC|SUR|DANS|POUR|COMME|VERS|QUE';

// DC / PT au premier niveau (hors parenthèses)
function couper(t) {
  let p = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') p++; else if (t[i] === ')') p--;
    else if (p === 0 && (t.startsWith(' DC ', i) || t.startsWith(' PT ', i))) return { A: t.slice(0, i), c: t.substr(i + 1, 2), B: t.slice(i + 4) };
  }
  return null;
}

const formesDe = (v, dico) => (dico[v] && dico[v].formes) || GRAMMAIRE.FORMES[v] || null;
const commence = (t, k) => t === k || t.startsWith(k + ' ');
// Le plus long verbe connu par lequel t commence
function motEn(t, dico) {
  let k0 = null;
  for (const src of [dico, GRAMMAIRE.FORMES]) for (const k in src) if (commence(t, k) && formesDe(k, dico) && (!k0 || k.length > k0.length)) k0 = k;
  return k0;
}

function segment(t, M, dico, manque) {
  const s = { neg: false, perf: false, modal: null, prep: null, objet: null, objet2: null, encore: false, attribut: null };
  let m; t = t.trim();
  const nier = () => { if (/^NEG /.test(t)) { s.neg = !s.neg; t = t.slice(4); } };
  nier();
  if ((m = t.match(/^PERF ?\((.*)\)$/))) { s.perf = true; t = m[1].trim(); nier(); }
  if (M && commence(t, M)) { s.sujet = M; t = t.slice(M.length).trim(); }
  else if ((m = t.match(/^([XYZW]['’]*) (.*)$/))) { s.sujet = m[1]; t = m[2]; }
  else if ((m = motEn(t, dico)) && / ÊTRE /.test(t)) { s.sujet = m; s.sujetVerbe = true; t = t.slice(m.length).trim(); }     // REFUSER ÊTRE NORMAL
  else { manque.push(`sujet de « ${t} »`); return null; }
  nier();
  if (/^\(ENCORE\) /.test(t)) { s.encore = true; t = t.slice(9); }
  if ((m = t.match(/^(DEVOIR|POUVOIR|VOULOIR|AVOIR BESOIN DE) (?=\S)/)) && motEn(t.slice(m[0].length), dico) && t.slice(m[0].length) !== M) { s.modal = m[1]; t = t.slice(m[0].length); }
  if (GRAMMAIRE.ATTRIBUTS[t]) t = 'ÊTRE ' + t;                          // Y ENTIER
  const v = motEn(t, dico);
  if (!v) { manque.push(`formes de ${t.split(' (')[0]}`); return null; }
  s.verbe = v; t = t.slice(v.length).trim();
  if (/ À$/.test(v)) s.prep = 'À';                                      // FAIRE À Y
  if (v === 'ÊTRE' || v === 'RESTER') {
    const a = Object.keys(GRAMMAIRE.ATTRIBUTS).filter(k => commence(t, k)).sort((x, y) => y.length - x.length)[0];
    if (!a) { manque.push(`« ${v} ${t} »`); return null; }
    s.attribut = a; t = t.slice(a.length).trim();
  }
  if ((m = t.match(new RegExp(`^(${PREPS}) (.*)$`)))) { s.prep = m[1]; t = m[2]; }
  if (t && !t.startsWith('(')) {                                        // deux objets : Y À Z
    const un = M && commence(t, M) ? M : (t.match(/^[XYZW]['’]*(?= )/) || [null])[0];
    if (un && (m = t.slice(un.length).trim().match(new RegExp(`^(${PREPS}) (\\S.*)$`)))) { s.objet2 = { prep: m[1], tok: m[2] }; t = un; }
  }
  if (t) s.objet = t;
  if (s.objet && !s.prep && GRAMMAIRE.PREPOSITION[v]) s.prep = GRAMMAIRE.PREPOSITION[v];
  if (v === 'ASSIGNER' && s.objet2) [s.objet, s.prep, s.objet2] = [s.objet2.tok, null, { prep: 'À', tok: s.objet }];             // on assigne Y à X
  return s;
}

// de + le N → du N ; à + le → au ; de + voyelle → d’
function avecPrep(prep, txt) {
  if (!prep) return txt;
  const p = prep.toLowerCase(), m = txt.match(/^(⟦[^|]*\|)?(.*)$/), cadre = m[1] || '', mots = m[2];
  if (p === 'de' && /^le /.test(mots)) return 'du ' + cadre + mots.slice(3);
  if (p === 'à' && /^le /.test(mots)) return 'au ' + cadre + mots.slice(3);
  if ((p === 'de' || p === 'que') && voyelle(mots)) return p.slice(0, -1) + '’' + cadre + mots;
  return p + ' ' + cadre + mots;
}

// accompli : les verbes de l'acte (CHOIX : CHOISIR ; LIVRE : FAIRE, ÉCRIRE) ; l'acte est accompli, donc passé composé,
// et ce qui le précède est à l'imparfait : « avait peur de choisir, pourtant il a choisi »
// qui : { lettre, texte }, quand on sait qui est X (« celui qui décide »)
function phrase(aspect, nom, L, dico, aspectAdj, accompli, qui) {
  const M = (nom || '').toUpperCase(), manque = [], vus = new Set();
  const t = couper(aspect || '');
  if (!t) return { ok: false, manque: ['aspect illisible'] };
  // Deux exemplaires du même type (NOUVEAU) : « il y avait déjà un livre, pourtant il y a un autre livre »
  const ex = [t.A, t.B].map(x => (M ? x.replace(M, 'Y') : x).match(/^(PERF )?\(?([^'’()]+?)['’]+ ([^()]+?)\)?$/));
  if (ex[0] && ex[1]) {
    const g = M && dico[M] ? dico[M].genre : 'm', n = (nom || '').toLowerCase().replace(/ \(nom\)$/, '');
    if (!g) return { ok: false, manque: [`genre de ${M}`] };
    const un = M ? (g === 'f' ? 'une ' : 'un ') : '', o = M ? 'p' : 'o';
    const [a, b] = ex.map((m, i) => {
      const gn = `⟦${o}:${L || m[2]}|${M ? un + (i ? 'autre ' : '') + n : i ? 'autre chose' : 'quelque chose'}⟧`, f = formesDe(m[3], dico);
      if (m[3] === 'ÊTRE') return (m[1] ? 'il y avait ' : 'il y a ') + (i ? '' : 'déjà ') + gn;
      if (!f) { manque.push(`formes de ${m[3]}`); return ''; }
      return gn + ' ' + (m[1] ? f['passé composé'].replace(/^(s'est|est) (.*)$/, (x, v, p) => `${v} ${i ? '' : 'déjà '}${p}${M && g === 'f' ? 'e' : ''}`) : f['présent']).replace(/'/g, '’');
    });
    if (manque.length) return { ok: false, manque };
    const texte = `${a}, ${t.c === 'DC' ? 'donc' : 'pourtant'} ${b}.`.replace(/^(⟦[^|]*\|)?(\S)/, (m0, p, c) => (p || '') + c.toUpperCase());
    return { ok: true, texte, simple: texte.replace(/⟦[^|]*\|([^⟧]*)⟧/g, '$1') };
  }
  const genre = M && dico[M] ? dico[M].genre : null, etre = c => /^[XZ]/.test(c);
  const gn = () => {
    if (!genre) { manque.push(`genre de ${M}`); return '?'; }
    const n = nom.toLowerCase().replace(/ \(nom\)$/, '');
    return `⟦p:${L}|${voyelle(n) ? 'l’' : genre === 'f' ? 'la ' : 'le '}${n}⟧`;
  };
  const forme = (v, temps) => {
    const f = formesDe(v, dico);
    if (!f || !f[temps]) { manque.push(`${temps} de ${v}`); return '?'; }
    return f[temps].replace(/'/g, '’');
  };
  const personne = tok => (tok === M ? etre(L) : etre(tok));           // un être (lui) ou une chose (y, en)
  const compte = tok => (aspect.match(new RegExp(`(^|[ (])${tok}(?=[ )]|$)`, 'g')) || []).length;
  // Une lettre ouverte, à sa première mention
  const indefini = tok => {
    const autre = [...vus].some(x => x !== tok && LETTRE_SEULE.test(x) && etre(x) === etre(tok)); vus.add(tok);
    if (qui && tok === qui.lettre) return `⟦o:${tok}|${qui.texte}⟧`;
    return `⟦o:${tok}|${etre(tok) ? (autre ? 'quelqu’un d’autre' : 'quelqu’un') : autre ? 'autre chose' : 'quelque chose'}⟧`;
  };
  const nul = (tok, neg) => neg && LETTRE_SEULE.test(tok) && !vus.has(tok) && compte(tok) === 1 && !(qui && tok === qui.lettre);

  // Le sujet : { txt, f (féminin), vide (personne, rien), ce }
  function sujet(s, sub) {
    const tok = s.sujet;
    if (s.sujetVerbe) return { txt: 'ce', ce: true };
    if (tok === M) { const premier = !vus.has(M); if (!sub) vus.add(M); return { txt: premier || sub ? gn() : genre === 'f' ? 'elle' : 'il', f: genre === 'f' }; }
    if (sub && etre(tok)) { vus.add(tok); return { txt: `⟦o:${tok}|on⟧` }; }
    // NEG X ÊTRE MALADE : « quelqu’un n’est pas malade », et non « personne n’est malade »
    if (nul(tok, s.neg) && !s.attribut) { return { txt: `⟦o:${tok}|${etre(tok) ? 'personne' : 'rien'}⟧`, vide: true }; }
    if (!vus.has(tok)) return { txt: indefini(tok) };
    if (etre(tok)) return { txt: 'il' };
    return s.verbe === 'ÊTRE' && !s.modal ? { txt: 'ce', ce: true } : { txt: 'cela' };
  }

  // Ce qui suit le verbe : { cl : pronoms avant le verbe, apres : [groupes], rien }
  function complements(s) {
    const cl = [], apres = []; let rien = false;
    const place = (tok, prep, second) => {
      if (tok === M && !vus.has(M)) { vus.add(M); const sur = !prep && GRAMMAIRE.OBJET_NOMME[s.verbe]; apres.push(sur ? `${sur} ${gn()}` : avecPrep(prep, gn())); return; }
      if (tok !== M && !LETTRE_SEULE.test(tok)) {
        if (formesDe(tok, dico) && GRAMMAIRE.PRONOM_SANS_OBJET[tok]) { apres.push(`${prep ? prep.toLowerCase() + ' ' : ''}${GRAMMAIRE.PRONOM_SANS_OBJET[tok]} ${forme(tok, 'infinitif')}`); return; }
        if (formesDe(tok, dico)) { apres.push(avecPrep(prep, forme(tok, 'infinitif'))); return; }
        manque.push(`« ${tok} »`); return;
      }
      if (!second && !prep && nul(tok, s.neg)) { vus.add(tok); if (etre(tok)) apres.push('⟦o:' + tok + '|personne⟧'); rien = etre(tok) ? 'personne' : 'rien'; return; }
      if (!vus.has(tok)) { apres.push(avecPrep(prep, indefini(tok))); return; }
      const f = tok === M && genre === 'f', lui = f ? 'elle' : 'lui';     // déjà nommé : un pronom
      if (!prep) cl.push(f && !GRAMMAIRE.OBJET_NOMME[s.verbe] ? 'la' : 'le');
      else if (prep === 'DE') { if (personne(tok)) apres.push(avecPrep('DE', lui)); else cl.push('en'); }
      else if (prep === 'À') { if (!personne(tok)) cl.push('y'); else if (GRAMMAIRE.A_LUI.includes(s.verbe) || s.attribut) apres.push('à ' + lui); else cl.push('lui'); }
      else if (prep === 'COMME') apres.push('comme ' + (tok === M ? gn() : 'tel'));
      else apres.push(prep.toLowerCase() + ' ' + (personne(tok) ? lui : 'cela'));
    };
    const o = s.objet;
    if (!o) {
      if (s.verbe === 'FAIRE') { if (vus.has('∅')) cl.push('le'); else { vus.add('∅'); apres.push('quelque chose'); } }
      else if (s.neg && GRAMMAIRE.SANS_OBJET_NEG[s.verbe]) rien = GRAMMAIRE.SANS_OBJET_NEG[s.verbe];
      else if (GRAMMAIRE.PRONOM_SANS_OBJET[s.verbe]) cl.push(GRAMMAIRE.PRONOM_SANS_OBJET[s.verbe]);
      else if (GRAMMAIRE.SANS_OBJET[s.verbe]) apres.push(GRAMMAIRE.SANS_OBJET[s.verbe]);
    } else if (o.startsWith('(') && o.endsWith(')')) {                  // une proposition
      const p = segment(o.slice(1, -1), M, dico, manque); if (!p) return { cl, apres: ['?'] };
      if (p.sujet === s.sujet) {                                        // même sujet : de + infinitif
        const pa = (aspectAdj || '').match(new RegExp(s.verbe + ' (DE|À) '));
        apres.push(avecPrep(pa ? pa[1] : null, groupe(p, 'infinitif', {}, complements(p))));
      } else {                                                          // autre sujet : que + subjonctif
        const su = sujet(p, true), c = complements(p); if (p.sujet !== M) vus.delete(M);
        apres.push((voyelle(su.txt) ? 'qu’' : 'que ') + su.txt + ' ' + groupe(p, 'subjonctif', su, c));
      }
    } else { place(o, s.prep, false); if (s.objet2) place(s.objet2.tok, s.objet2.prep, true); }
    return { cl, apres, rien };
  }

  // Le verbe avec ses pronoms, sa négation, son attribut et ses compléments
  function groupe(s, temps, su, c) {
    const colle = (p, w) => (/^(le|la)$/.test(p) && voyelle(w) ? 'l’' + w : p + ' ' + w);
    const pronoms = f => {                                              // « s’inquiète » + en → « s’en inquiète »
      const r = f.match(/^(s’|se )(.*)$/); let w = r ? r[2] : f;
      for (const p of [...c.cl].reverse()) w = colle(p, w);
      return r ? (voyelle(w) ? 's’' : 'se ') + w : w;
    };
    const oblige = s.modal === 'DEVOIR' && s.neg, pas = su.vide ? (s.encore ? 'encore' : '') : c.rien === 'rien' ? 'rien' : c.rien ? '' : s.encore ? 'pas encore' : 'pas';
    let txt;
    if (temps === 'infinitif') { const f = pronoms(forme(s.verbe, 'infinitif')); txt = s.neg ? `ne ${pas} ${f}` : f; }
    else {
      const inf = s.modal ? pronoms(forme(s.verbe, 'infinitif')) : '';
      const v = s.modal ? forme(oblige ? '(OBLIGÉ)' : s.modal, temps) : pronoms(forme(s.verbe, temps));
      if (!s.neg) txt = v;
      else {                                                            // ne … pas autour du verbe conjugué et de ses pronoms
        const mots = v.split(' '); let k = 1; while (/^(s’en|s’y|se|le|la|lui|en|y)$/.test(mots[k - 1]) && k < mots.length) k++;
        const tete = mots.slice(0, k).join(' '), fin = mots.slice(k).join(' ');
        txt = [(voyelle(tete) ? 'n’' : 'ne ') + tete, pas, fin].filter(Boolean).join(' ');
        if (s.verbe !== 'ÊTRE') txt = txt.replace(/ pas (un|une|du|des|de la) (\S+)/, (m0, a, w) => ` pas ${voyelle(w) ? 'd’' : 'de '}${w}`);
      }
      if (inf) txt = txt.replace(/ de$/, voyelle(inf) ? ' d’' : ' de ') + (/ de$/.test(txt) ? '' : ' ') + inf;
    }
    if (s.attribut) txt += ' ' + GRAMMAIRE.ATTRIBUTS[s.attribut][su.f ? 1 : 0];
    return [txt, ...c.apres].join(' ');
  }

  const estActe = s => !!accompli && accompli.includes(s.verbe) && !s.modal;
  const rendre = (texte, avantActe) => {
    const s = segment(texte, M, dico, manque); if (!s) return null;
    const su = sujet(s, false), c = complements(s);
    const g = groupe(s, s.perf || estActe(s) ? 'passé composé' : avantActe ? 'imparfait' : 'présent', su, c);
    return su.ce && voyelle(g) ? 'c’' + g : su.txt + ' ' + g;
  };
  const sB = accompli ? segment(t.B, M, dico, []) : null;
  const a = rendre(t.A, !!sB && estActe(sB)), b = rendre(t.B);
  if (!a || !b || manque.length) return { ok: false, manque: [...new Set(manque)] };
  const texte = `${a}, ${t.c === 'DC' ? 'donc' : 'pourtant'} ${b}.`.replace(/^(⟦[^|]*\|)?(\S)/, (m0, p, c) => (p || '') + c.toUpperCase());
  return { ok: true, texte, simple: texte.replace(/⟦[^|]*\|([^⟧]*)⟧/g, '$1') };
}
// Quand X est celui du verbe (« décision prudente ») : « celui qui décide »
function quiEstX(calcul, dico) {
  if (!calcul.duVerbe) return null;
  const f = formesDe(calcul.duVerbe.verbe, dico);
  return { lettre: calcul.duVerbe.cellule, texte: f ? `celui qui ${f['présent'].replace(/'/g, '’')}` : `l’être que désigne ${calcul.duVerbe.verbe}` };
}
if (typeof module !== 'undefined') module.exports = { phrase, quiEstX };
