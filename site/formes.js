// formes.js : seulement de la grammaire française, pour écrire la phrase. Rien ici n'entre dans le calcul.
// Les formes des verbes qui ont une entrée dans le dictionnaire sont dans le dictionnaire (champ « formes ») ;
// ici, les verbes des aspects qui n'y ont pas d'entrée, et les attributs (ÊTRE GRAVE) au masculin et au féminin.
const FORMES = {
  "SIGNER": {"présent": "signe", "imparfait": "signait", "passé composé": "a signé", "subjonctif": "signe", "infinitif": "signer"},
  "AVOIR BESOIN": {"présent": "a besoin", "imparfait": "avait besoin", "passé composé": "a eu besoin", "subjonctif": "ait besoin", "infinitif": "avoir besoin"},
  "AVOIR BESOIN DE": {"présent": "a besoin de", "imparfait": "avait besoin de", "passé composé": "a eu besoin de", "subjonctif": "ait besoin de", "infinitif": "avoir besoin de"},
  "EN AVOIR VU": {"présent": "en a vu", "imparfait": "en avait vu", "passé composé": "en a déjà vu", "subjonctif": "en ait vu", "infinitif": "en avoir vu"},
  "COULER": {"présent": "coule", "imparfait": "coulait", "passé composé": "a coulé", "subjonctif": "coule", "infinitif": "couler"},
  "SE CORROMPRE": {"présent": "se corrompt", "imparfait": "se corrompait", "passé composé": "s'est corrompu", "subjonctif": "se corrompe", "infinitif": "se corrompre"},
  "S'ÉLOIGNER": {"présent": "s’éloigne", "imparfait": "s’éloignait", "passé composé": "s’est éloigné", "subjonctif": "s’éloigne", "infinitif": "s’éloigner"},
  "APPROCHER": {"présent": "approche", "imparfait": "approchait", "passé composé": "a approché", "subjonctif": "approche", "infinitif": "approcher"},
  "FAIRE DU MAL": {"présent": "fait du mal", "imparfait": "faisait du mal", "passé composé": "a fait du mal", "subjonctif": "fasse du mal", "infinitif": "faire du mal"},
  "AVOIR MAL": {"présent": "a mal", "imparfait": "avait mal", "passé composé": "a eu mal", "subjonctif": "ait mal", "infinitif": "avoir mal"},
  "RECEVOIR": {"présent": "reçoit", "imparfait": "recevait", "passé composé": "a reçu", "subjonctif": "reçoive", "infinitif": "recevoir"},
  "SOUFFRIR": {"présent": "souffre", "imparfait": "souffrait", "passé composé": "a souffert", "subjonctif": "souffre", "infinitif": "souffrir"},
  "AIDER": {"présent": "aide", "imparfait": "aidait", "passé composé": "a aidé", "subjonctif": "aide", "infinitif": "aider"},
  "SUPPORTER": {"présent": "supporte", "imparfait": "supportait", "passé composé": "a supporté", "subjonctif": "supporte", "infinitif": "supporter"},
  "RÉPÉTER": {"présent": "répète", "imparfait": "répétait", "passé composé": "a répété", "subjonctif": "répète", "infinitif": "répéter"},
  "TENIR": {"présent": "tient", "imparfait": "tenait", "passé composé": "a tenu", "subjonctif": "tienne", "infinitif": "tenir"},
  "TOMBER": {"présent": "tombe", "imparfait": "tombait", "passé composé": "est tombé", "subjonctif": "tombe", "infinitif": "tomber"},
  "POUSSER": {"présent": "pousse", "imparfait": "poussait", "passé composé": "a poussé", "subjonctif": "pousse", "infinitif": "pousser"},
  "CÉDER": {"présent": "cède", "imparfait": "cédait", "passé composé": "a cédé", "subjonctif": "cède", "infinitif": "céder"},
  "SUIVRE": {"présent": "suit", "imparfait": "suivait", "passé composé": "a suivi", "subjonctif": "suive", "infinitif": "suivre"},
  "REJOINDRE": {"présent": "rejoint", "imparfait": "rejoignait", "passé composé": "a rejoint", "subjonctif": "rejoigne", "infinitif": "rejoindre"},
  // NEG X DEVOIR : « il n'est pas obligé de », et non « il ne doit pas »
  '(OBLIGÉ)': {"présent": "est obligé de", "imparfait": "était obligé de", "passé composé": "a été obligé de", "subjonctif": "soit obligé de", "infinitif": "être obligé de"},
};
const ATTRIBUTS = {
  "VIEUX": ["vieux", "vieille"],
  "BEAU": ["beau", "belle"],
  "GRAVE": ["grave", "grave"],
  "MALADE": ["malade", "malade"],
  "MAL": ["mal", "mal"],
  "IMPORTANT": ["important", "importante"],
  "NORMAL": ["normal", "normale"],
  "MÊME": ["le même", "la même"],
  "DIFFICILE": ["difficile", "difficile"],
  "LENT": ["lent", "lente"],
  "UNIFORME": ["uniforme", "uniforme"],
  "DÉTAIL": ["un détail", "un détail"],
  "LONG": ["long", "longue"],
  "NÉCESSAIRE": ["nécessaire", "nécessaire"],
  "DANGEREUX": ["dangereux", "dangereuse"],
  "ATTENTIF": ["attentif", "attentive"],
  "CHER": ["cher", "chère"],
  "POSSIBLE": ["possible", "possible"],
  "BEAUCOUP": ["beaucoup", "beaucoup"],
  "BON": ["bon", "bonne"],
  "VRAI": ["vrai", "vraie"],
  "ENTIER": ["entier", "entière"],
};
// Sans objet dans l'aspect, le français en veut un : X AIMER → « il aime ça » ; NEG Y COÛTER → « il ne coûte rien »
const SANS_OBJET = { AIMER: 'ça' }, SANS_OBJET_NEG = { 'COÛTER': 'rien' };
const PRONOM_SANS_OBJET = { DIRE: 'le' };                  // X DIRE → « il le dit », AVOIR PEUR DE DIRE → « avoir peur de le dire »
const OBJET_NOMME = { SAVOIR: 'quelque chose sur' };         // X SAVOIR LIVRE → « il sait quelque chose sur le livre », puis « il le sait »
const PREPOSITION = { "S'EMPÊCHER": 'DE', APPUYER: 'SUR' };                 // S'EMPÊCHER Y → « s'en empêcher »
const A_LUI = ['PENSER', 'SE FIER', 'FAIRE ATTENTION'];     // à une personne : « il pense à lui », et non « il lui pense »
if (typeof module !== 'undefined') module.exports = { FORMES, ATTRIBUTS, SANS_OBJET, SANS_OBJET_NEG, PRONOM_SANS_OBJET, OBJET_NOMME, PREPOSITION, A_LUI };
