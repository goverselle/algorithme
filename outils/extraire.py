#!/usr/bin/env python3
"""Lit le dictionnaire TBS (lecture seule) et écrit donnees/dictionnaire_mots.json :
les noms et les adjectifs, avec leurs aspects exacts et leur cellule quand le
dictionnaire la donne. Rien n'est modifié dans le dictionnaire."""
import json, re, sys
from pathlib import Path

DICO = Path.home() / "Documents" / "dictionnaire" / "data" / "dictionnaire.json"
SORTIE = Path(__file__).resolve().parent.parent / "donnees" / "dictionnaire_mots.json"

def main():
    entrees = json.loads(DICO.read_text(encoding="utf-8"))
    noms, adjectifs, a_classer = {}, {}, []
    for e in entrees:
        for i, a in enumerate(e["signification"]["interne"]):
            cat = a.get("categorie")
            fiche = {"mot": e["headword"].lower(), "aspect": a["aspect"].replace("*", ""),
                     "cellules": a.get("cellules") or [], "aspect_n": i + 1,
                     "nb_aspects": len(e["signification"]["interne"]), "etat": "dictionnaire"}
            if cat == "nom":
                noms.setdefault(fiche["mot"], fiche)
            elif cat == "adjectif":
                adjectifs.setdefault(fiche["mot"], fiche)
            elif not cat:
                a_classer.append(fiche)
    SORTIE.write_text(json.dumps({"noms": noms, "adjectifs": adjectifs, "a_classer": a_classer},
                                 ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(noms)} noms, {len(adjectifs)} adjectifs, {len(a_classer)} aspects sans catégorie → {SORTIE}")

if __name__ == "__main__":
    sys.exit(main())
