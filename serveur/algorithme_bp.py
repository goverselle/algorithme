"""
Site « algorithme » : nom + adjectif → aspect fils (TBS).

Blueprint Flask monté sur /algorithme. Il sert les pages du dossier site/ et
une petite API :

- les mots viennent du dictionnaire en ligne (lecture seule), relu toutes les
  heures (et sur demande) ;
- les propositions de Claude (donnees/propositions.json, donnees/predicats.json)
  sont marquées « à valider » ;
- ses ajouts, validations, notes et demandes sont dans un fichier hors du dépôt
  (ALGO_STORE, par défaut ../algorithme_store.json), jamais écrasé par une mise à jour.

L'écriture est protégée par le mot de passe ALGO_PASSWORD (variable
d'environnement). Sans lui, le site est en lecture seule.
"""

import hmac
import json
import os
import threading
import time
import urllib.request

from flask import Blueprint, jsonify, request, send_from_directory, session

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)
SITE = os.path.join(RACINE, "site")
DONNEES = os.path.join(RACINE, "donnees")

DICO_URL = os.environ.get(
    "ALGO_DICO_URL",
    "https://raw.githubusercontent.com/goverselle/dictionnaryTBS/main/data/dictionnaire.json")
STORE = os.environ.get("ALGO_STORE", os.path.join(os.path.dirname(RACINE), "algorithme_store.json"))
CACHE = os.environ.get("ALGO_CACHE", os.path.join(os.path.dirname(RACINE), "algorithme_dico_cache.json"))
SYNC_S = 3600          # relecture du dictionnaire : toutes les heures

algorithme = Blueprint("algorithme", __name__, url_prefix="/algorithme")
_verrou = threading.Lock()


# ---------------------------------------------------------------- stockage

def _lire(chemin, defaut):
    try:
        with open(chemin, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return defaut


def _ecrire(chemin, donnees):
    tmp = chemin + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(donnees, f, ensure_ascii=False, indent=1)
    os.replace(tmp, chemin)


def _store():
    s = _lire(STORE, {})
    for k in ("valides", "ajouts", "notes", "demandes", "paires", "predicats"):
        s.setdefault(k, {})
    return s


# ---------------------------------------------------------------- dictionnaire

def _extraire(entrees):
    """Noms et adjectifs du dictionnaire, aspects exacts (astérisques retirés)."""
    noms, adjectifs = {}, {}
    for e in entrees:
        for i, a in enumerate(e.get("signification", {}).get("interne", [])):
            cat = a.get("categorie")
            if cat not in ("nom", "adjectif"):
                continue
            mot = e["headword"].lower()
            fiche = {"mot": mot, "aspect": a["aspect"].replace("*", ""),
                     "cellules": a.get("cellules") or [], "etat": "dictionnaire",
                     "aspect_n": i + 1}
            cible = noms if cat == "nom" else adjectifs
            cible.setdefault(mot, fiche)       # un mot à plusieurs aspects : le premier
    return {"noms": noms, "adjectifs": adjectifs}


def dictionnaire(forcer=False):
    """Le dictionnaire, relu en ligne si le cache a plus d'une heure."""
    with _verrou:
        cache = _lire(CACHE, None)
        if cache and not forcer and time.time() - cache.get("lu", 0) < SYNC_S:
            return cache
        try:
            with urllib.request.urlopen(DICO_URL, timeout=20) as r:
                entrees = json.loads(r.read().decode("utf-8"))
            cache = {"lu": time.time(), "entrees": len(entrees), **_extraire(entrees), "erreur": None}
            _ecrire(CACHE, cache)
        except Exception as ex:          # hors ligne : on garde la dernière copie
            if cache:
                cache["erreur"] = str(ex)
                return cache
            return {"lu": 0, "entrees": 0, "noms": {}, "adjectifs": {}, "erreur": str(ex)}
        return cache


# ---------------------------------------------------------------- droits

def _connectee():
    return bool(session.get("algo_ok"))


def _exige():
    if not _connectee():
        return jsonify({"erreur": "Mot de passe requis."}), 401
    return None


@algorithme.post("/api/connexion")
def connexion():
    attendu = os.environ.get("ALGO_PASSWORD", "")
    donne = (request.get_json(silent=True) or {}).get("mot_de_passe", "")
    if not attendu:
        return jsonify({"erreur": "Aucun mot de passe n'est réglé sur le serveur : site en lecture seule."}), 403
    if hmac.compare_digest(attendu.encode(), str(donne).encode()):
        session["algo_ok"] = True
        return jsonify({"ok": True})
    return jsonify({"erreur": "Mot de passe incorrect."}), 401


@algorithme.post("/api/deconnexion")
def deconnexion():
    session.pop("algo_ok", None)
    return jsonify({"ok": True})


# ---------------------------------------------------------------- lecture

@algorithme.get("/api/donnees")
def donnees():
    d = dictionnaire(forcer=request.args.get("sync") == "1")
    return jsonify({
        "dictionnaire": {"noms": d["noms"], "adjectifs": d["adjectifs"], "lu": d["lu"],
                         "entrees": d["entrees"], "erreur": d.get("erreur")},
        "propositions": _lire(os.path.join(DONNEES, "propositions.json"), {}),
        "predicats": _lire(os.path.join(DONNEES, "predicats.json"), {}),
        "formes": _lire(os.path.join(DONNEES, "formes.json"), {}),
        "store": _store(),
        "connectee": _connectee(),
    })


@algorithme.get("/api/export")
def export():
    r = jsonify(_store())
    r.headers["Content-Disposition"] = "attachment; filename=algorithme_export.json"
    return r


# ---------------------------------------------------------------- écriture

def _modifier(fonction):
    with _verrou:
        s = _store()
        fonction(s)
        _ecrire(STORE, s)
        return s


@algorithme.post("/api/demande")
def demande():
    """Un mot cherché mais absent (public : ne fait que compter)."""
    b = request.get_json(silent=True) or {}
    mot = str(b.get("mot", "")).strip().lower()[:60]
    cat = b.get("categorie") if b.get("categorie") in ("nom", "adjectif") else "?"
    if not mot:
        return jsonify({"erreur": "mot vide"}), 400

    def f(s):
        cle = f"{cat}:{mot}"
        d = s["demandes"].setdefault(cle, {"mot": mot, "categorie": cat, "fois": 0})
        d["fois"] += 1
        d["dernier"] = time.strftime("%Y-%m-%d %H:%M")
    _modifier(f)
    return jsonify({"ok": True})


@algorithme.post("/api/paire")
def paire():
    """Une paire étudiée (public : garde la trace des combinaisons essayées)."""
    b = request.get_json(silent=True) or {}
    nom, adj = str(b.get("nom", ""))[:60], str(b.get("adjectif", ""))[:60]
    if not nom or not adj:
        return jsonify({"erreur": "paire incomplète"}), 400

    def f(s):
        p = s["paires"].setdefault(f"{nom}+{adj}", {"nom": nom, "adjectif": adj, "vue": 0})
        p["vue"] += 1
        p["statut"] = str(b.get("statut", ""))[:30]
        p["fils"] = [str(x)[:300] for x in (b.get("fils") or [])][:4]
        p["dernier"] = time.strftime("%Y-%m-%d %H:%M")
    _modifier(f)
    return jsonify({"ok": True})


@algorithme.post("/api/note")
def note():
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}
    cle = str(b.get("cle", ""))[:130]
    if b.get("avis") not in ("juste", "faux", "à revoir", ""):
        return jsonify({"erreur": "avis inconnu"}), 400

    def f(s):
        s["notes"][cle] = {"avis": b.get("avis"), "commentaire": str(b.get("commentaire", ""))[:2000],
                           "quand": time.strftime("%Y-%m-%d %H:%M")}
    return jsonify(_modifier(f)["notes"][cle])


CHAMPS = ("aspect", "cellules", "chaine", "verbe_propre", "verbe_usage", "genre", "feminin")


@algorithme.post("/api/mot")
def mot():
    """Ajout d'un mot absent du dictionnaire, ou validation / correction des
    informations proposées (cellule, chaîne, verbe propre…). L'aspect d'un mot
    du dictionnaire n'est jamais modifié ici."""
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}
    cat = b.get("categorie")
    m = str(b.get("mot", "")).strip().lower()[:60]
    if cat not in ("nom", "adjectif") or not m:
        return jsonify({"erreur": "catégorie (nom/adjectif) et mot requis"}), 400
    fiche = {k: b[k] for k in CHAMPS if k in b}
    d = dictionnaire()
    du_dico = m in d["noms" if cat == "nom" else "adjectifs"]
    if du_dico:
        fiche.pop("aspect", None)          # l'aspect du dictionnaire est prioritaire
    cle = f"{cat}:{m}"

    def f(s):
        cible = s["valides"] if du_dico else s["ajouts"]
        ancien = cible.get(cle, {})
        cible[cle] = {**ancien, **fiche, "mot": m, "categorie": cat,
                      "quand": time.strftime("%Y-%m-%d %H:%M")}
        s["demandes"].pop(cle, None)
    s = _modifier(f)
    return jsonify((s["valides"] if du_dico else s["ajouts"])[cle])


@algorithme.post("/api/predicats")
def predicats():
    """Validation ou correction de la pyramide et des demandes."""
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}

    def f(s):
        s["predicats"] = {k: b[k] for k in ("pyramide", "demandes", "valide") if k in b}
        s["predicats"]["quand"] = time.strftime("%Y-%m-%d %H:%M")
    return jsonify(_modifier(f)["predicats"])


# ---------------------------------------------------------------- pages

@algorithme.get("/")
def accueil():
    r = send_from_directory(SITE, "index.html")
    r.headers["Cache-Control"] = "no-cache"
    return r


@algorithme.get("/<path:nom>")
def fichier(nom):
    r = send_from_directory(SITE, nom)
    r.headers["Cache-Control"] = "no-cache"
    return r
