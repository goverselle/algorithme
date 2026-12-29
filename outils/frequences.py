#!/usr/bin/env python3
"""Fréquence de chaque syntagme dans les livres français (Google Books Ngram, 1980-2019) -> donnees/frequences.json
Sert seulement à trier la liste des échecs ; le calcul du sens ne la lit pas.
Relancer après l'ajout d'un nom ou d'un adjectif : seuls les syntagmes nouveaux sont mesurés.
Usage : python3 outils/frequences.py [dictionnaire.json]"""
import json, os, re, sys, time, urllib.parse, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, '..', 'donnees', 'frequences.json')
DICO = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/Documents/dictionnaire/data/dictionnaire.json')
LOT, DUREE = 250, 50                      # formes par demande ; secondes au plus par lancement (relancer pour continuer)

FEM = {'ancien': 'ancienne', 'bas': 'basse', 'beau': 'belle', 'cher': 'chère', 'cool': 'cool', 'gratuit': 'gratuite', 'jaloux': 'jalouse',
       'nouveau': 'nouvelle', 'débiteur': 'débitrice', 'vieillot': 'vieillotte', 'précis': 'précise'}
# adjectifs qui se mettent aussi avant le nom
AVANT = {'ancien', 'bas', 'beau', 'cher', 'courageux', 'curieux', 'dangereux', 'difficile', 'douloureux', 'délicieux', 'grave', 'généreux', 'habituel', 'haut', 'important',
         'interminable', 'inutile', 'lent', 'libre', 'monotone', 'nouveau', 'parfait', 'pauvre', 'possible', 'probable', 'riche', 'étrange', 'prudent', 'précieux'}
INVARIABLES = {'bon marché', 'en bonne santé', 'cool'}
def feminin(a):
    if a in INVARIABLES or a.endswith('e'): return a
    if a in FEM: return FEM[a]
    if a.endswith('eux'): return a[:-1] + 'se'
    if a.endswith('er'): return a[:-2] + 'ère'
    if a.endswith('el'): return a + 'le'
    return a + 'e'
def pluriel(m):
    if m in INVARIABLES or m[-1] in 'sxz': return m
    if m.endswith('al'): return m[:-2] + 'aux'
    if m.endswith('eau'): return m + 'x'
    return m + 's'
def formes(nom, genre, adj):
    n = re.sub(r'\s*\(.*', '', nom); a = feminin(adj) if genre == 'f' else adj; np, ap = pluriel(n), pluriel(a)
    # « être important » serait l'infinitif : on demande « un être important »
    f = [('un être ' if n == 'être' else n + ' ') + a, np + ' ' + ap]
    if adj in AVANT:
        devant = {'beau': 'bel', 'nouveau': 'nouvel'}.get(a, a) if n[0] in 'aeéêiouh' else a
        f += [devant + ' ' + n, ap + ' ' + np]
    return sorted(set(f))
def demander(lot):
    u = 'https://books.google.com/ngrams/json?' + urllib.parse.urlencode({'content': ','.join(lot), 'year_start': 1980, 'year_end': 2019, 'corpus': 'fr', 'smoothing': 0})
    for essai in range(4):
        if time.time() > FIN: return None
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=40) as r: d = json.load(r)
            time.sleep(1.5)               # Google limite le rythme
            v = {f: 0 for f in lot}
            for x in d: v[x['ngram']] = sum(x['timeseries']) / len(x['timeseries']) * 1e9     # occurrences par milliard de mots
            return v
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503): print('HTTP', e.code, lot[:2]); return None
            print('attente', e.code); time.sleep(8 * (essai + 1))
        except Exception as e: print('erreur', e); time.sleep(2)
    return None
if __name__ == '__main__':
    FIN = time.time() + DUREE
    J = json.load(open(DICO))
    mots = lambda c: [e for e in J if any(x.get('categorie') == c for x in e['signification'].get('interne') or [])]
    couples = {f"{n['headword'].lower()}+{a['headword'].lower()}": formes(n['headword'].lower(), n.get('genre'), a['headword'].lower())
               for n in mots('nom') for a in mots('adjectif') if n is not a}
    seuls = {'=' + re.sub(r'\s*\(.*', '', e['headword'].lower()): [re.sub(r'\s*\(.*', '', e['headword'].lower())] for c in ('nom', 'adjectif') for e in mots(c)}
    couples.update(seuls)                 # '=mot' : le mot seul, pour départager les syntagmes jamais rencontrés
    F = json.load(open(SORTIE)) if os.path.exists(SORTIE) else {}
    brut = os.environ.get('NGRAM_CACHE'); V = json.load(open(brut)) if brut and os.path.exists(brut) else {}
    reste = sorted({f for k, fs in couples.items() if k not in F for f in fs} - set(V))
    print(len(couples), 'à mesurer,', len(reste), 'formes à demander')
    with ThreadPoolExecutor(1) as p:
        for v in p.map(demander, [reste[i:i + LOT] for i in range(0, len(reste), LOT)]):
            if v: V.update(v)
    if brut: json.dump(V, open(brut, 'w'), ensure_ascii=False)
    for k, fs in couples.items():
        if k not in F and all(f in V for f in fs): F[k] = float('%.3g' % sum(V[f] for f in fs))
    json.dump(dict(sorted(F.items())), open(SORTIE, 'w'), ensure_ascii=False, indent=0)
    print(sum(k in F for k in couples), 'mesurés sur', len(couples), ';', sum(1 for k in couples if F.get(k)), 'rencontrés')
