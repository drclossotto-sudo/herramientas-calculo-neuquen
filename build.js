/*
 * build.js — genera las páginas AUTOCONTENIDAS de dist/ (cada una en un solo archivo, sin dependencias):
 *   dist/index.html      ← index.html      (inicio + cálculo de indemnización)
 *   dist/intereses.html  ← intereses.html  (calculador de intereses, versión 2.0)
 * Fuente de verdad: index.html e intereses.html (versiones de desarrollo que cargan src/*.js y data/tasas.js).
 * Este build reemplaza esos <script src> por el código embebido, y las tipografías de fonts/ (woff2)
 * por data: URI. Para usarlas sin conexión,
 * hay que guardar las dos páginas en la misma carpeta (se enlazan entre sí).
 * Correr con:  node build.js
 */
var fs = require('fs');
var path = require('path');
var root = __dirname;

var tasas = fs.readFileSync(path.join(root, 'data', 'tasas.json'), 'utf8');
var codigo = {
  'src/engine.js': fs.readFileSync(path.join(root, 'src', 'engine.js'), 'utf8'),
  'src/indemnizacion.js': fs.readFileSync(path.join(root, 'src', 'indemnizacion.js'), 'utf8'),
  'data/tasas.js': 'window.TASAS = ' + tasas + ';'
};

// Tipografías (Fraunces y Figtree): en el sitio se sirven desde fonts/; en dist/ van embebidas.
var fuentes = {};
fs.readdirSync(path.join(root, 'fonts')).forEach(function (f) {
  if (/\.woff2$/.test(f)) fuentes['fonts/' + f] = 'data:font/woff2;base64,' + fs.readFileSync(path.join(root, 'fonts', f)).toString('base64');
});

// Regenerar el wrapper data/tasas.js — es lo que cargan las versiones de desarrollo
// (index.html e intereses.html) y, por lo tanto, el sitio publicado en GitHub Pages.
fs.writeFileSync(path.join(root, 'data', 'tasas.js'),
  '/* Generado desde data/tasas.json — NO editar a mano */\nwindow.TASAS = ' + tasas + ';\n');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
['index.html', 'intereses.html'].forEach(function (pagina) {
  var html = fs.readFileSync(path.join(root, pagina), 'utf8');
  Object.keys(codigo).forEach(function (src) {
    // función de reemplazo: el código embebido puede contener "$&", "$1", etc.
    html = html.replace('<script src="' + src + '"></script>', function () { return '<script>\n' + codigo[src] + '\n</script>'; });
  });
  html = html.replace(/url\((fonts\/[^)]+\.woff2)\)/g, function (m, ruta) {
    if (!fuentes[ruta]) throw new Error('Falta la tipografía ' + ruta + ' (' + pagina + ').');
    return 'url(' + fuentes[ruta] + ')';
  });
  if (/url\(fonts\//.test(html))
    throw new Error('Quedó una tipografía sin embeber en ' + pagina + '.');
  if (/<script src="(src|data)\//.test(html))
    throw new Error('Quedó un <script src> sin reemplazar en ' + pagina + '.');
  fs.writeFileSync(path.join(root, 'dist', pagina), html);
  console.log('dist/' + pagina + ' generado — ' + Math.round(html.length / 1024) + ' KB, autocontenido.');
});
console.log('data/tasas.js regenerado desde data/tasas.json (lo carga el sitio publicado).');
