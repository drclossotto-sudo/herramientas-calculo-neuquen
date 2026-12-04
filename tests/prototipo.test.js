/*
 * Prueba de la interfaz del prototipo (dist/prototipo.html) con jsdom.
 * Correr con:  node build.js && node tests/prototipo.test.js
 */
var fs = require('fs'), path = require('path');
var { JSDOM } = require('jsdom');
var E = require('../src/engine.js');
var S = require('../data/tasas.json').series;

var fallos = 0;
function ok(n, c){ if(!c){ fallos++; console.log('  ✗ ' + n); } else console.log('  ✓ ' + n); }
function cerca(a, b){ return Math.abs(a - b) < 0.005; }
function espera(ms){ return new Promise(function(r){ setTimeout(r, ms); }); }

var html = fs.readFileSync(path.join(__dirname, '..', 'dist', 'prototipo.html'), 'utf8');
var errores = [];
var dom = new JSDOM(html, { runScripts:'dangerously', pretendToBeVisual:true, url:'https://ejemplo.test/',
  beforeParse: function(w){ w.HTMLElement.prototype.scrollIntoView = function(){}; w.scrollTo = function(){};
    w.print = function(){ w.__imprimio = true; }; w.URL.createObjectURL = function(){ w.__descargas = (w.__descargas || 0) + 1; return 'blob:x'; };
    w.URL.revokeObjectURL = function(){}; } });
var w = dom.window, d = w.document;
dom.virtualConsole.on('jsdomError', function(e){ errores.push(e.message); });
function $(id){ return d.getElementById(id); }
function clic(sel){ var el = typeof sel === 'string' ? d.querySelector(sel) : sel; el.dispatchEvent(new w.MouseEvent('click', {bubbles:true})); }
function escribir(el, v){ el.value = v; el.dispatchEvent(new w.Event('input', {bubbles:true})); el.dispatchEvent(new w.Event('change', {bubbles:true})); }
function ult(){ return w.__ULT2; }

var CASAS = [{modo:'serie', serie:'Activa', desde:'2000-01-01', hasta:'2020-12-31'}, {modo:'serie', serie:'TEA_Prop', desde:'2021-01-01', hasta:'2024-03-31'},
             {modo:'serie', serie:'Activa', desde:'2024-04-01', hasta:null}];
function sumarMes(k, n){ var p = k.split('-'), y = +p[0], m = +p[1] - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); }

(async function(){
  console.log('\nPrototipo 1 — carga');
  ok('motor y tasas embebidos', !!w.LiquidadorEngine && !!w.TASAS);
  ok('sin datos: el total muestra "—"', /—/.test($('tarjetaRes').textContent));
  ok('la píldora informa la fecha de los datos', /Tasas al/.test($('pillTxt').textContent));

  console.log('\nPrototipo 2 — ejemplo: el total coincide con el motor (entrada armada en forma independiente)');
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

  console.log('\nPrototipo 3 — cambiar a imputación legal == motor actual (liquidar)');
  clic('[data-act="imputacion"][data-v="legal"]'); await espera(300);
  var legal = E.liquidar({series:S, cuotas:cuotas, pagos:pagos.map(function(p){ return {fecha:p.fecha, monto:p.monto}; }), tramos:CASAS, fechaCorte:'2026-11-30'});
  ok('total legal == liquidar() (' + legal.total.toFixed(2) + ')', cerca(ult().res.total, legal.total));
  ok('la legal da más que la designada (el pago va primero a intereses viejos)', legal.total > esperado.total);
  clic('[data-act="imputacion"][data-v="designada"]'); await espera(300);

  console.log('\nPrototipo 4 — vistas de la planilla');
  ['cuota', 'mes', 'detalle', 'comparar'].forEach(function(v){
    clic('[data-vista="' + v + '"]');
    ok('vista "' + v + '" muestra una tabla', !!d.querySelector('#vistaRes table'));
  });
  ok('comparar incluye la tasa pasiva y la imputación', /pasiva/i.test($('vistaRes').textContent) && /Imputación de los pagos/.test($('vistaRes').textContent));
  clic('[data-vista="cuota"]');
  var filasCuota = d.querySelectorAll('#vistaRes tbody tr').length;
  ok('planilla por cuota: una fila por cuota (24)', filasCuota === 24);
  ok('la planilla por cuota suma el total', $('vistaRes').querySelector('tfoot').textContent.indexOf(E.formatearMoneda(esperado.total)) >= 0);

  console.log('\nPrototipo 5 — formato argentino, avisos y fechas inválidas');
  var corte = $('corte');
  escribir(corte, '31/12/2024'); await espera(300);
  ok('corte en dd/mm/aaaa aceptado', w.__st().corte === '2024-12-31');
  ok('avisa cuotas posteriores al corte', /después de la fecha de corte/.test($('tarjetaAvisos').textContent));
  escribir(corte, '31/02/2025'); await espera(300);
  ok('fecha inexistente marcada en rojo', corte.classList.contains('invalido'));
  ok('y avisada en la revisión', /No se entiende "31\/02\/2025"/.test($('tarjetaAvisos').textContent));
  escribir(corte, '30/11/2026'); await espera(300);
  var celda = d.querySelector('[data-k="meses.0.cuota"]');
  escribir(celda, '150.000,50'); await espera(300);
  ok('monto "150.000,50" se interpreta como 150000,5', w.__st().meses[0].cuota === 150000.5);
  ok('y se muestra formateado', celda.value === '150.000,50');
  escribir(celda, '150000'); await espera(300);

  console.log('\nPrototipo 6 — generador y pegar desde Excel');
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

  console.log('\nPrototipo 7 — civil: capital con fecha de mora');
  clic('[data-materia="civil"]'); await espera(250);
  clic('[data-act="agregar-capital"]');
  escribir(d.querySelector('[data-k="capitales.0.concepto"]'), 'Daño moral');
  escribir(d.querySelector('[data-k="capitales.0.monto"]'), '100.000');
  escribir(d.querySelector('[data-k="capitales.0.fecha"]'), '11/01/2024');
  escribir(corte, '31/03/2024'); await espera(300);
  // Caso oficial A: TEA Prop 11/01/2024 -> 31/03/2024 = $65.851,29 de interés
  ok('civil reproduce el caso oficial ($65.851,29)', cerca(ult().res.interes, 65851.29032258065));
  ok('la línea de tiempo muestra el tramo TEA', /TEA Sucursales/.test($('lineaTasas').textContent));

  console.log('\nPrototipo 7b — LRT: criterio "Trotelli" (TEA hasta 03/2024, TNA Banco Nación desde 04/2024)');
  clic('[data-materia="lrt"]'); await espera(250);
  if(!d.querySelector('[data-k="capitales.0.monto"]')) clic('[data-act="agregar-capital"]');
  escribir(d.querySelector('[data-k="capitales.0.monto"]'), '100.000');
  escribir(d.querySelector('[data-k="capitales.0.fecha"]'), '11/01/2024');
  escribir(corte, '31/10/2024'); await espera(300);
  var TROTELLI = [{modo:'serie', serie:'TNA_BNA', desde:'2015-01-01', hasta:'2020-12-31'}, {modo:'serie', serie:'TEA_Prop', desde:'2021-01-01', hasta:'2024-03-31'},
                  {modo:'serie', serie:'TNA_BNA', desde:'2024-04-01', hasta:null}];
  var lrt = E.liquidar({series:S, cuotas:[{fecha:'2024-01-11', monto:100000}], pagos:[], tramos:TROTELLI, fechaCorte:'2024-10-31'});
  ok('LRT == motor con tramos Trotelli (' + lrt.interes.toFixed(2) + ')', cerca(ult().res.interes, lrt.interes));
  ok('la línea de tiempo muestra Banco Nación', /Banco Naci/.test($('lineaTasas').textContent));

  console.log('\nPrototipo 8 — exportar, imprimir y copiar');
  clic('[data-act="imprimir"]');
  ok('imprimir arma la planilla sin el nombre de la app', w.__imprimio && /Liquidación de intereses/.test($('areaImpresion').textContent) && !/Herramientas de cálculo/.test($('areaImpresion').textContent));
  clic('[data-act="excel"]'); clic('[data-act="guardar"]');
  ok('Excel y Guardar generan archivos', w.__descargas === 2);
  clic('[data-act="copiar"]');
  ok('copiar avisa', /copiado/.test($('toast').textContent));

  console.log('\nPrototipo 9 — sin errores de ejecución');
  ok('sin jsdomError', errores.length === 0);
  errores.forEach(function(e){ console.log('    · ' + String(e).split('\n')[0]); });

  console.log('\n----------------------------------------');
  console.log(fallos === 0 ? '✓ PROTOTIPO OK\n' : '✗ ' + fallos + ' FALLOS EN EL PROTOTIPO\n');
  process.exit(fallos === 0 ? 0 : 1);
})();
