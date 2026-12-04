/*
 * Casos de prueba del motor. Correr con:  node tests/engine.test.js
 *
 * REGRESIÓN OFICIAL: los tests A y B reproducen, al centavo, dos corridas del
 * calculador oficial del Poder Judicial de Neuquén (ver referencias/calibracion.md).
 * MECÁNICA: los tests C'..G usan tasa mensual fija (o series) con números que
 * cierran redondos, para verificar imputación, capitalización, adicional y tramos.
 */
var E = require('../src/engine.js');
var TASAS = require('../data/tasas.json');
var S = TASAS.series;

var fallos = 0, corridos = 0;
function check(nombre, real, esperado, tol) {
  corridos++;
  var ok = Math.abs(real - esperado) <= (tol || 0.01);
  if (!ok) { fallos++; console.log('  ✗ ' + nombre + '  ->  obtuve ' + real + ', esperaba ' + esperado); }
  else console.log('  ✓ ' + nombre + '  = ' + real);
}

// Tramo preset alimentos (Casas): TEA_Prop hasta 2024-03-31, Activa desde 2024-04-01
var PRESET = [
  { modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: '2024-03-31', etiqueta: 'TEA Sucursales' },
  { modo: 'serie', serie: 'Activa',   desde: '2024-04-01', hasta: null,          etiqueta: 'Activa BPN' }
];

console.log('\nTest A — REGRESIÓN OFICIAL: TEA Prop, 11/01/2024 a 31/03/2024 (mes final completo)');
var A = E.liquidar({ series: S, cuotas: [{ fecha: '2024-01-11', monto: 100000 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: null }], fechaCorte: '2024-03-31' });
check('interés (oficial $65.851,29)', A.interes, 65851.29, 0.02);
check('total  (oficial $165.851,29)', A.total, 165851.29, 0.02);

console.log('\nTest B — REGRESIÓN OFICIAL: TEA Prop, 11/01/2024 a 15/02/2024 (mes final parcial)');
var B = E.liquidar({ series: S, cuotas: [{ fecha: '2024-01-11', monto: 100000 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: null }], fechaCorte: '2024-02-15' });
check('interés (oficial $29.298,19)', B.interes, 29298.19, 0.02);

console.log("\nTest C' — Imputación art. 903 (pago parcial < interés), meses completos, 10%/mes");
var C = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 100000 }],
  tramos: [{ modo: 'mensual_fija', valor: 10, desde: '2024-01-01', hasta: null }],
  pagos: [{ fecha: '2024-02-01', monto: 4000 }], fechaCorte: '2024-02-29' });
check('capital (intacto)', C.capital, 100000);
check('interés (10000-4000 +10000)', C.interes, 16000);
check('total pagos', C.totalPagos, 4000);

console.log("\nTest D' — Dos cuotas, 10%/mes, meses completos");
var D = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 100000 }, { fecha: '2024-02-01', monto: 100000 }],
  tramos: [{ modo: 'mensual_fija', valor: 10, desde: '2024-01-01', hasta: null }], fechaCorte: '2024-02-29' });
check('capital', D.capital, 200000);
check('interés (10000 + 20000)', D.interes, 30000);

console.log("\nTest E' — Capitalización art. 770 (hito 01/02), 10%/mes");
var Ee = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 100000 }],
  tramos: [{ modo: 'mensual_fija', valor: 10, desde: '2024-01-01', hasta: null }],
  capitalizacion: { activada: true, hitos: ['2024-02-01'] }, fechaCorte: '2024-02-29' });
check('capital (100000+10000)', Ee.capital, 110000);
check('interés (110000·10%)', Ee.interes, 11000);
check('total', Ee.total, 121000);

console.log("\nTest F' — Adicional judicial anual 24% (=2%/mes) sobre base 10%/mes");
var F = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 100000 }],
  tramos: [{ modo: 'mensual_fija', valor: 10, desde: '2024-01-01', hasta: null }],
  adicional: { activada: true, modo: 'anual', valor: 24 }, fechaCorte: '2024-01-31' });
check('interés (100000·12%)', F.interes, 12000);

console.log('\nTest G — Preset alimentos cruzando el tramo TEA_Prop→Activa (ene a may 2024, meses completos)');
var G = E.liquidar({ series: S, cuotas: [{ fecha: '2024-01-01', monto: 100000 }],
  tramos: PRESET, fechaCorte: '2024-05-31' });
// 25.23+23.60+25.16 (TEA_Prop) + 7.21+4.42 (Activa) = 85.62%
check('interés (85,62% => $85.620)', G.interes, 85620, 0.5);

console.log('\nTest H — Generador de cuotas mensuales (día 11)');
var cu = E.generarCuotas({ montoMensual: 50000, desde: '2024-01', hasta: '2024-12' });
check('cantidad', cu.length, 12);
check('primera 2024-01-11', cu[0].fecha === '2024-01-11' ? 1 : 0, 1);

console.log('\nTest I — Días del mes: febrero bisiesto vs no bisiesto');
check('feb 2024 (bisiesto) = 29', E.diasDelMes(E.parseFecha('2024-02-15')), 29);
check('feb 2025 (no bisiesto) = 28', E.diasDelMes(E.parseFecha('2025-02-15')), 28);
check('feb 2028 (bisiesto) = 29', E.diasDelMes(E.parseFecha('2028-02-15')), 29);

console.log('\nTest J — Febrero NO bisiesto (2025) parcial: 01/02 a 14/02, TEA Prop 11,48%/mes');
var J = E.liquidar({ series: S, cuotas: [{ fecha: '2025-02-01', monto: 100000 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: null }], fechaCorte: '2025-02-14' });
// 11,48% × 14/28 = 5,74% -> $5.740   (si usara 29 días daría $5.542, incorrecto)
check('interés (14/28 días => $5.740)', J.interes, 5740, 0.5);

// K-N: pagos adelantados. Antes un pago anterior a la primera cuota se perdía sin aviso,
// y el excedente de un pago quedaba como "saldo a favor" sin aplicarse a la cuota siguiente.
var FIJA10 = [{ modo: 'mensual_fija', valor: 10, desde: '2024-01-01', hasta: null }];

console.log('\nTest K — Pago ANTERIOR a la primera cuota (en término / adelantado), 10%/mes');
var K = E.liquidar({ cuotas: [{ fecha: '2024-02-01', monto: 100000 }], pagos: [{ fecha: '2024-01-20', monto: 40000 }],
  tramos: FIJA10, fechaCorte: '2024-03-31' });
check('capital (100000 - 40000 adelantado)', K.capital, 60000);
check('interés (60000 × 20%, feb + mar)', K.interes, 12000);
check('total pagos (el pago no se pierde)', K.totalPagos, 40000);
check('saldo a favor final', K.saldoAFavor, 0);

console.log('\nTest L — El excedente de un pago se aplica a la cuota siguiente, 10%/mes');
var L = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 50000 }, { fecha: '2024-03-01', monto: 100000 }],
  pagos: [{ fecha: '2024-02-01', monto: 80000 }], tramos: FIJA10, fechaCorte: '2024-04-30' });
// ene: 5000 de interés; pago 80000 = 5000 interés + 50000 capital + 25000 a favor; mar: 100000 - 25000
check('capital (100000 - 25000 de saldo a favor)', L.capital, 75000);
check('interés (75000 × 20%, mar + abr)', L.interes, 15000);
check('total', L.total, 90000);
check('saldo a favor final', L.saldoAFavor, 0);

console.log('\nTest M — Pago mayor que toda la deuda: queda saldo a favor final, 10%/mes');
var M = E.liquidar({ cuotas: [{ fecha: '2024-01-01', monto: 50000 }], pagos: [{ fecha: '2024-02-01', monto: 60000 }],
  tramos: FIJA10, fechaCorte: '2024-02-29' });
check('capital', M.capital, 0);
check('saldo a favor (60000 - 5000 - 50000)', M.saldoAFavor, 5000);

console.log('\nTest N — Con tasa real: cuota 100.000 con pago en término de 40.000 == cuota neta de 60.000');
var ACT = [{ modo: 'serie', serie: 'Activa', desde: '2024-04-01', hasta: null }];
var N1 = E.liquidar({ series: S, cuotas: [{ fecha: '2024-05-11', monto: 100000 }], pagos: [{ fecha: '2024-05-05', monto: 40000 }],
  tramos: ACT, fechaCorte: '2024-12-31' });
var N2 = E.liquidar({ series: S, cuotas: [{ fecha: '2024-05-11', monto: 60000 }], tramos: ACT, fechaCorte: '2024-12-31' });
check('total con pago en término == total cuota neta', N1.total, N2.total, 0.01);

console.log('\nTest O — Fechas: formato argentino y fechas inexistentes');
check('15/08/2024 == 2024-08-15', E.parseFecha('15/08/2024'), E.parseFecha('2024-08-15'));
var inexistente = 0; try { E.parseFecha('2024-02-31'); } catch (e) { inexistente = 1; }
check('31/02 se rechaza (antes se corría al 2 de marzo)', inexistente, 1);
var g31 = E.generarCuotas({ montoMensual: 1, dia: 31, desde: '2024-01', hasta: '2024-04' }).map(function (c) { return c.fecha; }).join(',');
check('generador día 31 usa el último día de cada mes', g31 === '2024-01-31,2024-02-29,2024-03-31,2024-04-30' ? 1 : 0, 1);

console.log('\nTest P — Revisión previa: avisa lo que antes se ignoraba en silencio');
function tieneAviso(av, nivel, re) { return av.some(function (a) { return a.nivel === nivel && re.test(a.texto); }) ? 1 : 0; }
var R = E.revisar({ series: S, fechaCorte: '2024-06-30',
  cuotas: [{ fecha: '2024-05-11', monto: 100000 }, { fecha: '2024-09-11', monto: 100000 }, { fecha: '2024-05-12', monto: -5 }],
  pagos: [{ fecha: '2024-08-01', monto: 50000 }],
  tramos: [{ modo: 'serie', serie: 'Activa', desde: '2024-04-01', hasta: null }, { modo: 'anual', valor: 0, desde: '2024-06-01', hasta: null, etiqueta: 'Pactada' }] });
check('cuota posterior al corte', tieneAviso(R, 'aviso', /cuota vence después de la fecha de corte/), 1);
check('pago posterior al corte', tieneAviso(R, 'aviso', /pago es posterior a la fecha de corte/), 1);
check('monto negativo', tieneAviso(R, 'error', /monto negativo/), 1);
check('tramos superpuestos', tieneAviso(R, 'aviso', /se superponen/), 1);
var R2 = E.revisar({ series: S, fechaCorte: '2026-12-20', cuotas: [{ fecha: '2024-01-11', monto: 1 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: '2024-02-29' }, { modo: 'serie', serie: 'Activa', desde: '2024-04-01', hasta: null }] });
check('hueco sin tasa (marzo 2024)', tieneAviso(R2, 'error', /No hay tasa definida del 01\/03\/2024 al 31\/03\/2024/), 1);
check('último mes publicado = provisorio', tieneAviso(R2, 'info', /provisorio/), 1);
var R3 = E.revisar({ series: S, fechaCorte: '2024-06-30', cuotas: [{ fecha: '2016-05-11', monto: 1 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2000-01-01', hasta: null }] });
check('serie sin datos en el período (TEA 2016)', tieneAviso(R3, 'error', /no tiene datos para mayo 2016/), 1);
var R4 = E.revisar({ series: S, fechaCorte: '2024-06-30', cuotas: [{ fecha: '2024-05-11', monto: 1 }],
  tramos: [{ modo: 'serie', serie: 'Activa', desde: '2024-01-01', hasta: null }] });
check('carga correcta: sin avisos', R4.length, 0);

console.log('\n----------------------------------------');
console.log(corridos + ' comprobaciones · ' + (corridos - fallos) + ' OK · ' + fallos + ' fallidas');
console.log(fallos === 0 ? '✓ TODOS LOS TESTS PASARON\n' : '✗ HAY FALLOS\n');
process.exit(fallos === 0 ? 0 : 1);
