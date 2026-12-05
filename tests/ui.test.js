/*
 * Prueba de la página de inicio y del módulo de indemnización (dist/index.html), con jsdom.
 * El calculador de intereses (versión 2.0) es otra página: ver tests/intereses.test.js.
 * Correr con:  node build.js && node tests/ui.test.js   (requiere: npm install)
 */
var fs = require('fs'), path = require('path');
var { JSDOM } = require('jsdom');
var IN = require('../src/indemnizacion.js');

var fallos = 0;
function ok(n, cond){ if(!cond){ fallos++; console.log('  ✗ ' + n); } else console.log('  ✓ ' + n); }
function aprox(a,b){ return Math.abs(a-b) < 0.02; }

var html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'index.html'), 'utf8');
var errores = [];
function preparar(w){ w.HTMLElement.prototype.scrollIntoView = function(){}; w.scrollTo = function(){}; }
var dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://ejemplo.test/index.html', beforeParse: preparar });
var w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });

console.log('\nUI Test 1 — pantalla de inicio');
ok('motor de indemnización y RIPTE embebidos', !!w.Indemnizacion && !!w.TASAS && !!w.TASAS.ripte);
ok('inicio visible al cargar', d.getElementById('home').style.display !== 'none');
ok('módulo de indemnización oculto al inicio', d.getElementById('tabIndemnizacion').style.display === 'none');
var tarjeta = d.querySelector('#home a.home-card[href="intereses.html"]');
ok('la tarjeta de intereses abre el calculador (intereses.html)', !!tarjeta);
ok('el calculador de intereses anterior ya no está en esta página', !d.getElementById('tabIntereses') && !d.getElementById('btnCalcular'));
ok('sólo tema claro: sin botón de tema', !d.getElementById('theme') && !/prefers-color-scheme/.test(html));
ok('encabezado y autoría marcados noprint', d.querySelector('header.app').classList.contains('noprint') && d.querySelector('footer.author').classList.contains('noprint'));
ok('la nota LRT enlaza al calculador de intereses (materia LRT)', !!d.querySelector('#hintLRT a[href="intereses.html#lrt"]'));
ok('logo OC en el encabezado (monograma del sistema de diseño, en línea)', !!d.querySelector('header.app svg.logo-oc[aria-label="Dr. Otto Closs"]') && d.querySelectorAll('header.app svg.logo-oc path').length === 2);
var verApp = d.querySelector('header.app h1 .version');
ok('el nombre de la aplicación dice "versión 2.0" (encabezado y pestaña)', !!verApp && verApp.textContent === 'versión 2.0' && d.title.indexOf('versión 2.0') >= 0);
ok('sin botones ni enlaces extra en el encabezado', !d.querySelector('header.app a, header.app button'));
ok('Fraunces y Figtree embebidas en la página, sin pedidos a terceros', html.indexOf('font-family:"Figtree";src:url(data:font/woff2;base64,') >= 0 && html.indexOf('font-family:"Fraunces";src:url(data:font/woff2;base64,') >= 0 && html.indexOf('url(fonts/') < 0 && !/googleapis|gstatic/.test(html));
var dirFuentes = path.join(__dirname, '..', 'fonts');
ok('fonts/ tiene las dos tipografías (woff2) y sus licencias OFL', ['figtree-latin.woff2', 'fraunces-latin.woff2'].every(function(f){ return fs.readFileSync(path.join(dirFuentes, f)).slice(0, 4).toString() === 'wOF2'; }) && ['OFL-Figtree.txt', 'OFL-Fraunces.txt'].every(function(f){ return fs.readFileSync(path.join(dirFuentes, f), 'utf8').indexOf('SIL OPEN FONT LICENSE') >= 0; }));

console.log('\nUI Test 2 — módulo Indemnización');
d.querySelector('#home [data-go="indemnizacion"]').click();
ok('inicio oculto', d.getElementById('home').style.display === 'none');
ok('indemnización visible', d.getElementById('tabIndemnizacion').style.display !== 'none');
ok('la dirección queda en #indemnizacion', w.location.hash === '#indemnizacion');
d.getElementById('iEdad').value='35'; d.getElementById('iAfect').value='60';
d.getElementById('iForma').value='mensual'; d.getElementById('iSac').value='13'; d.getElementById('iIngreso').value='500000';
d.getElementById('btnCalcularInd').click();
ok('resultado indemnización visible', d.getElementById('resInd').style.display === 'block');
var uiInd = w.__IND;
var engV = IN.vuotto({ edad:35, ingresoAnual:6500000, afectacionPct:60, tasa:6, edadTope:65 });
var engM = IN.mendez({ edad:35, ingresoAnual:6500000, afectacionPct:60, tasa:4, edadTope:75 });
ok('Vuotto UI == motor ($53.682.841)', aprox(uiInd.comp.vuotto.capital, engV.capital));
ok('Méndez UI == motor ($132.328.831)', aprox(uiInd.comp.mendez.capital, engM.capital));
ok('planilla principal = Acciarri', uiInd.res.formula.indexOf('Acciarri') >= 0);
ok('tabla de agotamiento (40 años)', d.querySelectorAll('#tAgota tbody tr').length === 40);
d.querySelector('#kpisInd [data-formula="mendez"]').click();
ok('al tocar Méndez, la planilla pasa a Méndez', /Méndez/.test(d.getElementById('tituloPlanillaInd').textContent));
ok('muestra la fórmula aplicada', /Fórmula aplicada/.test(d.getElementById('formulaBox').innerHTML));
d.querySelector('#selFormula button[data-f="variable"]').click();
ok('params Acciarri variable visibles', d.getElementById('fParamsVar').style.display !== 'none');
d.getElementById('btnCalcularInd').click();
ok('capital Acciarri variable > 0', w.__IND.res.capital > 0);

console.log('\nUI Test 2b — régimen LRT (indemnización art. 14)');
d.querySelector('#selRegimen button[data-r="lrt"]').click();
ok('régimen LRT visible, civil oculto', d.getElementById('regLRT').style.display !== 'none' && d.getElementById('regCivil').style.display === 'none');
d.getElementById('lEdad').value='65'; d.getElementById('lIncap').value='50'; d.getElementById('lIB').value='100000';
d.getElementById('btnCalcularLRT').click();
ok('LRT: resultado visible', d.getElementById('resLRT').style.display === 'block');
ok('LRT: total = 53×100000×(65/65)×50% = 2.650.000', aprox(w.__LRT.total, 2650000));
d.getElementById('lAdic').checked = true; d.getElementById('btnCalcularLRT').click();
ok('LRT con +20% = 3.180.000', aprox(w.__LRT.total, 3180000));
d.querySelector('#selSupuestoLRT button[data-s="fallecimiento"]').click();
ok('fallecimiento: campo % oculto', d.getElementById('grpIncap').style.display === 'none');
ok('la nota de fallecimiento también enlaza al calculador de intereses', !!d.querySelector('#hintLRT a[href="intereses.html#lrt"]'));
d.getElementById('lAdic').checked = false; d.getElementById('btnCalcularLRT').click();
ok('LRT fallecimiento: 53×100000×1 = 5.300.000 (sin %)', aprox(w.__LRT.total, 5300000));

d.querySelector('#tabIndemnizacion [data-home]').click();
ok('"← Inicio" vuelve a la pantalla de inicio', d.getElementById('home').style.display !== 'none' && d.getElementById('tabIndemnizacion').style.display === 'none');
ok('y limpia la dirección', w.location.hash === '');

console.log('\nUI Test 3 — enlace directo (index.html#indemnizacion, desde el calculador de intereses)');
var dom2 = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://ejemplo.test/index.html#indemnizacion', beforeParse: preparar });
dom2.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });
var d2 = dom2.window.document;
ok('abre directamente el módulo de indemnización', d2.getElementById('tabIndemnizacion').style.display !== 'none' && d2.getElementById('home').style.display === 'none');
var dom3 = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://ejemplo.test/index.html#indemnizacion-lrt', beforeParse: preparar });
dom3.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });
var d3 = dom3.window.document;
ok('#indemnizacion-lrt (enlace desde el calculador) abre la indemnización en el régimen LRT', d3.getElementById('tabIndemnizacion').style.display !== 'none' && d3.getElementById('regLRT').style.display !== 'none' && d3.getElementById('regCivil').style.display === 'none');

console.log('\nUI Test 4 — sin errores de ejecución');
ok('sin jsdomError', errores.length === 0);
if (errores.length) errores.forEach(function(e){ console.log('    · ' + e.split('\n')[0]); });

console.log('\n----------------------------------------');
console.log(fallos === 0 ? '✓ UI OK\n' : '✗ ' + fallos + ' FALLOS EN UI\n');
process.exit(fallos === 0 ? 0 : 1);
