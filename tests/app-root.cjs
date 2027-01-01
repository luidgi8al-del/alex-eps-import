// Dossier de l'app Android voisine, pour les tests de parité site/app.
// EPS_APP_DIR force un chemin ; sinon AlexEpsOutils, puis l'ancien dossier de travail de Codex.
const fs = require('fs'), path = require('path');
const parent = path.resolve(__dirname, '../..');
const candidates = [process.env.EPS_APP_DIR, path.join(parent, 'AlexEpsOutils'), path.join(parent, 'installation-manager-current')].filter(Boolean);
module.exports = candidates.find(dir => fs.existsSync(path.join(dir, 'app', 'src'))) || candidates[candidates.length - 1];
