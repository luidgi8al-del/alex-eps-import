// Source complète d'ASLVH pour les tests : aslvh.js et ses parties, dans l'ordre de index.html.
// Le fichier a été découpé le 01/01/2027 sans changer le code ; les tests lisent l'ensemble.
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
module.exports = ['aslvh.js', 'aslvh-import.js', 'aslvh-creneaux.js', 'aslvh-groupes.js', 'aslvh-dates.js']
  .map(file => fs.readFileSync(path.join(root, file), 'utf8')).join('\n');
