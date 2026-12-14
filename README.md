# mini-canvas

Editor visual tipo Canva hecho con DOM puro: HTML, CSS y JavaScript sin frameworks ni dependencias.

La idea no es clonar Canva, sino entender **cómo un editor así mueve, redimensiona y apila cientos de elementos sin volverse lento**. Cada técnica se construyó primero de forma ingenua, se midió y luego se optimizó. Las mediciones y decisiones están en [`docs/design.md`](docs/design.md).

## Qué hace

- Lienzo con imágenes, textos y figuras, uno encima de otro.
- Seleccionar (clic, Shift+clic, rectángulo de selección), mover, redimensionar con 8 manijas y rotar.
- Menú de clic derecho: copiar, copiar estilo, pegar, recortar (imágenes), duplicar, eliminar, capas, alinear a la página, bloquear y enlace.
- Contorno al pasar el mouse para ver cuánto ocupa cada elemento.
- Capas: traer al frente, enviar atrás, subir, bajar; panel de capas.
- Texto editable con doble clic; la caja crece con el contenido.
- Barra de propiedades: fuente (16 incluidas), tamaño, color, negrita, cursiva, alineación, relleno, esquinas, opacidad, color de fondo de la página.
- Imágenes: recortar (marco, mover la foto, zoom), voltear horizontal/vertical y redondear esquinas.
- Elementos: 18 figuras, 4 líneas y 32 íconos con buscador; color, borde y grosor.
- Guías magnéticas (snapping) contra bordes y centros.
- Zoom al cursor y desplazamiento.
- Deshacer / rehacer.
- Copiar, cortar, pegar (también imágenes y texto de otras apps) y mover con flechas.
- Plantillas de tamaño al crear: post de Instagram, historia/TikTok, Facebook, miniatura de YouTube, carta o personalizado.
- Autoguardado en el navegador (IndexedDB).
- Exportar a PNG, JPG, PDF (imagen) y PDF para imprimir.

## Cómo correrlo

Requisitos: Node.js 20.11 o superior (usa `import.meta.dirname`) y un navegador Chromium reciente (Chrome o Edge).

```bash
node serve.mjs
```

Abrir <http://127.0.0.1:5173>. No hay `npm install`: el proyecto no tiene dependencias.

El editor arranca con la hoja vacía. Para probar con contenido: **Laboratorio > Cargar ejemplo**.

Hace falta el servidor porque los módulos ES no cargan desde `file://`. `serve.mjs` solo escucha en `127.0.0.1`. El puerto se cambia con la variable `PORT`.

### Tests

```bash
node --test
```

Prueban las funciones puras (geometría, snapping, historial, formato del documento, export, etc.). Se corre sin argumentos de carpeta: Node encuentra solo los `*.test.js`.

Revisar sintaxis de un módulo:

```bash
node --input-type=module --check < src/main.js
```

(`node --check archivo.js` no detecta errores de sintaxis en módulos ES.)

## Estructura

```
index.html        estructura de la app: barra superior, paneles, lienzo, diálogos
styles.css        toda la interfaz
serve.mjs         servidor estático de desarrollo (node:http)
src/
  main.js         arranque: carga el diseño guardado y monta cada módulo
  state.js        el modelo: arreglo de elementos + suscripciones
  render.js       un nodo DOM por elemento
  interactions.js gestos: mover, redimensionar, rotar, rectángulo, flechas
  selection.js    capa de selección: cajas, manijas, marco de grupo, guías, hover
  geometry.js     cálculos puros: rectángulos rotados, resize, zoom
  snapping.js     guías magnéticas (puro)
  viewport.js     zoom y desplazamiento
  history.js      deshacer / rehacer
  text-edit.js    edición de texto con contenteditable
  panels.js       paneles laterales, capas, atajos de teclado
  properties.js   barra de propiedades flotante
  props.js        lógica pura de la barra de propiedades
  doc.js          formato del documento y plantillas (puro)
  storage.js      IndexedDB y autoguardado
  clipboard.js    copiar / cortar / pegar
  export.js       dibuja el diseño en <canvas> para exportar
  paint.js        cálculos puros del export (líneas de texto, recortes)
  pdf.js          generador mínimo de PDF
  fonts.js        catálogo de fuentes y carga antes de medir
  new-design.js   diálogo "Nuevo diseño"
  context-menu.js menú de clic derecho, copiar estilo y enlaces
  shapes.js       catálogo de figuras, líneas e íconos (puro)
  crop.js         modo recorte de imágenes
tests/            pruebas de los módulos puros
assets/           imágenes de muestra y fuentes (woff2 + licencias)
docs/design.md    diseño, niveles, decisiones y mediciones
```

Todo el código usa `// @ts-check` con tipos en JSDoc: el editor (VS Code) marca errores de tipos sin necesidad de TypeScript ni de compilar.

## Cómo funciona

### 1. Un solo modelo, un nodo por elemento

`state.js` guarda un arreglo de elementos:

```js
{ id, type: 'image' | 'text' | 'rect' | 'shape', x, y, w, h, rotation, ...estilo }
```

**El orden del arreglo es el orden de capas**: el último se dibuja encima. Por eso "imagen sobre imagen" o "texto sobre texto" no necesita nada especial.

El fondo no es un elemento: es el color de la página (`page.background`). Un elemento con `locked: true` se puede seleccionar, pero no se mueve, no se redimensiona ni se borra.

`render.js` mantiene un `Map<id, nodo>`. Cuando cambia un elemento, solo se actualiza su nodo; los demás no se tocan. La posición se escribe siempre con:

```js
node.style.transform = `translate(${x}px, ${y}px) rotate(${rotation}deg)`;
```

`transform` no dispara layout: el navegador solo recompone la capa. Es la razón principal de que mover sea barato.

### 2. Dos capas en el DOM

```
.page
  #content   los elementos del diseño
  #overlay   cajas de selección, manijas, guías, contorno de hover
```

La selección no está dentro del elemento: es un nodo aparte encima. Así un elemento rotado o con `overflow` no deforma las manijas, y las manijas mantienen tamaño fijo en pantalla aunque haya zoom (variable CSS `--inv = 1 / escala`).

### 3. Arrastrar sin trabarse

Al mover (`interactions.js`):

1. `pointerdown`: `setPointerCapture`, se guarda el punto inicial.
2. `pointermove`: solo se guarda el delta; un `requestAnimationFrame` escribe el `transform` **una vez por frame**.
3. `pointerup`: recién ahí se actualiza el modelo (un solo paso de historial).

Durante el gesto el modelo no cambia, así que nada más reacciona (paneles, autoguardado, historial). En el menú **Laboratorio** se puede cambiar al modo "Ingenuo" (actualiza el modelo en cada evento) y agregar cientos de elementos para comparar.

Con varios elementos seleccionados que son vecinos en el orden de capas, se meten temporalmente en un `div.group-layer` y se mueve ese único contenedor: un `transform` por frame en vez de cientos. Al soltar vuelven a su lugar.

### 4. Redimensionar y rotar

`geometry.js` convierte el punto del mouse al espacio local del elemento (deshace la rotación), calcula el nuevo tamaño anclando la esquina opuesta y lo vuelve a rotar. Shift mantiene proporción; al rotar, Shift ajusta cada 15°. En textos, redimensionar desde una esquina escala el tamaño de letra.

### 5. Guías magnéticas

Al empezar un arrastre se calculan una vez todas las líneas candidatas (bordes y centros de los otros elementos y de la página) y se ordenan. En cada frame se busca la más cercana con búsqueda binaria, así que el costo por movimiento no crece con la cantidad de elementos. Alt desactiva el imán.

### 6. Zoom y desplazamiento

Toda la página se escala con un único `transform` en `.page`. `viewport.js` convierte coordenadas de pantalla a coordenadas de página. Ctrl+rueda hace zoom hacia el cursor; rueda, espacio+arrastrar o botón central desplazan.

### 7. Historial

`state.js` avisa cada operación (`add`, `remove`, `update`, `order`, y `page` para el color de fondo) a `history.js`, que guarda el valor anterior y el nuevo. Un gesto completo o un pegado se agrupa con `transaction` para deshacerse en un solo paso. Límite: 200 pasos.

### 8. Guardado

`storage.js` usa IndexedDB:

- `docs`: el diseño actual en el formato de `doc.js` (`{ version, page: { w, h, name, background }, elements }`).
- `assets`: las imágenes subidas como `Blob`, referenciadas por id.

El autoguardado espera a que dejes de editar (~600 ms) y también guarda al ocultar la pestaña. Al cargar, las imágenes no usadas se limpian.

### 9. Tamaño del lienzo

Se elige al crear un diseño ("Nuevo diseño") y queda fijo durante la edición, igual que en Canva. El tamaño viaja en el documento y se aplica antes de montar el editor.

### 10. Menú de clic derecho

`context-menu.js` arma el menú desde una lista de acciones y reusa las mismas funciones que los atajos de teclado. "Copiar estilo" guarda el estilo del elemento (`pickStyle` en `props.js`) y lo aplica al siguiente elemento que se haga clic. "Alinear" mueve la caja visible del elemento (contando la rotación) a un borde de la página (`alignDelta` en `geometry.js`).

### 11. Figuras, líneas e íconos

Un elemento `shape` guarda solo la clave del catálogo (`shape: 'heart'`); el trazo SVG sale siempre de `shapes.js`. Así un diseño guardado o pegado no puede inyectar su propio SVG: si la clave no existe, el elemento se descarta al cargar.

El trazo se estira a la caja en números (`scalePath`), no con una transformación, para que el grosor del borde sea igual en ambos ejes y siga el zoom de la página. Pantalla (SVG) y export (canvas) usan el mismo path y la misma regla de pintura (`shapePaint` en `paint.js`).

### 12. Recortar

Una imagen guarda su recorte como `crop = { cx, cy, zoom }`: qué punto de la foto queda en el centro del marco y cuánto zoom tiene sobre "cubrir". Al ser fracciones, el recorte sobrevive a cualquier cambio de tamaño. `placeImage` (`paint.js`) calcula dónde va la foto y la acota para que el marco nunca muestre un borde vacío; pantalla y export usan esos mismos números.

En modo recorte (`crop.js`) arrastrar mueve la foto y las manijas mueven el marco con la foto quieta, también con la imagen rotada o volteada. Como un arrastre normal, mientras dura solo cambia el DOM; al aplicar queda un solo paso de deshacer.

### 13. Exportar

`export.js` vuelve a dibujar el diseño en un `<canvas>` leyendo el DOM: posiciones, estilos e incluso los saltos de línea reales del texto (con `Range.getClientRects`). De ahí salen PNG y JPG. El PDF imagen mete ese JPG en un PDF escrito a mano (`pdf.js`, sin librerías). "PDF para imprimir" usa `window.print()` con una hoja `@page` del tamaño del diseño, así el texto queda seleccionable y los enlaces funcionan: justo antes de imprimir se pone una capa de `<a>` sobre los elementos con enlace (solo `http`/`https`, validado con `safeLink`).

### 14. Fuentes

Las fuentes están dentro del proyecto (`assets/fonts`, Google Fonts con licencia OFL/Apache, solo caracteres latinos). No se pide nada a servidores externos. Antes de medir la altura de un texto se espera a que su fuente cargue (`ensureFont`); si no, se mediría con la fuente de respaldo.

## Atajos

| Acción | Tecla |
|--------|-------|
| Deshacer / rehacer | Ctrl+Z / Ctrl+Y (o Ctrl+Shift+Z) |
| Copiar / cortar / pegar | Ctrl+C / Ctrl+X / Ctrl+V |
| Duplicar | Ctrl+D |
| Borrar | Supr o Retroceso |
| Seleccionar todo | Ctrl+A |
| Subir / bajar capa | Ctrl+] / Ctrl+[ |
| Al frente / al fondo | Ctrl+Shift+] / Ctrl+Shift+[ |
| Mover 1 px / 10 px | Flechas / Shift+flechas |
| Negrita / cursiva | Ctrl+B / Ctrl+I |
| Copiar estilo | Ctrl+Alt+C (luego clic en otro elemento; Esc cancela) |
| Enlace | Ctrl+K |
| Recortar imagen | Doble clic en la imagen (Enter aplica, Esc cancela) |
| Menú contextual | Clic derecho |
| Zoom | Ctrl+rueda, Ctrl+= / Ctrl+- |
| Ajustar a la pantalla | Ctrl+0 |
| Desplazar | Rueda, espacio+arrastrar |
| Quitar selección | Esc |

## Limitaciones conocidas

- Una página por diseño y un diseño guardado a la vez.
- Sin agrupar permanente ni filtros.
- Los enlaces solo funcionan en "PDF para imprimir".
- Las cursivas de las fuentes incluidas las sintetiza el navegador.
- Probado en Chrome/Edge. Otros navegadores no se han probado.

## Licencias de terceros

Las fuentes de `assets/fonts` tienen sus propias licencias (SIL Open Font License; Permanent Marker con Apache 2.0). Los textos están en `assets/fonts/licenses`.
