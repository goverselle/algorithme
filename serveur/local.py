"""Le site en local : python3 serveur/local.py → http://localhost:5055/algorithme/"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("ALGO_LOCAL", "1")
os.environ.setdefault("ALGO_STORE", os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "store_local.json"))
from flask import Flask
from algorithme_bp import algorithme
app = Flask(__name__)
app.secret_key = "local"
app.register_blueprint(algorithme)
if __name__ == "__main__":
    app.run(port=5055)
