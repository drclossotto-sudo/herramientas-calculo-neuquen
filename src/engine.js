/*
 * engine.js — Motor de cálculo del Liquidador de Intereses sobre Alimentos (Neuquén)
 *
 * Puro: sin DOM. Corre en Node (module.exports) y en el navegador (window.LiquidadorEngine).
 *
 * MÉTODO (calibrado contra el calculador oficial del Poder Judicial de Neuquén,
 * cintereses.agjusneuquen.gob.ar — validado al centavo, ver referencias/calibracion.md):
 *
 *   Las tasas son MENSUALES (% por mes). Para cada segmento dentro de un mes M:
 *       interés = capital × (tasaMensual_M / 100) × (díasDelSegmento / díasDelMes_M)
 *   Un mes completo devenga la tasa mensual plena; un mes parcial, proporcional a
 *   los días. El cómputo es INCLUSIVE: la cuota devenga desde su mora (día 11) y
 *   hasta la fecha de corte inclusive (por eso el fin del cálculo = corte + 1 día).
 *
 * Base legal:
 *   - Art. 552 CCyC : intereses sobre alimentos (mora desde el vencimiento; adicional judicial opcional).
 *   - Arts. 900-901 : imputación a la deuda más antigua (satisfecho por el modelo agregado).
 *   - Art. 903 CCyC : el pago se imputa PRIMERO a intereses, luego a capital.
 *   - Pago adelantado o excedente (sin deuda vencida a imputar): queda como saldo a
 *     favor y se aplica a la cuota siguiente apenas vence, antes de devengar intereses.
 *   - Art. 770 CCyC : capitalización (anatocismo) — apagada por defecto, opcional por hitos.
 */
(function (global) {
  'use strict';

  var MS_DIA = 86400000;
  var MESES = ['01','02','03','04','05','06','07','08','09','10','11','12'];

  // ---- Utilidades de fecha (UTC) ----
  // Acepta AAAA-MM-DD y también DD/MM/AAAA. Rechaza fechas inexistentes (31/02) en vez
  // de correrlas al mes siguiente.
  function parseFecha(s) {
    if (s instanceof Date) return Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate());
    var txt = String(s).trim(), y, mo, d, m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(txt))) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(txt))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
    else throw new Error('Fecha inválida: "' + s + '" (se espera DD/MM/AAAA)');
    var ts = Date.UTC(y, mo - 1, d), chk = new Date(ts);
    if (chk.getUTCFullYear() !== y || chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d)
      throw new Error('Fecha inexistente: "' + s + '"');
    return ts;
  }
  function diasEntre(a, b) { return Math.round((b - a) / MS_DIA); }
  function sumarDias(ts, n) { return ts + n * MS_DIA; }
  function fechaISO(ts) {
    var d = new Date(ts);
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') +
           '-' + String(d.getUTCDate()).padStart(2, '0');
  }
  function ym(ts) { var d = new Date(ts); return d.getUTCFullYear() + '-' + MESES[d.getUTCMonth()]; }
  function primerDiaMesSiguiente(ts) { var d = new Date(ts); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); }
  function diasDelMes(ts) { var d = new Date(ts); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); }

  function tramoEn(tramos, ts) {
    for (var i = 0; i < tramos.length; i++) {
      var t = tramos[i];
      if (ts >= t._desde && (t._hasta === null || ts <= t._hasta)) return t;
    }
    return null;
  }

  // Tasa MENSUAL (%) de la tasa base de un tramo, para el mes del segmento que empieza en ts.
  function tasaMensualBase(tramo, ts, series) {
    switch (tramo.modo) {
      case 'serie':
        var s = series && series[tramo.serie];
        if (!s) throw new Error('Serie de tasa no cargada: ' + tramo.serie);
        var v = s[ym(ts)];
        if (v == null) {
          var _ks = Object.keys(s).sort();
          throw new Error('No hay datos de la tasa "' + tramo.serie + '" para ' + ym(ts) +
            ' (esta serie sólo tiene datos de ' + _ks[0] + ' a ' + _ks[_ks.length - 1] +
            '). Elegí otra tasa o ajustá el tramo.');
        }
        return v;
      case 'mensual_fija': return tramo.valor;        // tasa mensual constante (%)
      case 'anual':        return tramo.valor / 12;   // tasa anual -> proporcional mensual
      default: throw new Error('Modo de tramo desconocido: ' + tramo.modo);
    }
  }

  // ---- Generador de cuotas mensuales (día 11 por defecto) ----
  // Si el día no existe en el mes (29-31), se usa el último día de ese mes.
  function generarCuotas(cfg) {
    var dia = cfg.dia || 11;
    var d = /^(\d{4})-(\d{2})$/.exec(cfg.desde), h = /^(\d{4})-(\d{2})$/.exec(cfg.hasta);
    if (!d || !h) throw new Error('desde/hasta deben ser YYYY-MM');
    var y = +d[1], m = +d[2], yh = +h[1], mh = +h[2], out = [];
    while (y < yh || (y === yh && m <= mh)) {
      var mm = String(m).padStart(2, '0');
      var dd = Math.min(dia, new Date(Date.UTC(y, m, 0)).getUTCDate());
      out.push({ fecha: y + '-' + mm + '-' + String(dd).padStart(2, '0'), monto: cfg.montoMensual,
                 etiqueta: 'Cuota ' + mm + '/' + y });
      m++; if (m > 12) { m = 1; y++; }
    }
    return out;
  }

  // ---- Núcleo: liquidación ----
  function liquidar(input) {
    var series = input.series || {};

    var tramos = (input.tramos || []).map(function (t) {
      return { modo: t.modo || 'serie', serie: t.serie, valor: t.valor, etiqueta: t.etiqueta || '',
               _desde: parseFecha(t.desde), _hasta: t.hasta ? parseFecha(t.hasta) : null };
    }).sort(function (a, b) { return a._desde - b._desde; });

    var cuotas = (input.cuotas || []).map(function (c) {
      return { _fecha: parseFecha(c.fecha), monto: c.monto, etiqueta: c.etiqueta || '' };
    }).sort(function (a, b) { return a._fecha - b._fecha; });

    var pagos = (input.pagos || []).map(function (p) {
      return { _fecha: parseFecha(p.fecha), monto: p.monto };
    }).sort(function (a, b) { return a._fecha - b._fecha; });

    var capOn = !!(input.capitalizacion && input.capitalizacion.activada);
    var hitos = capOn ? (input.capitalizacion.hitos || []).map(parseFecha) : [];

    if (cuotas.length === 0) throw new Error('No hay cuotas cargadas.');
    var corte = parseFecha(input.fechaCorte);
    if (corte < cuotas[0]._fecha) throw new Error('La fecha de corte es anterior a la primera cuota.');
    // La línea de tiempo arranca en el primer evento: un pago anterior a la primera
    // cuota (pago en término o adelantado) también se registra, como saldo a favor.
    var inicio = (pagos.length && pagos[0]._fecha < cuotas[0]._fecha) ? pagos[0]._fecha : cuotas[0]._fecha;
    var fin = sumarDias(corte, 1); // cómputo inclusive del día de corte

    // Adicional judicial (art. 552 in fine) — opcional. modo 'anual' (default) o 'mensual_fija'.
    var adic = (input.adicional && input.adicional.activada) ? {
      modo: input.adicional.modo || 'anual', valor: input.adicional.valor,
      tipo: input.adicional.tipo || 'TNA', etiqueta: input.adicional.etiqueta || 'Adicional judicial (art. 552)',
      _desde: input.adicional.desde ? parseFecha(input.adicional.desde) : inicio,
      _hasta: input.adicional.hasta ? parseFecha(input.adicional.hasta) : null
    } : null;

    // ---- Breakpoints ----
    var bps = {};
    function addBp(ts) { if (ts >= inicio && ts <= fin) bps[ts] = true; }       // estructurales
    function addEv(ts) { if (ts >= inicio && ts <= corte) bps[ts] = true; }     // eventos
    addBp(inicio); addBp(fin);
    cuotas.forEach(function (c) { addEv(c._fecha); });
    pagos.forEach(function (p) { addEv(p._fecha); });
    hitos.forEach(function (h) { addEv(h); });
    tramos.forEach(function (t) { addBp(t._desde); if (t._hasta !== null) addBp(sumarDias(t._hasta, 1)); });
    if (adic) { addBp(adic._desde); if (adic._hasta !== null) addBp(sumarDias(adic._hasta, 1)); }
    // Inicio de cada mes (para segmentar el devengo mes a mes)
    var cur = primerDiaMesSiguiente(inicio);
    while (cur < fin) { addBp(cur); cur = primerDiaMesSiguiente(cur); }

    var fechas = Object.keys(bps).map(Number).sort(function (a, b) { return a - b; });

    var capital = 0, interes = 0, totalCuotas = 0, totalPagos = 0, saldoAFavor = 0;
    var filas = [];

    for (var i = 0; i < fechas.length; i++) {
      var ts = fechas[i];

      // 1) Devengar sobre [prev, ts) — un solo mes y un solo tramo (garantizado por los breakpoints)
      if (i > 0) {
        var prev = fechas[i - 1], d = diasEntre(prev, ts);
        if (d > 0 && capital > 0) {
          var tr = tramoEn(tramos, prev);
          if (!tr) throw new Error('Sin tasa definida para el mes ' + ym(prev) +
            ': ningún tramo cubre ese período. Agregá o extendé un tramo que lo incluya.');
          var rBase = tasaMensualBase(tr, prev, series);
          var rAdic = 0;
          if (adic && prev >= adic._desde && (adic._hasta === null || prev <= adic._hasta)) {
            rAdic = adic.modo === 'anual' ? adic.valor / 12 : adic.valor;
          }
          var dMes = diasDelMes(prev), factor = d / dMes;
          var devengado = capital * ((rBase + rAdic) / 100) * factor;
          interes += devengado;
          var det = tr.etiqueta || (tr.modo === 'serie' ? tr.serie : (rBase + '% mensual'));
          if (rAdic > 0) det += ' + ' + adic.etiqueta + ' (' + rAdic.toFixed(2) + '%/mes)';
          filas.push({ tipo: 'devengamiento', desde: fechaISO(prev), hasta: fechaISO(sumarDias(ts, -1)),
            evento: 'Interés', detalle: det, mes: ym(prev), dias: d, diasMes: dMes,
            tasaMensualPct: rBase + rAdic, tasaBaseMensualPct: rBase, tasaAdicMensualPct: rAdic,
            capitalBase: capital, interesSegmento: devengado, capital: capital, interes: interes });
        }
      }

      // 2) Vencimiento de cuotas en ts. Si hay saldo a favor (pago adelantado o
      //    excedente de un pago anterior) se aplica a la cuota apenas vence, antes
      //    de que empiece a devengar intereses.
      for (var ci = 0; ci < cuotas.length; ci++) if (cuotas[ci]._fecha === ts) {
        capital += cuotas[ci].monto; totalCuotas += cuotas[ci].monto;
        var cubierto = Math.min(saldoAFavor, cuotas[ci].monto);
        if (cubierto < 1e-9) cubierto = 0;
        capital -= cubierto; saldoAFavor -= cubierto;
        var detCuota = cuotas[ci].etiqueta;
        if (cubierto) detCuota = (detCuota ? detCuota + ' — ' : '') + 'cubierta con saldo a favor: ' + formatearMoneda(cubierto);
        filas.push({ tipo: 'cuota', fecha: fechaISO(ts), evento: 'Vence cuota', detalle: detCuota,
          monto: cuotas[ci].monto, aplicadoSaldo: cubierto, capital: capital, interes: interes });
      }

      // 3) Capitalización (art. 770) en ts
      if (capOn && hitos.indexOf(ts) !== -1 && interes > 0) {
        var capz = interes; capital += capz; interes = 0;
        filas.push({ tipo: 'capitalizacion', fecha: fechaISO(ts), evento: 'Capitalización (art. 770)',
          detalle: 'Interés incorporado al capital', capitalizado: capz, capital: capital, interes: interes });
      }

      // 4) Pagos en ts — imputación art. 903 (interés primero, luego capital)
      for (var pi = 0; pi < pagos.length; pi++) if (pagos[pi]._fecha === ts) {
        var restante = pagos[pi].monto; totalPagos += pagos[pi].monto;
        var aInteres = Math.min(restante, interes); interes -= aInteres; restante -= aInteres;
        var aCapital = Math.min(restante, capital); capital -= aCapital; restante -= aCapital;
        if (restante > 1e-9) saldoAFavor += restante;
        var detPago = (aInteres || aCapital) ? 'Imputado a interés y luego a capital (art. 903)' : '';
        if (restante > 1e-9) detPago = detPago
          ? detPago + '; el excedente (' + formatearMoneda(restante) + ') queda como saldo a favor para las cuotas siguientes'
          : 'Sin deuda vencida: queda como saldo a favor (' + formatearMoneda(restante) + ') para las cuotas siguientes';
        filas.push({ tipo: 'pago', fecha: fechaISO(ts), evento: 'Pago',
          detalle: detPago, pago: pagos[pi].monto,
          aInteres: aInteres, aCapital: aCapital, aFavor: restante > 1e-9 ? restante : 0,
          capital: capital, interes: interes });
      }
    }

    return {
      capital: capital, interes: interes, total: capital + interes,
      totalCuotas: totalCuotas, totalPagos: totalPagos, saldoAFavor: saldoAFavor > 1e-6 ? saldoAFavor : 0,
      fechaCorte: fechaISO(corte), filas: filas
    };
  }

  // ---- Revisión previa de la carga ----
  // Devuelve avisos {nivel: 'error'|'aviso'|'info', texto} sobre lo que el cálculo ignoraría
  // o resolvería en silencio. No modifica nada ni detiene el cálculo. `hoy` (YYYY-MM-DD) es opcional.
  var NOMBRE_SERIE = { Activa: 'Activa BPN', TEA_Prop: 'TEA Sucursales', TNA_BNA: 'TNA Banco Nación',
                       Pasiva: 'Pasiva BPN', Promedio: 'Promedio BPN', TNA: 'TNA BPN' };
  var MES_LARGO = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  function fechaAR(ts) { var d = new Date(ts); return String(d.getUTCDate()).padStart(2, '0') + '/' + MESES[d.getUTCMonth()] + '/' + d.getUTCFullYear(); }
  function mesAR(clave) { var p = clave.split('-'); return MES_LARGO[+p[1] - 1] + ' ' + p[0]; }
  function lista(arr, n) { return arr.slice(0, n).join(', ') + (arr.length > n ? ' y ' + (arr.length - n) + ' más' : ''); }

  function revisar(input, hoy) {
    var avisos = [];
    function add(nivel, texto) { avisos.push({ nivel: nivel, texto: texto }); }
    var corte;
    try { corte = parseFecha(input.fechaCorte); }
    catch (e) { add('error', 'Falta la fecha de corte o no es válida.'); return avisos; }

    var cuotas = [], pagos = [], tramos = [];
    (input.cuotas || []).forEach(function (c) {
      try { cuotas.push({ f: parseFecha(c.fecha), m: +c.monto || 0, e: c.etiqueta || c.fecha }); }
      catch (e) { add('error', 'Una cuota tiene una fecha inválida ("' + c.fecha + '").'); }
    });
    (input.pagos || []).forEach(function (p) {
      try { pagos.push({ f: parseFecha(p.fecha), m: +p.monto || 0 }); }
      catch (e) { add('error', 'Un pago tiene una fecha inválida ("' + p.fecha + '").'); }
    });
    (input.tramos || []).forEach(function (t) {
      try { tramos.push({ modo: t.modo || 'serie', serie: t.serie, valor: t.valor, etiqueta: t.etiqueta || '',
                          _desde: parseFecha(t.desde), _hasta: t.hasta ? parseFecha(t.hasta) : null }); }
      catch (e) { add('error', 'Un tramo de tasa tiene una fecha inválida.'); }
    });
    tramos.sort(function (a, b) { return a._desde - b._desde; });

    var neg = cuotas.filter(function (c) { return c.m < 0; }).length + pagos.filter(function (p) { return p.m < 0; }).length;
    if (neg) add('error', neg === 1 ? 'Hay un monto negativo.' : 'Hay ' + neg + ' montos negativos.');

    var postC = cuotas.filter(function (c) { return c.f > corte; });
    if (postC.length) add('aviso', (postC.length === 1 ? 'Una cuota vence' : postC.length + ' cuotas vencen') +
      ' después de la fecha de corte y no se computa' + (postC.length === 1 ? '' : 'n') + ': ' +
      lista(postC.map(function (c) { return fechaAR(c.f); }), 3) + '.');
    var postP = pagos.filter(function (p) { return p.f > corte; });
    if (postP.length) add('aviso', (postP.length === 1 ? 'Un pago es' : postP.length + ' pagos son') +
      ' posterior' + (postP.length === 1 ? '' : 'es') + ' a la fecha de corte y no se computa' + (postP.length === 1 ? '' : 'n') + ': ' +
      lista(postP.map(function (p) { return fechaAR(p.f) + ' (' + formatearMoneda(p.m) + ')'; }), 3) + '.');

    var enRango = cuotas.filter(function (c) { return c.f <= corte; });
    if (!enRango.length) return avisos;
    var inicio = Math.min.apply(null, enRango.map(function (c) { return c.f; }));

    // Superposición de tramos: rige el que empieza primero.
    for (var i = 0; i < tramos.length; i++) for (var j = i + 1; j < tramos.length; j++) {
      var a = tramos[i], b = tramos[j];
      var finA = a._hasta === null ? Infinity : a._hasta, finB = b._hasta === null ? Infinity : b._hasta;
      var desde = Math.max(a._desde, b._desde), hasta = Math.min(finA, finB);
      if (desde <= hasta && hasta >= inicio && desde <= corte)
        add('aviso', 'Dos tramos de tasa se superponen desde el ' + fechaAR(desde) +
          (hasta === Infinity ? '' : ' hasta el ' + fechaAR(hasta)) + ': rige "' + (a.etiqueta || a.serie || 'tramo') + '"' +
          (a._desde < b._desde ? ' (el que empieza primero)' : ' (el primero de la lista)') +
          ' y se ignora "' + (b.etiqueta || b.serie || 'tramo') + '".');
    }
    // Períodos sin tasa entre la primera mora y el corte.
    var cursor = inicio;
    tramos.forEach(function (t) {
      if (t._desde > cursor && cursor <= corte)
        add('error', 'No hay tasa definida del ' + fechaAR(cursor) + ' al ' + fechaAR(Math.min(sumarDias(t._desde, -1), corte)) + '.');
      cursor = Math.max(cursor, t._hasta === null ? Infinity : sumarDias(t._hasta, 1));
    });
    if (cursor <= corte) add('error', 'No hay tasa definida del ' + fechaAR(cursor) + ' al ' + fechaAR(corte) + '.');

    // Series sin datos en el período en que rigen, tasas en 0 y meses provisorios.
    var series = input.series || {};
    tramos.forEach(function (t) {
      var desde = Math.max(t._desde, inicio), hasta = Math.min(t._hasta === null ? corte : t._hasta, corte);
      if (desde > hasta) return;
      if (t.modo !== 'serie') {
        if (!(+t.valor > 0)) add('aviso', 'La tasa convencional "' + (t.etiqueta || 'tramo') + '" está en 0 %: ese tramo no genera intereses.');
        return;
      }
      var s = series[t.serie], nombre = NOMBRE_SERIE[t.serie] || t.serie;
      if (!s) { add('error', 'No está cargada la serie de tasa "' + nombre + '".'); return; }
      var faltan = [], k = ym(desde), kFin = ym(hasta);
      while (k <= kFin) {
        if (s[k] == null) faltan.push(mesAR(k));
        var p = k.split('-'), yy = +p[0], mm = +p[1] + 1; if (mm > 12) { mm = 1; yy++; }
        k = yy + '-' + String(mm).padStart(2, '0');
      }
      var claves = Object.keys(s).sort(), ultimo = claves[claves.length - 1];
      if (faltan.length) add('error', 'La tasa ' + nombre + ' no tiene datos para ' + lista(faltan, 3) +
        ' (hay datos de ' + mesAR(claves[0]) + ' a ' + mesAR(ultimo) + ').');
      else if (ultimo >= ym(desde) && ultimo <= kFin)
        add('info', 'El valor de ' + mesAR(ultimo) + ' de la tasa ' + nombre + ' es el último publicado: es provisorio y puede corregirse.');
    });

    if (input.capitalizacion && input.capitalizacion.activada) (input.capitalizacion.hitos || []).forEach(function (h) {
      var f; try { f = parseFecha(h); } catch (e) { add('error', 'La fecha de capitalización "' + h + '" no es válida.'); return; }
      if (f < inicio || f > corte) add('aviso', 'La capitalización del ' + fechaAR(f) + ' queda fuera del período liquidado y no tiene efecto.');
    });
    if (hoy) { try { if (corte > parseFecha(hoy)) add('aviso', 'La fecha de corte (' + fechaAR(corte) + ') es posterior a hoy.'); } catch (e) {} }
    return avisos;
  }

  function formatearMoneda(n) {
    var neg = n < 0; n = Math.abs(n);
    var s = (Math.round(n * 100) / 100).toFixed(2).split('.');
    s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (neg ? '-' : '') + '$ ' + s[0] + ',' + s[1];
  }

  var api = { liquidar: liquidar, revisar: revisar, generarCuotas: generarCuotas, formatearMoneda: formatearMoneda,
              parseFecha: parseFecha, fechaISO: fechaISO, fechaAR: fechaAR, diasEntre: diasEntre, diasDelMes: diasDelMes, ym: ym };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.LiquidadorEngine = api;

})(typeof window !== 'undefined' ? window : this);
