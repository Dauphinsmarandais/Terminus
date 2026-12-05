/**
 * Après « expo export --platform web » : rend les chemins de dist/index.html
 * relatifs, pour que la page fonctionne même servie depuis un sous-dossier.
 */
const fs = require('fs');
const path = require('path');
const fichier = path.join(__dirname, '..', 'dist', 'index.html');
let html = fs.readFileSync(fichier, 'utf8');
html = html.replace(/(src|href)="\/(?!\/)/g, '$1="./');
// Titre et langue de la page.
html = html.replace('<html lang="en">', '<html lang="fr">').replace(/<title>[^<]*<\/title>/, '<title>Fil d’eau – prototype</title>');
fs.writeFileSync(fichier, html);
console.log('Chemins rendus relatifs dans dist/index.html');

// Le dossier « _expo » commence par « _ », réservé par certains hébergeurs :
// on recopie le paquet JavaScript dans « app/ ».
const dist = path.join(__dirname, '..', 'dist');
const source = path.join(dist, '_expo', 'static', 'js', 'web');
if (fs.existsSync(source)) {
  fs.mkdirSync(path.join(dist, 'app'), { recursive: true });
  for (const f of fs.readdirSync(source)) fs.copyFileSync(path.join(source, f), path.join(dist, 'app', f));
  let page = fs.readFileSync(fichier, 'utf8');
  page = page.replace(/\.\/_expo\/static\/js\/web\//g, './app/');
  fs.writeFileSync(fichier, page);
  console.log('Paquet JavaScript recopié dans dist/app/');
}
