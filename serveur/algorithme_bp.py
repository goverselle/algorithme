"""
Site « algorithme » : nom + adjectif → aspect fils (TBS).

Blueprint Flask monté sur /algorithme. Il sert les pages du dossier site/ et
une petite API :

- les mots viennent du dictionnaire en ligne (lecture seule), relu toutes les
  heures (et sur demande) ;
- la liste de départ et la table de conjugaison sont dans donnees/ ;
- ses syntagmes ajoutés et ses avis sont dans un fichier hors du dépôt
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
    for k in ("syntagmes", "notes"):
        s.setdefault(k, {})
    return s


# ---------------------------------------------------------------- dictionnaire

def dictionnaire(forcer=False):
    """Le dictionnaire, relu en ligne si le cache a plus d'une heure."""
    with _verrou:
        cache = _lire(CACHE, None)
        if cache and not forcer and time.time() - cache.get("lu", 0) < SYNC_S:
            return cache
        try:
            with urllib.request.urlopen(DICO_URL, timeout=20) as r:
                entrees = json.loads(r.read().decode("utf-8"))
            cache = {"lu": time.time(), "entrees": entrees, "erreur": None}
            _ecrire(CACHE, cache)
        except Exception as ex:          # hors ligne : on garde la dernière copie
            if cache:
                cache["erreur"] = str(ex)
                return cache
            return {"lu": 0, "entrees": [], "erreur": str(ex)}
        return cache


# ---------------------------------------------------------------- droits

def _connectee():
    # en local (ALGO_LOCAL=1), pas de mot de passe
    return bool(session.get("algo_ok")) or os.environ.get("ALGO_LOCAL") == "1"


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
        "dictionnaire": d["entrees"], "lu": d["lu"], "erreur": d.get("erreur"),
        "depart": _lire(os.path.join(DONNEES, "depart.json"), {}),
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


@algorithme.post("/api/syntagme")
def syntagme():
    """Ajoute un syntagme (nom + adjectif) à la liste."""
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}
    nom = str(b.get("nom", "")).strip().lower()[:60]
    adj = str(b.get("adjectif", "")).strip().lower()[:60]
    if not adj:
        return jsonify({"erreur": "adjectif requis"}), 400

    def f(s):
        s["syntagmes"][f"{nom}+{adj}"] = {"nom": nom, "adjectif": adj, "quand": time.strftime("%Y-%m-%d %H:%M")}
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
