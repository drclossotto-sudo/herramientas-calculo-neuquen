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

// ===== Liquidación por cuota =====
console.log('\nTest Q — Por cuota, imputación legal == liquidar() en 500 casos al azar');
function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
var azar = rng(20261204), peorDif = 0, sumasOk = 1;
function iso(ts) { return E.fechaISO(ts); }
function entre(a, b) { return a + Math.floor(azar() * (b - a + 1)); }
for (var caso = 0; caso < 500; caso++) {
  var base = E.parseFecha('20' + entre(16, 25) + '-' + String(entre(1, 12)).padStart(2, '0') + '-' + String(entre(1, 28)).padStart(2, '0'));
  var nC = entre(1, 18), cs = [], ps = [], dia = 86400000;
  for (var k = 0; k < nC; k++) cs.push({ fecha: iso(base + k * 30 * dia + entre(0, 5) * dia), monto: Math.round(azar() * 300000 * 100) / 100 });
  var nP = entre(0, 8);
  for (var k2 = 0; k2 < nP; k2++) ps.push({ fecha: iso(base + entre(-40, nC * 30 + 60) * dia), monto: Math.round(azar() * 250000 * 100) / 100 });
  var inp = { series: S, cuotas: cs, pagos: ps, fechaCorte: iso(Math.min(base + (nC * 30 + entre(0, 400)) * dia, E.parseFecha('2026-12-31'))),
    tramos: [{ modo: 'serie', serie: 'Activa', desde: '2000-01-01', hasta: '2020-12-31' }, { modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: '2024-03-31' }, { modo: 'serie', serie: 'Activa', desde: '2024-04-01', hasta: null }] };
  if (azar() < 0.3) inp.capitalizacion = { activada: true, hitos: [iso(base + entre(10, nC * 30 + 200) * dia)] };
  if (azar() < 0.3) inp.adicional = { activada: true, modo: 'anual', valor: entre(5, 40) };
  var x = E.liquidar(inp), y = E.liquidarPorCuota(inp);
  ['capital', 'interes', 'total', 'totalPagos', 'saldoAFavor', 'totalCuotas'].forEach(function (k3) { peorDif = Math.max(peorDif, Math.abs(x[k3] - y[k3])); });
  var sPend = 0; y.cuotas.forEach(function (c) { sPend += c.totalPendiente; });
  if (Math.abs(sPend - y.total) > 1e-6) sumasOk = 0;
}
check('máxima diferencia de totales (centavos de peso)', Math.round(peorDif * 100), 0);
check('la suma de las cuotas da el total en todos los casos', sumasOk, 1);

console.log('\nTest R — Por cuota reproduce los casos oficiales (días y tasa acumulada)');
var RA = E.liquidarPorCuota({ series: S, cuotas: [{ fecha: '2024-01-11', monto: 100000 }],
  tramos: [{ modo: 'serie', serie: 'TEA_Prop', desde: '2021-01-01', hasta: null }], fechaCorte: '2024-03-31' });
check('días de mora (oficial 81)', RA.cuotas[0].dias, 81);
check('tasa acumulada (oficial 65,85 %)', RA.cuotas[0].tasaAcumuladaPct, 65.8513, 0.0001);
check('interés (oficial $65.851,29)', RA.interes, 65851.29, 0.02);

console.log("\nTest S — Imputación designada ('cada pago a su mes'), 10%/mes");
var DOS = [{ fecha: '2024-01-01', monto: 100000, clave: 'ene' }, { fecha: '2024-02-01', monto: 100000, clave: 'feb' }];
var S1 = E.liquidarPorCuota({ cuotas: DOS, pagos: [{ fecha: '2024-01-25', monto: 100000, cuota: 'feb' }],
  tramos: FIJA10, fechaCorte: '2024-03-31', imputacion: 'designada' });
check('pago adelantado de febrero: febrero queda cancelada', S1.cuotas[1].totalPendiente, 0);
check('enero impaga: 100000 + 3 meses al 10%', S1.cuotas[0].totalPendiente, 130000);
var S1L = E.liquidarPorCuota({ cuotas: DOS, pagos: [{ fecha: '2024-01-25', monto: 100000, cuota: 'feb' }],
  tramos: FIJA10, fechaCorte: '2024-03-31', imputacion: 'legal' });
var S1V = E.liquidar({ cuotas: DOS, pagos: [{ fecha: '2024-01-25', monto: 100000 }], tramos: FIJA10, fechaCorte: '2024-03-31' });
check("en modo 'legal' la designación se ignora (== liquidar)", S1L.total, S1V.total, 1e-6);
var S2 = E.liquidarPorCuota({ cuotas: DOS, pagos: [{ fecha: '2024-03-01', monto: 50000, cuota: 'feb' }],
  tramos: FIJA10, fechaCorte: '2024-03-31', imputacion: 'designada' });
// feb (tardío): cubre sus 10000 de interés y 40000 de capital -> quedan 60000 (+6000 en marzo)
check('pago tardío de febrero: primero sus intereses, después su capital', S2.cuotas[1].capitalPendiente, 60000);
check('total designado (160000 + 36000)', S2.total, 196000);
var S3 = E.liquidarPorCuota({ cuotas: DOS, pagos: [{ fecha: '2024-02-01', monto: 150000, cuota: 'feb' }],
  tramos: FIJA10, fechaCorte: '2024-03-31', imputacion: 'designada' });
// feb cancelada (100000); el sobrante 50000 va a enero: 10000 de interés + 40000 de capital
check('el sobrante va a la deuda más antigua (enero: 60000)', S3.cuotas[0].capitalPendiente, 60000);
check('total (60000 + 12000)', S3.total, 72000);

console.log('\n----------------------------------------');
console.log(corridos + ' comprobaciones · ' + (corridos - fallos) + ' OK · ' + fallos + ' fallidas');
console.log(fallos === 0 ? '✓ TODOS LOS TESTS PASARON\n' : '✗ HAY FALLOS\n');
process.exit(fallos === 0 ? 0 : 1);
