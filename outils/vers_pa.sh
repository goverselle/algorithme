#!/bin/sh
# Copie le site dans le dépôt du serveur (learn-language-as-system/algorithme/),
# qui le sert à l'adresse /algorithme. Les avis restent hors des deux dépôts.
set -e
ICI=$(cd "$(dirname "$0")/.." && pwd)
CIBLE="$HOME/Documents/learn-language-as-system/algorithme"
rm -rf "$CIBLE"; mkdir -p "$CIBLE/serveur"
cp -R "$ICI/site" "$ICI/donnees" "$CIBLE/"
cp "$ICI/serveur/algorithme_bp.py" "$CIBLE/serveur/"
printf 'Copie du dépôt « algorithme » (outils/vers_pa.sh). Ne pas modifier ici.\n' > "$CIBLE/LISEZMOI.txt"
echo "copié dans $CIBLE"
