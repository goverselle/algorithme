"""
Site « algorithme » : nom + adjectif → aspect fils (TBS).

Blueprint Flask monté sur /algorithme. Il sert les pages du dossier site/ et
une petite API :

- la page lit le dictionnaire directement sur GitHub (lecture seule) ; /api/dico
  en garde une copie de secours ;
- la liste des syntagmes est dans donnees/depart.json ; tout le reste vient du dictionnaire ;
- ses syntagmes ajoutés et ses avis sont dans un fichier hors du dépôt
  (ALGO_STORE, par défaut ../algorithme_store.json), jamais écrasé par une mise à jour.

L'écriture est réservée au compte professeur du site (même session, page /login)
ou au mot de passe ALGO_PASSWORD (variable d'environnement), s'il est réglé.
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
DICO_API = os.environ.get(
    "ALGO_DICO_API",
    "https://api.github.com/repos/goverselle/dictionnaryTBS/contents/data/dictionnaire.json")
STORE = os.environ.get("ALGO_STORE", os.path.join(os.path.dirname(RACINE), "algorithme_store.json"))
CACHE = os.environ.get("ALGO_CACHE", os.path.join(os.path.dirname(RACINE), "algorithme_dico_cache.json"))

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
    for k in ("syntagmes", "notes", "decisions"):
        s.setdefault(k, {})
    return s


# ---------------------------------------------------------------- dictionnaire

def dictionnaire():
    """Le dictionnaire, relu sur GitHub à chaque ouverture de la page.
    L'API de GitHub donne la dernière version poussée ; raw.githubusercontent
    (jusqu'à 5 min de retard) ne sert qu'en secours. Hors ligne, on garde la dernière copie lue."""
    with _verrou:
        try:
            req = urllib.request.Request(DICO_API, headers={"Accept": "application/vnd.github.raw",
                                                            "User-Agent": "algorithme-tbs"})
            try:
                with urllib.request.urlopen(req, timeout=20) as r:
                    entrees = json.loads(r.read().decode("utf-8"))
            except Exception:              # API indisponible (quota) : la copie raw
                with urllib.request.urlopen(f"{DICO_URL}?t={int(time.time())}", timeout=20) as r:
                    entrees = json.loads(r.read().decode("utf-8"))
            cache = {"lu": time.time(), "entrees": entrees, "erreur": None}
            _ecrire(CACHE, cache)
            return cache
        except Exception as ex:
            cache = _lire(CACHE, None)
            if cache:
                cache["erreur"] = str(ex)
                return cache
            return {"lu": 0, "entrees": [], "erreur": str(ex)}


# ---------------------------------------------------------------- droits

def _connectee():
    # le compte professeur du site (rôle teacher), le mot de passe ALGO_PASSWORD, ou le site en local (ALGO_LOCAL=1)
    return session.get("role") == "teacher" or bool(session.get("algo_ok")) or os.environ.get("ALGO_LOCAL") == "1"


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
    """Ce qui est propre au site. Le dictionnaire, lui, est lu par la page
    directement sur GitHub (voir /api/dico pour la copie de secours)."""
    r = jsonify({
        "depart": _lire(os.path.join(DONNEES, "depart.json"), {}),
        "frequences": _lire(os.path.join(DONNEES, "frequences.json"), {}),
        "store": _store(),
        "connectee": _connectee(),
    })
    r.headers["Cache-Control"] = "no-store"
    return r


@algorithme.get("/api/dico")
def dico():
    """Copie de secours du dictionnaire, si GitHub ne répond pas au navigateur."""
    d = dictionnaire()
    r = jsonify({"entrees": d["entrees"], "lu": d["lu"], "erreur": d.get("erreur")})
    r.headers["Cache-Control"] = "no-store"
    return r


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


@algorithme.post("/api/decision")
def decision():
    """« Je décide : il convient » pour une cellule (ou annulation)."""
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}
    cle, cel = str(b.get("cle", ""))[:130], str(b.get("cellule", ""))[:3]
    if not cle or cel not in ("X", "Y", "Z", "W"):
        return jsonify({"erreur": "syntagme et cellule requis"}), 400

    def f(s):
        d = s["decisions"].setdefault(cle, {"cellules": {}})
        if b.get("convient"):
            d["cellules"][cel] = {"par": "Lily", "quand": time.strftime("%Y-%m-%d %H:%M")}
        else:
            d["cellules"].pop(cel, None)
    return jsonify(_modifier(f)["decisions"][cle])


@algorithme.post("/api/note")
def note():
    if (r := _exige()):
        return r
    b = request.get_json(silent=True) or {}
    cle = str(b.get("cle", ""))[:130]
    if b.get("avis") not in ("juste", "faux", "à revoir", ""):
        return jsonify({"erreur": "avis inconnu"}), 400

    def f(s):
        asp = b.get("aspects") if isinstance(b.get("aspects"), dict) else None
        s["notes"][cle] = {"avis": b.get("avis"), "commentaire": str(b.get("commentaire", ""))[:2000],
                           "aspects": {k: str(asp.get(k, ""))[:400] for k in ("adjectif", "nom")} if asp else None,
                           "enchainement": str(b.get("enchainement") or "")[:400],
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
