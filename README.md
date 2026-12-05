# Herramientas de cálculo — Neuquén

Herramienta libre y de código abierto para operadores jurídicos de Neuquén
(**versión 2.0**), con dos módulos: **(1) calculador de intereses** (alimentos, civil / daños
y accidentes de trabajo — LRT) y **(2) cálculo de indemnización** (rentas futuras:
Vuotto, Méndez y Acciarri; y prestaciones de la Ley de Riesgos del Trabajo).
Un aporte a la matrícula.

**Autor:** Otto Closs — Defensor Público Civil de Neuquén · Licencia MIT.

> ⚠️ **Herramienta auxiliar.** El resultado es orientativo; cada profesional debe
> verificar la planilla que presenta y es responsable de ella. No constituye
> asesoramiento ni liquidación oficial.

---

## Cómo usarla

En línea: https://drclossotto-sudo.github.io/herramientas-calculo-neuquen/

Sin conexión: guardá **`dist/index.html`** y **`dist/intereses.html`** en la misma
carpeta y abrí `index.html` (doble clic). Son archivos autocontenidos: funcionan
**offline**, sin instalar nada, y los datos del expediente **nunca salen de tu
navegador**.

## Calculador de intereses

Página `intereses.html`. Pasos guiados y resultado en vivo:

- **Tres materias:** *Alimentos* (una fila por mes con la cuota, lo pagado y la
  fecha de pago, y el estado de cada mes; mora desde el día siguiente al de pago,
  el 11 por defecto; aguinaldo y otros conceptos con su propia fecha de mora;
  adicional del art. 552 opcional), *Civil / Daños* (capital o rubros desde su
  fecha de mora) y *Accidentes de trabajo — LRT* (intereses sobre la prestación desde la PMI; el
  monto de la prestación se calcula en el módulo de indemnización).
- Método **calibrado al centavo** contra el calculador oficial del Poder Judicial
  de Neuquén (`cintereses.agjusneuquen.gob.ar`). Ver `referencias/calibracion.md`.
- Tasas mensuales del **BPN** y del **Banco Nación** (Gabinete Técnico Contable).
  Criterio **"Casas"** (Ac. 15/2025 TSJ) para alimentos y civil, y **"Trotelli"**
  (Ac. Plenario 1/2025 TSJ) para LRT; tramos editables y tasa pactada.
- **Imputación de los pagos:** por defecto, cada pago cancela su propio mes
  (art. 900 CCyC); como alternativa, primero intereses y después capital
  (arts. 902-903 CCyC, el criterio de la versión 1). Los pagos sin mes asignado
  van siempre primero a intereses.
- **Capitalización** opcional (art. 770) y **adicional judicial** opcional
  (art. 552 in fine).
- Planilla **por cuota**, **por mes** y **detalle del cálculo**, y comparación de
  criterios de tasa y de imputación. **Impresión/PDF** (sólo la planilla),
  **Excel** (CSV) y texto para el escrito.
- Carga rápida: generar un período, **pegar desde Excel**, guardar y abrir la
  liquidación en un archivo; autoguardado en el navegador.
- Enlaces directos a una materia: `intereses.html#alimentos`, `#civil`, `#lrt`.

### Qué cambió respecto de la versión 1

- Nuevo diseño: carga mes por mes, estado de cada cuota, resultado en vivo y
  revisión de la carga.
- La imputación por defecto pasó a ser "cada pago a su mes" (art. 900 CCyC). Con
  pagos cargados, el total puede diferir del de la versión 1, cuyo criterio
  (primero intereses, después capital) sigue disponible.
- No cambiaron el método de cálculo, las tasas ni los criterios "Casas" y "Trotelli".

## Cálculo de indemnización

En la página de inicio (`index.html#indemnizacion`; `#indemnizacion-lrt` abre directamente
el régimen LRT):

- Civil por **incapacidad** o **fallecimiento** (art. 1746 CCyC): **Vuotto**
  (i 6 %, n = 65 − edad), **Méndez** (i 4 %, n = 75 − edad, × 60/edad) y
  **Acciarri** (renta constante o variable/probable), con comparativa y tabla de
  agotamiento del capital.
- **LRT:** prestación del art. 14.2.a (incapacidad) y del art. 18 → 15.2
  (fallecimiento), con ingreso base actualizado por **RIPTE** hasta la PMI (art. 12.1;
  criterio **"Méndez"**, Ac. Pleno 14/24 TSJ).
- Motor validado contra la calculadora de García Alonso (Vuotto/Méndez coinciden
  al centavo). Ver `src/indemnizacion.js` y sus tests.

## Actualizar las tasas

Ver `MANTENIMIENTO.md`. En resumen:
1. Actualizá `data/tasas.json` (misma estructura).
2. Corré `node build.js` para regenerar `data/tasas.js` y las páginas de `dist/`.

## Estructura

```
index.html            Inicio + cálculo de indemnización (desarrollo; carga src/ y data/)
intereses.html        Calculador de intereses, versión 2.0 (desarrollo)
dist/                 Las mismas dos páginas, autocontenidas (para usar sin conexión)
src/engine.js         Motor de intereses (puro, testeable)
src/indemnizacion.js  Motor de indemnización
data/tasas.json       Tasas mensuales y RIPTE (fuente de verdad)
data/tasas.js         Igual, envuelto para el navegador (lo genera build.js)
tests/                Pruebas de los motores (incl. casos oficiales) y de las dos páginas
referencias/          Jurisprudencia y calibración del método
fonts/                Tipografías Fraunces y Figtree (licencia SIL OFL 1.1); build.js las embebe en dist/
build.js              Genera dist/ y data/tasas.js
```

## Desarrollo

```bash
npm install        # jsdom, solo para las pruebas de las páginas
npm test           # genera dist/ y corre motores + páginas
npm run build      # regenera dist/ y data/tasas.js
```
