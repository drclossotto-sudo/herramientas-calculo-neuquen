/*
 * Prueba del calculador de intereses, versión 2.0 (dist/intereses.html), con jsdom.
 * Cada total que muestra la pantalla se compara con el motor (src/engine.js), con una entrada
 * armada en forma independiente.
 * Correr con:  node build.js && node tests/intereses.test.js
 */
var fs = require('fs'), path = require('path');
var { JSDOM } = require('jsdom');
var E = require('../src/engine.js');
var S = require('../data/tasas.json').series;

var fallos = 0;
function ok(n, c){ if(!c){ fallos++; console.log('  ✗ ' + n); } else console.log('  ✓ ' + n); }
function cerca(a, b){ return Math.abs(a - b) < 0.005; }
function espera(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

var html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'intereses.html'), 'utf8');
var errores = [];
function preparar(w){ w.HTMLElement.prototype.scrollIntoView = function(){}; w.scrollTo = function(){};
  w.print = function(){ w.__imprimio = true; }; w.URL.createObjectURL = function(){ w.__descargas = (w.__descargas || 0) + 1; return 'blob:x'; };
  w.URL.revokeObjectURL = function(){};
  // jsdom no implementa la navegación: el clic en el enlace de descarga (blob:) no debe navegar
  var clicOriginal = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function(){ if(!this.hasAttribute('download')) return clicOriginal.call(this); }; }
var dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://ejemplo.test/intereses.html', beforeParse:preparar });
var w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });
function $(id){ return d.getElementById(id); }
function clic(sel){ var el = typeof sel === 'string' ? d.querySelector(sel) : sel; el.dispatchEvent(new w.MouseEvent('click', {bubbles:true})); }
function escribir(el, v){ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles:true})); el.dispatchEvent(new w.Event('change', {bubbles:true})); }
function ult(){ return w.__ULT2; }

var CASAS = [{modo:'serie', serie:'Activa', desde:'2000-01-01', hasta:'2020-12-31'}, {modo:'serie', serie:'TEA_Prop', desde:'2021-01-01', hasta:'2024-03-31'},
             {modo:'serie', serie:'Activa', desde:'2024-04-01', hasta:null}];
var TROTELLI = [{modo:'serie', serie:'TNA_BNA', desde:'2015-01-01', hasta:'2020-12-31'}, {modo:'serie', serie:'TEA_Prop', desde:'2021-01-01', hasta:'2024-03-31'},
                {modo:'serie', serie:'TNA_BNA', desde:'2024-04-01', hasta:null}];
function sumarMes(k, n){ var p = k.split('-'), y = +p[0], m = +p[1] - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }

(async function(){
  console.log('\nIntereses 0 — regresiones del motor con los criterios de tasas');
  var vieja = E.liquidar({series:S, cuotas:[{fecha:'2020-01-11', monto:100000}], tramos:CASAS, fechaCorte:'2026-07-29'});
  ok('"Casas": deuda de 2020 liquida desde 2020 (tramo previo a 2021 cubierto)', vieja.capital === 100000 && vieja.filas.some(function(f){ return f.mes === '2020-01'; }));
  var viejaLRT = E.liquidar({series:S, cuotas:[{fecha:'2020-01-11', monto:100000}], tramos:TROTELLI, fechaCorte:'2026-07-29'});
  ok('"Trotelli": enero 2020 usa la TNA Banco Nación cargada (4,17)', viejaLRT.filas.some(function(f){ return f.mes === '2020-01' && f.tasaBaseMensualPct === S.TNA_BNA['2020-01']; }));
  var errMsg = '';
  try { E.liquidar({series:S, cuotas:[{fecha:'2016-05-11', monto:100000}], tramos:[{modo:'serie', serie:'TEA_Prop', desde:'2000-01-01', hasta:null}], fechaCorte:'2016-08-01'}); }
  catch(e){ errMsg = e.message; }
  ok('tasa sin datos para el período: error claro con el rango disponible', /No hay datos de la tasa "TEA_Prop"/.test(errMsg) && /sólo tiene datos de .+ a .+/.test(errMsg));

  console.log('\nIntereses 1 — carga, versión 2.0 y enlaces');
  ok('motor y tasas embebidos', !!w.LiquidadorEngine && !!w.TASAS);
  ok('Fraunces y Figtree embebidas, sin pedidos a terceros', html.indexOf('font-family:"Figtree";src:url(data:font/woff2;base64,') >= 0 && html.indexOf('font-family:"Fraunces";src:url(data:font/woff2;base64,') >= 0 && html.indexOf('url(fonts/') < 0 && !/googleapis|gstatic/.test(html));
  ok('títulos en Fraunces; tablas (y planilla impresa) con cifras tabulares de Figtree', html.indexOf('.t1,.paso h2,.modal h3{font-family:var(--f-display)') >= 0 && html.indexOf('table,.num,.tabla td.n,.monto{font-variant-numeric:tabular-nums}') >= 0);
  ok('dice "versión 2.0" en la barra y en el título', /versión 2\.0/.test($('version').textContent) && /versión 2\.0/.test(d.title));
  ok('enlaza al inicio y a las indemnizaciones', !!d.querySelector('.nav a[href="index.html"]') && !!d.querySelector('.nav a[href="index.html#indemnizacion"]'));
  ok('explica qué cambió (imputación art. 900 y arts. 902-903 de la versión 1)', /art\. 900/.test($('novedades').textContent) && /902-903/.test($('novedades').textContent) && /versión 1/.test($('novedades').textContent));
  var fuentePagina = fs.readFileSync(path.join(__dirname, '..', 'intereses.html'), 'utf8');
  ok('sólo tema claro: sin botón de tema', !$('btnTema') && !/prefers-color-scheme/.test(fuentePagina));
  ok('la página no usa la expresión "deuda más antigua"', !/deuda más antigua/.test(fuentePagina));
  ok('autoría al pie, dentro del contenido (no sale al imprimir)', !!d.querySelector('.contenedor > footer.pie-autor') && /Otto Closs/.test(d.querySelector('footer.pie-autor').textContent));
  ok('sin datos: el total muestra "—"', /—/.test($('tarjetaRes').textContent));
  ok('la píldora informa la fecha de los datos', /Tasas al/.test($('pillTxt').textContent));
  ok('alimentos usa el criterio "Casas" con 3 tramos', /Casas/.test($('cuerpo3').textContent) && d.querySelectorAll('#cuerpo3 table tbody tr').length === 3);

  console.log('\nIntereses 2 — ejemplo: el total coincide con el motor (entrada armada en forma independiente)');
  clic('[data-act="ejemplo"]'); await espera(300);
  ok('24 meses en la grilla', d.querySelectorAll('#grilla tbody tr').length === 24);
  // Entrada esperada: mora el día 11; pago "en término" = día 10; cada pago designado a su mes
  var cuotas = [], pagos = [], m = '2024-01';
  for(var i = 0; i < 24; i++){
    var c = i < 12 ? 150000 : 190000; cuotas.push({fecha:m + '-11', monto:c, clave:m, etiqueta:m});
    if(i < 3) pagos.push({fecha:m + '-10', monto:c, cuota:m});
    else if(i < 8) pagos.push({fecha:m + '-10', monto:80000, cuota:m});
    else if(i === 10) pagos.push({fecha:'2024-12-20', monto:150000, cuota:m});
    m = sumarMes(m, 1);
  }
  var esperado = E.liquidarPorCuota({series:S, cuotas:cuotas, pagos:pagos, tramos:CASAS, fechaCorte:'2026-11-30', imputacion:'designada'});
  ok('total en pantalla == motor (' + esperado.total.toFixed(2) + ')', cerca(ult().res.total, esperado.total));
  ok('el panel muestra el total formateado', $('tarjetaRes').textContent.indexOf(E.formatearMoneda(esperado.total)) >= 0);
  ok('chips de estado: hay pagadas, parciales e impagas', !!d.querySelector('.chip.pagada') && !!d.querySelector('.chip.parcial') && !!d.querySelector('.chip.impaga'));
  ok('el pago de noviembre/24 figura como tardío', /tarde/.test(d.querySelector('[data-chip="2024-11"]').textContent));

  console.log('\nIntereses 3 — primero intereses, después capital (criterio de la versión 1) == liquidar()');
  ok('la opción se describe como "Primero intereses, después capital"', /Primero intereses, después capital/.test(d.querySelector('[data-act="imputacion"][data-v="legal"]').textContent));
  clic('[data-act="imputacion"][data-v="legal"]'); await espera(300);
  var legal = E.liquidar({series:S, cuotas:cuotas, pagos:pagos.map(function(p){ return {fecha:p.fecha, monto:p.monto}; }), tramos:CASAS, fechaCorte:'2026-11-30'});
  ok('total == liquidar() (' + legal.total.toFixed(2) + ')', cerca(ult().res.total, legal.total));
  ok('da más que "cada pago a su mes" (el pago va primero a intereses viejos)', legal.total > esperado.total);
  clic('[data-act="imputacion"][data-v="designada"]'); await espera(300);

  console.log('\nIntereses 4 — vistas de la planilla');
  ['cuota', 'mes', 'detalle', 'comparar'].forEach(function(v){
    clic('[data-vista="' + v + '"]');
    ok('vista "' + v + '" muestra una tabla', !!d.querySelector('#vistaRes table'));
  });
  ok('comparar incluye la tasa pasiva y la imputación', /pasiva/i.test($('vistaRes').textContent) && /Imputación de los pagos/.test($('vistaRes').textContent));
  clic('[data-vista="cuota"]');
  ok('planilla por cuota: una fila por cuota (24)', d.querySelectorAll('#vistaRes tbody tr').length === 24);
  ok('la planilla por cuota suma el total', $('vistaRes').querySelector('tfoot').textContent.indexOf(E.formatearMoneda(esperado.total)) >= 0);

  console.log('\nIntereses 4b — otras cuotas o conceptos (aguinaldo con su propia fecha de mora)');
  clic('[data-act="agregar-extra"]'); await espera(100);
  escribir(d.querySelector('[data-k="extras.0.concepto"]'), 'Aguinaldo');
  escribir(d.querySelector('[data-k="extras.0.monto"]'), '75.000');
  escribir(d.querySelector('[data-k="extras.0.fecha"]'), '18/12/2024'); await espera(300);
  var conExtra = E.liquidarPorCuota({series:S, cuotas:cuotas.concat([{fecha:'2024-12-18', monto:75000, clave:'x0', etiqueta:'Aguinaldo'}]),
    pagos:pagos, tramos:CASAS, fechaCorte:'2026-11-30', imputacion:'designada'});
  ok('total con el aguinaldo == motor (' + conExtra.total.toFixed(2) + ')', cerca(ult().res.total, conExtra.total));
  ok('la planilla por cuota lo muestra en su fila (25 filas)', d.querySelectorAll('#vistaRes tbody tr').length === 25 && /Aguinaldo/.test($('vistaRes').textContent));
  escribir(d.querySelector('[data-k="extras.0.fecha"]'), ''); await espera(300);
  ok('sin fecha de mora: avisa que no se computa', ult().avisos.some(function(a){ return /no tiene fecha de mora/.test(a.texto); }));
  ok('y el total vuelve al de las 24 cuotas', cerca(ult().res.total, esperado.total));
  clic('[data-act="borrar-extra"]'); await espera(300);
  ok('el concepto se puede quitar', w.__st().extras.length === 0);

  console.log('\nIntereses 5 — formato argentino, avisos, fechas inválidas y selector de fecha');
  var corte = $('corte');
  escribir(corte, '31/12/2024'); await espera(300);
  ok('corte en dd/mm/aaaa aceptado', w.__st().corte === '2024-12-31');
  ok('avisa cuotas posteriores al corte', /después de la fecha de corte/.test($('tarjetaAvisos').textContent));
  escribir(corte, '31/02/2025'); await espera(300);
  ok('fecha inexistente marcada en rojo', corte.classList.contains('invalido'));
  ok('y avisada en la revisión', /No se entiende "31\/02\/2025"/.test($('tarjetaAvisos').textContent));
  corte.dispatchEvent(new w.FocusEvent('focusin', {bubbles:true}));
  var pop = d.querySelector('.dpop');
  ok('el selector de fecha se abre con columnas de mes y año y el almanaque', !!pop && pop.style.display === 'block' && !!pop.querySelector('.dp-mo') && !!pop.querySelector('.dp-yr') && !!pop.querySelector('.dp-day'));
  pop.querySelector('.dp-day').dispatchEvent(new w.MouseEvent('mousedown', {bubbles:true})); await espera(300);
  ok('al elegir un día, la fecha queda en dd/mm/aaaa', /^\d{2}\/\d{2}\/\d{4}$/.test(corte.value) && !corte.classList.contains('invalido'));
  escribir(corte, '30/11/2026'); await espera(300);
  var celda = d.querySelector('[data-k="meses.0.cuota"]');
  escribir(celda, '150.000,50'); await espera(300);
  ok('monto "150.000,50" se interpreta como 150000,5', w.__st().meses[0].cuota === 150000.5);
  ok('y se muestra formateado', celda.value === '150.000,50');
  escribir(celda, '150000'); await espera(300);

  console.log('\nIntereses 6 — generador y pegar desde Excel');
  clic('[data-act="vaciar"]'); await espera(250);
  escribir(d.querySelector('[data-k="gen.cuota"]'), '200.000');
  escribir(d.querySelector('[data-k="gen.desde"]'), 'ene 2025');
  escribir(d.querySelector('[data-k="gen.hasta"]'), '06/2025');
  clic('[data-act="generar"]'); await espera(300);
  ok('generó 6 meses', d.querySelectorAll('#grilla tbody tr').length === 6);
  clic('[data-act="abrir-pegar"]');
  $('txtPegar').value = '07/2025\t200.000\t200.000\n08/2025\t200.000\t50.000\t25/08/2025\nseptiembre 2025\t210.000\nlinea basura';
  $('txtPegar').dispatchEvent(new w.Event('input', {bubbles:true}));
  ok('vista previa: 3 meses reconocidos, 1 línea mala', /3 meses reconocidos/.test($('pegarInfo').textContent) && /1 líneas sin reconocer/.test($('pegarInfo').textContent));
  clic('[data-act="pegar-aplicar"]'); await espera(300);
  ok('quedan 9 meses', d.querySelectorAll('#grilla tbody tr').length === 9);
  ok('el pago tardío pegado conserva su fecha', w.__st().meses[7].fechaPago === '2025-08-25');
  clic(d.querySelectorAll('[data-act="copiar-abajo"]')[0]); await espera(300);
  ok('copiar hacia abajo iguala las cuotas', w.__st().meses.every(function(r){ return r.cuota === 200000; }));

  console.log('\nIntereses 7 — civil: capital con fecha de mora');
  clic('[data-materia="civil"]'); await espera(250);
  ok('elegir la materia la deja en la dirección (#civil)', w.location.hash === '#civil');
  ok('en civil, el paso 2 es "Capital y pagos a cuenta" y no muestra la aclaración de LRT', $('t2').textContent === 'Capital y pagos a cuenta' && !$('ayudaLRT'));
  clic('[data-act="agregar-capital"]');
  escribir(d.querySelector('[data-k="capitales.0.concepto"]'), 'Daño moral');
  escribir(d.querySelector('[data-k="capitales.0.monto"]'), '100.000');
  escribir(d.querySelector('[data-k="capitales.0.fecha"]'), '11/01/2024');
  escribir(corte, '31/03/2024'); await espera(300);
  // Caso oficial A: TEA Prop 11/01/2024 -> 31/03/2024 = $65.851,29 de interés
  ok('civil reproduce el caso oficial ($65.851,29)', cerca(ult().res.interes, 65851.29032258065));
  ok('la línea de tiempo muestra el tramo TEA', /TEA Sucursales/.test($('lineaTasas').textContent));

  console.log('\nIntereses 7b — LRT: criterio "Trotelli" (TEA hasta 03/2024, TNA Banco Nación desde 04/2024)');
  ok('la opción LRT aclara que calcula intereses sobre la prestación', /Intereses sobre la prestación/.test(d.querySelector('[data-materia="lrt"]').textContent));
  clic('[data-materia="lrt"]'); await espera(250);
  ok('paso 2 de LRT: "Prestación y pagos a cuenta", intereses desde la PMI', $('t2').textContent === 'Prestación y pagos a cuenta' && /PMI/.test($('sub2').textContent));
  ok('explica que el monto sale de Indemnización → LRT, con enlace directo', !!d.querySelector('#ayudaLRT a[href="index.html#indemnizacion-lrt"]') && /prestación/.test($('ayudaLRT').textContent));
  ok('cita el criterio "Méndez" (Ac. Pleno 14/24 TSJ Neuquén): RIPTE hasta la PMI y desde ahí, intereses', $('ayudaLRT').textContent.indexOf('Criterio "Méndez" (Ac. Pleno 14/24 TSJ Neuquén)') >= 0 && $('ayudaLRT').textContent.indexOf('RIPTE hasta la PMI y desde ahí corren los intereses') >= 0);
  if(!d.querySelector('[data-k="capitales.0.monto"]')) clic('[data-act="agregar-capital"]');
  ok('columna "Fecha de mora (PMI)" y ejemplo propio en el concepto', d.querySelector('#cuerpo2 thead').textContent.indexOf('Fecha de mora (PMI)') >= 0 && /Prestación/.test(d.querySelector('[data-k="capitales.0.concepto"]').placeholder));
  clic('[data-act="agregar-capital"]');
  escribir(d.querySelector('[data-k="capitales.1.monto"]'), '5.000'); await espera(300);
  ok('sin concepto, se llama "Prestación 2" (aviso de fecha faltante)', ult().avisos.some(function(a){ return /"Prestación 2" no tiene fecha de mora/.test(a.texto); }));
  clic('[data-act="borrar-capital"][data-i="1"]'); await espera(250);
  escribir(d.querySelector('[data-k="capitales.0.monto"]'), '100.000');
  escribir(d.querySelector('[data-k="capitales.0.fecha"]'), '11/01/2024');
  escribir(corte, '31/10/2024'); await espera(300);
  var lrt = E.liquidar({series:S, cuotas:[{fecha:'2024-01-11', monto:100000}], pagos:[], tramos:TROTELLI, fechaCorte:'2024-10-31'});
  ok('LRT == motor con tramos Trotelli (' + lrt.interes.toFixed(2) + ')', cerca(ult().res.interes, lrt.interes));
  ok('la línea de tiempo muestra Banco Nación', /Banco Naci/.test($('lineaTasas').textContent));

  console.log('\nIntereses 8 — exportar, imprimir y copiar');
  clic('[data-act="imprimir"]');
  var impresa = $('areaImpresion').textContent;
  ok('imprimir arma la planilla', w.__imprimio && /Liquidación de intereses/.test(impresa));
  ok('la planilla impresa no lleva el nombre de la app, la versión ni la autoría', !/Herramientas de cálculo|versión 2|Otto Closs|Defensor/.test(impresa));
  clic('[data-act="excel"]'); clic('[data-act="guardar"]');
  ok('Excel y Guardar generan archivos', w.__descargas === 2);
  clic('[data-act="copiar"]');
  ok('copiar avisa', /copiado/.test($('toast').textContent));

  console.log('\nIntereses 9 — enlace directo a una materia (intereses.html#lrt)');
  var dom2 = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://ejemplo.test/intereses.html#lrt', beforeParse:preparar });
  dom2.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });
  await espera(200);
  var d2 = dom2.window.document;
  ok('abre en la materia LRT', d2.querySelector('[data-materia="lrt"]').getAttribute('aria-checked') === 'true');
  ok('con el criterio "Trotelli"', /Trotelli/.test(d2.getElementById('cuerpo3').textContent));

  console.log('\nIntereses 10 — sin errores de ejecución');
  ok('sin jsdomError', errores.length === 0);
  errores.forEach(function(e){ console.log('    · ' + String(e).split('\n')[0]); });

  console.log('\n----------------------------------------');
  console.log(fallos === 0 ? '✓ INTERESES OK\n' : '✗ ' + fallos + ' FALLOS EN INTERESES\n');
  process.exit(fallos === 0 ? 0 : 1);
})();
