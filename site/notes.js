// notes.js : les notes sur l'algorithme (page #etape=notes). Une note par idée, repliée au départ.
// *mot* en italique, **important** en gras, `X VOIR Y` en formule. { exemple: [nom, adjectif] } : le résultat est calculé à l'ouverture, jamais écrit ici.
window.NOTES = [
  { titre: 'Syntagmes étranges : le calcul et l’interprétation',
    texte: [
      'Certains syntagmes paraissent étranges. Ce n’est pas le calcul qui est étrange : c’est **ce que le syntagme dit**, l’enchaînement qu’il compose.',
      { exemple: ['gâteau', 'douloureux'] },
      'Pourquoi un gâteau ferait-il mal ? Peut-être qu’il rappelle quelque chose de douloureux. Mais répondre à cette question, c’est déjà **interpréter**.',
      { exemple: ['sacrifice', 'curieux'] },
      'Qu’est-ce qu’on veut savoir ? Peut-être pourquoi ce sacrifice a été fait, ou pour qui. L’enchaînement ne le dit pas : là aussi, y répondre, c’est interpréter.',
      'Cette interprétation est un autre calcul, qui se fait **par-dessus** l’enchaînement. Elle ne vient pas du syntagme lui-même : elle se déclenche ensuite.',
      'L’interprétation sémantique s’arrête donc à l’enchaînement. Après, on peut bien sûr ajouter d’autres couches d’interprétation, avec la langue aussi.',
      'Ces interprétations viennent **par vagues** : chacune part de la précédente. Le gâteau fait mal ; donc il rappelle peut-être quelque chose ; mais quoi ?',
      'Un grand modèle de langue (LLM) fait quelque chose de semblable : chaque couche reprend le résultat des précédentes et y ajoute le sien. Mais la langue, le contexte et la connaissance du monde y sont mêlés. Ici, on voit où finit la première vague : **à l’enchaînement**.',
    ] },
];
