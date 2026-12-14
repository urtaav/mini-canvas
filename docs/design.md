# mini-canvas — diseño

## Objetivo
Editor visual tipo Canva para entender cómo mueve, redimensiona y apila elementos sin volverse lento. Cada técnica se construye ingenua y luego optimizada, midiendo en DevTools.

## Metas
- Página 1080×1080 con imágenes, textos y figuras.
- Selección (Shift = multi), arrastre, resize 8 manijas, rotación.
- Capas: frente/atrás, imagen/texto encima de otro.
- Texto editable con doble clic.
- Snapping con guías.
- Zoom y pan.
- Undo/redo, borrar, duplicar.
- Estrés con 500+ elementos.

## Fuera de alcance
Varias páginas, cambiar el tamaño a mitad de edición, colaboración, backend, agrupar permanente, recortar, filtros.

## Anti-metas
- Arrastre trabado.
- Código que esconde el mecanismo.

## Restricciones
- Sin npm (bloqueado por NVM en este equipo) → sin dependencias.
- JS ES modules + `// @ts-check` + JSDoc.
- `node serve.mjs` para servir (módulos ES no cargan con file://).
- Tests de funciones puras con `node --test`.

## Enfoques considerados
- **A. DOM puro (elegido):** mismo modelo que Canva, cada mecanismo visible.
- **B. Konva / C. Fabric:** dibujan en `<canvas>`, esconden lo que queremos aprender, requieren CDN. Konva quizá al final como comparación.

## Arquitectura
- **Datos:** `El[]` en `state.js`; orden del arreglo = z-order.
- **Render:** un nodo DOM por elemento (`Map id→node`), posición solo con `transform`. Un cambio actualiza un solo nodo.
- **Capas DOM:** `content` (elementos) y `overlay` (selección, guías).
- **Arrastre optimizado:** pointer capture, 1 rAF por frame, solo transform, commit al soltar.
- **Historial:** comandos con inverso.

## Niveles
| # | Nivel | Estado |
|---|-------|--------|
| 0 | Base (servidor, HTML, estilos) | hecho |
| 1 | Datos → DOM | hecho |
| 2 | Arrastre ingenuo vs optimizado + medición | hecho |
| 3 | Selección, resize, rotate | hecho |
| 4 | Capas y agregar elementos | hecho |
| 5 | Edición de texto | hecho |
| 6 | Snapping | hecho |
| 7 | Zoom/pan | hecho |
| 8 | Undo/redo | hecho |
| 9 | Estrés 500+ | hecho |
| 10 | Panel de propiedades (color, fuente, tamaño, negrita, alineación, opacidad) + interfaz renovada | hecho |
| 11 | Selección con rectángulo + marco y resize de grupo + grupo como una capa | hecho |
| 12 | Guardar el diseño (IndexedDB, autoguardado) | hecho |
| 13 | Exportar: PNG/JPG, PDF imagen y PDF para imprimir | hecho |
| 14 | Copiar/cortar/pegar + mover con flechas | hecho |
| 15 | Pulido: manijas en elementos chicos, color mezclado, flechas con capa única, soltar 2000 más rápido | hecho |
| 16 | Contorno al pasar el mouse, hoja blanca, plantillas de tamaño (Nuevo diseño), 16 fuentes propias | hecho |
| 17 | Lienzo limpio, color de fondo, menú de clic derecho, bloquear, copiar estilo, alinear, enlace, voltear y esquinas en imágenes | hecho |
| 18 | Figuras y elementos: 18 figuras, 4 líneas, 32 íconos, buscador, borde y grosor | hecho |
| 19 | Recortar imagen: marco, mover la foto, zoom, rotada y volteada | hecho |

## Checklist por nivel
**1. Datos → DOM**
- [ ] `node serve.mjs` y abrir http://127.0.0.1:5173
- [ ] Se ven 5 elementos superpuestos (fondo, 2 imágenes rotadas, 2 textos)
- [ ] "Mover un elemento al azar" mueve uno y el contador sube de 1 en 1
- [ ] DevTools → Elements: al pulsar el botón solo parpadea el `style` de un nodo

**2. Arrastre**
- [ ] Arrastrar imagen/texto en modo Optimizado: fluido, el fondo no se mueve
- [ ] Cambiar a Ingenuo y arrastrar: funciona igual, pero el contador de escrituras crece por N elementos
- [ ] "+200 elementos" y repetir ambos modos; en DevTools → Performance (CPU 4x slowdown) comparar Layout/Recalculate Style por frame

**3. Selección, resize, rotate**
- [ ] `node --test` → 11 tests de geometry en verde
- [ ] Clic en elemento: caja morada + manijas; clic en fondo o Esc: se quita
- [ ] Esquina de imagen: mantiene proporción. Lado de imagen: estira (recorta por object-fit)
- [ ] Rect: esquina libre, con Shift mantiene proporción
- [ ] Texto: esquinas escalan la fuente; lados cambian el ancho; sin manijas arriba/abajo
- [ ] Rotar con el botón de abajo; Shift = pasos de 15°; no salta al agarrar
- [ ] Redimensionar un elemento rotado: la esquina/lado opuesto no se mueve
- [ ] Shift+clic: multiselección sin manijas; arrastrar mueve el grupo

Decisiones del nivel 3:
- Resize/rotate siempre usan el camino optimizado (el modo ingenuo solo aplica a mover).
- Rotación por delta desde el agarre, no por ángulo absoluto: el handle puede estar en cualquier lado sin saltos.
- Manijas dentro de la página escalada; `--inv = 1/scale` mantiene su tamaño en pantalla.
- Multiselección sin caja de grupo ni resize en grupo (fuera de alcance por ahora).

**4. Capas y agregar**
- [ ] Texto: título/subtítulo/párrafo aparecen centrados y seleccionados
- [ ] Imágenes: subir desde el equipo (no sale del navegador) y muestras; caben en 600px
- [ ] Formas: cuadrado, redondeado, círculo, con el color elegido
- [ ] Capas: lista arriba = encima; clic selecciona (Shift suma); el fondo no se selecciona
- [ ] Al frente / Subir / Bajar / Al fondo (botones y Ctrl+] Ctrl+[ con/sin Shift); nada baja del fondo
- [ ] Duplicar (Ctrl+D), Borrar (Supr/Retroceso), Ctrl+A, Esc
- [ ] "Laboratorio" conserva modo ingenuo/optimizado, +200 y métricas

Decisiones del nivel 4:
- `state.emit(id, kind)` con `add/update/remove/order`: el render mueve un solo nodo con `insertBefore` al reordenar; la lista de capas solo se reconstruye en cambios estructurales, no al mover.
- Imagen: `img.decode()` antes de insertar, para que aparezca ya pintada.
- Las URLs `blob:` de imágenes subidas no se liberan (las necesitará undo en nivel 8).
- Se quitó el botón "Mover uno al azar" del nivel 1 (era solo demostración).

**5. Texto**
- [ ] Doble clic en un texto: se selecciona todo y se puede escribir; manijas ocultas
- [ ] Enter = salto de línea; la caja crece hacia abajo mientras escribes
- [ ] Esc o clic fuera: termina y guarda; Supr dentro del texto no borra el elemento
- [ ] Borrar todo el texto y salir: el elemento desaparece
- [ ] Angostar con manija lateral: el texto se reacomoda y la caja sigue la altura real
- [ ] Texto rotado: al crecer, su borde superior no se mueve

Decisiones del nivel 5:
- `contenteditable="plaintext-only"` solo en el nodo que se edita (pegar llega sin formato).
- Igual que el arrastre: al escribir solo cambia el DOM; el estado se guarda al terminar.
- Altura de texto = `height: auto`; `state.h` se sincroniza midiendo (`offsetHeight`) solo en momentos puntuales: al agregar, por tecla, por frame de resize y al terminar.
- `setHeightKeepTop` (geometry.js) mantiene el borde superior fijo aunque esté rotado.
- `preventDefault` en pointerdown impide que el navegador quite el foco; la edición se cierra con un listener propio.
- Pendiente menor: en textos muy bajos las manijas laterales se enciman con las de esquina (Canva las oculta).

**6. Snapping**
- [ ] Arrastrar cerca del centro/bordes de la página: aparece guía rosa y se imanta
- [ ] Arrastrar cerca de bordes/centros de otro elemento: se alinea con él
- [ ] Mantener Alt: se mueve libre, sin guías
- [ ] Al soltar desaparecen las guías
- [ ] Funciona igual en modo ingenuo y optimizado, y con varios seleccionados (se alinea la caja del grupo)

Decisiones del nivel 6:
- Líneas candidatas (bordes + centros de otros y de la página) se calculan UNA vez al empezar el arrastre y se ordenan; cada evento hace búsqueda binaria (6 búsquedas O(log n)).
- Elementos rotados se alinean por su caja envolvente (AABB), como Canva.
- Umbral = 6 px de pantalla (÷ escala), se siente igual con cualquier zoom.
- Guías = nodos reutilizados del overlay (no se crean/destruyen por frame).
- Fuera de alcance: snapping al redimensionar, guías de espaciado igual entre elementos.

**7. Zoom / pan**
- [ ] Ctrl+rueda (o pellizco en touchpad): zoom hacia el cursor; el punto bajo el mouse no se mueve
- [ ] Rueda: desplazar; Shift+rueda: horizontal
- [ ] Espacio+arrastrar o botón central: desplazar sin mover elementos
- [ ] Botones − / + / Ajustar y Ctrl+ / Ctrl− / Ctrl+0 (no hacen zoom a toda la interfaz del navegador)
- [ ] Con zoom, arrastrar/redimensionar/rotar siguen al mouse exacto; manijas mismo tamaño en pantalla
- [ ] Al cambiar tamaño de ventana: re-ajusta solo si no hiciste zoom manual

Decisiones del nivel 7:
- Zoom y pan = UN `transform: translate() scale()` en `.page`; los elementos no se tocan.
- Varios eventos de rueda por frame -> una escritura por frame (rAF).
- Posición del área de trabajo en caché (ResizeObserver): la rueda no lee layout.
- `will-change: transform` en la página solo mientras dura el zoom continuo (rápido pero algo borroso); a los 150 ms se quita y el navegador repinta nítido.
- Pan con espacio en fase de captura, para que los elementos no empiecen a moverse.
- Zoom entre 10% y 500%.

**8. Deshacer / rehacer**
- [ ] Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z y botones ↶ ↷ (deshabilitados si no hay nada)
- [ ] Mover, redimensionar, rotar, agregar, borrar, reordenar, duplicar, editar texto: todo se deshace
- [ ] Un arrastre entero = un paso (también en modo ingenuo)
- [ ] Borrar 5 elementos = un paso; vuelven en el mismo orden de capas
- [ ] "+200 elementos" = un paso
- [ ] Hacer algo nuevo tras deshacer borra el "rehacer"

Decisiones del nivel 8:
- `state.js` avisa cada cambio a un "grabador" (`setRecorder`) con lo necesario para revertirlo: `add/remove` guardan copia e índice, `update` guarda solo los campos cambiados (antes/después), `order` guarda índice origen/destino.
- `history.js` agrupa con `transaction()` (o `begin()/end()` para gestos); updates seguidos del mismo elemento se fusionan.
- Mientras se deshace/rehace no se graba (bandera `replaying`).
- La selección no forma parte del historial (Canva tampoco la deshace).
- Límite de 200 pasos.
- Dentro de un texto en edición, Ctrl+Z es el del navegador (deshace letras).

**9. Estrés**
- [ ] Laboratorio → Cantidad 500/2000 → "Agregar elementos": muestra ms de JS y hasta pintar
- [ ] Arrastrar uno, zoom, Ctrl+A y arrastrar todo con 2000 (DevTools → Performance, CPU 4x)
- [ ] Deshacer quita todos los agregados en un paso

**10. Propiedades + interfaz**
- [ ] Sin selección la barra flotante no aparece
- [ ] Texto: fuente, tamaño (− / + / escribir), color, negrita (Ctrl+B), cursiva (Ctrl+I), alineación, opacidad
- [ ] Figura: relleno, esquinas (0–50% = círculo), opacidad
- [ ] Selección mixta (texto + imagen): solo opacidad y acciones; valores distintos se ven vacíos
- [ ] Arrastrar un slider o color = un paso de deshacer
- [ ] Al cambiar fuente/tamaño la caja del texto sigue la altura real
- [ ] La barra no tapa la página al ajustar (Ctrl+0)

Decisiones del nivel 10:
- Controles continuos (color, relleno, esquinas, opacidad): `begin()` en el primer `input`, `end()` en `change`/blur. Un arrastre de slider = un paso.
- Valores mezclados con `commonValue` (props.js, función pura con tests): devuelve null y el control se muestra vacío.
- Sync de la barra coalescido por frame: seleccionar 2000 no recalcula 2000 veces.
- Solo fuentes del sistema (sin descargas).
- `fitPage` reserva 52 px arriba para la barra flotante.
- Interfaz: barra superior grafito, rail de íconos SVG en sprite inline, área de trabajo con grilla de puntos, acento violeta #6b4eff.

**11. Selección de grupo**
- [ ] Arrastrar desde el fondo o el área gris: rectángulo violeta; se selecciona lo que toca
- [ ] Clic en el fondo sin arrastrar: limpia la selección
- [ ] Shift + rectángulo: suma a lo ya seleccionado
- [ ] Con 2+ seleccionados: contorno fino por elemento + marco de grupo con 4 esquinas
- [ ] Esquina del marco: escala todo proporcional desde la esquina opuesta (fuente y esquinas redondeadas también)
- [ ] Mover / escalar grupo = un paso de deshacer
- [ ] Ctrl+A con 2000 y arrastrar: el orden de capas no cambia al soltar

Decisiones del nivel 11:
- Rectángulo: cajas (AABB) calculadas una vez al empezar; por frame solo compara números y toca la selección si la lista cambió.
- Se selecciona lo que el rectángulo toca (no solo lo que queda dentro).
- Grupo como UNA capa: al empezar, los nodos seleccionados se meten en un `div.group-layer` temporal; cada frame escribe un solo `transform` (translate al mover, scale al escalar). Al soltar vuelven a `#content` en su lugar.
- Solo si los seleccionados son vecinos en el orden de capas; si hay un no seleccionado en medio, envolverlos lo cambiaría de capa durante el arrastre, así que se usa el camino por elemento.
- Escala de grupo: el puntero se proyecta sobre la diagonal (`groupScale`), cada elemento escala su centro respecto al ancla (`scaleAbout`); la rotación se conserva.
- Mientras se mueve el grupo, las cajas por elemento usan `display:none` (no `visibility`) y el marco solo cambia su `transform`: con `visibility` las 2000 cajas seguían pagando layout.
- Fuera de alcance: rotar el grupo, manijas laterales del grupo, agrupar de forma permanente.

**12. Guardar**
- [ ] Mover algo: arriba dice "Guardando…" y al momento "Guardado"
- [ ] Recargar: el diseño queda igual (posiciones, textos, fuentes, capas)
- [ ] Subir una foto, duplicarla, recargar: siguen ahí las dos
- [ ] Recargar no deja nada para deshacer
- [ ] Laboratorio → "Empezar de cero": pide confirmación y vuelve al diseño de muestra

Decisiones del nivel 12:
- IndexedDB (no localStorage): sin límite práctico de tamaño y guarda Blobs tal cual. localStorage (~5 MB, base64 +33%) se llena con 1-2 fotos.
- Dos almacenes: `docs` (el diseño, clave `current`) y `assets` (cada imagen subida como su Blob original, clave = UUID).
- Formato (`doc.js`, puro y con tests): `{ version, page: {w,h}, elements }`. Las imágenes subidas guardan `asset` y no su URL `blob:` (muere al recargar). Es el mismo formato que leerán los exportadores.
- Autoguardado 600 ms después del último cambio, y de inmediato al ocultar la pestaña. Un arrastre solo guarda al soltar; 2000 cambios juntos = una escritura.
- Blobs huérfanos se borran solo al cargar: durante la sesión, deshacer puede devolver una imagen borrada.
- Al cargar, `restore` sube el contador de ids para que los nuevos no choquen con los cargados.
- Si un Blob falta, se omite ese elemento con aviso en consola, en vez de mostrar una imagen rota.
- Fuera de alcance: varios diseños, nombre editable, sincronizar entre pestañas.

**13. Exportar**
- [ ] Descargar → PNG (1× o 2×), JPG, PDF: baja `diseno.png/jpg/pdf`
- [ ] El archivo se ve igual que el editor: cortes de línea, cursiva centrada, rotación, transparencia, esquinas
- [ ] Descargar → PDF para imprimir → "Guardar como PDF": una página 1080×1080, sin la interfaz, texto seleccionable

Decisiones del nivel 13:
- PNG/JPG: renderizador propio en `<canvas>` (`export.js`) que lee los nodos DOM vivos: imágenes ya decodificadas y texto medido tal como se ve.
- Cortes de línea copiados del DOM, no recalculados: una copia invisible sin rotar del texto + `Range.getClientRects` por carácter; cuando la altura salta, empezó otra línea (`splitLines`). Recalcular con `measureText` puede cortar distinto en casos límite.
- Línea base igual que CSS: el sobrante de `line-height` se reparte arriba/abajo de la caja de la fuente (`baselineY`).
- `object-fit: cover` = imagen completa escalada + `clip`, NO `drawImage` con rectángulo de origen: Chrome lo interpreta mal con SVG (medido: 14% de píxeles distintos → 0.97%).
- PDF imagen: `pdf.js` escribe un PDF 1.4 mínimo (5 objetos) con el JPEG a 2× tal cual (`/DCTDecode`, sin recodificar). 1 px = 0.75 pt → página 810×810 pt.
- PDF para imprimir: hoja `@media print` que deja solo la página a 1:1 (`@page 1080px`) + `window.print()`.
- Fuera de alcance: transparencia en PNG (la página es blanca), PDF de varias páginas, elegir calidad JPG, fuentes incrustadas propias.

**14. Copiar / pegar / flechas**
- [ ] Ctrl+C y Ctrl+V: la copia aparece 20 px abajo-derecha, seleccionada; cada Ctrl+V más se escalona otros 20
- [ ] Ctrl+X y Ctrl+V: lo cortado vuelve a su mismo lugar
- [ ] Copiar varios: se pegan juntos y en el mismo orden de capas
- [ ] Copiar en una pestaña y pegar en otra (mismo navegador)
- [ ] Pegar una captura de pantalla (Win+Shift+S) o texto copiado de otra app: entra como imagen o texto
- [ ] Flechas: 1 px; con Shift: 10 px. Mantener presionada = un solo Ctrl+Z
- [ ] Editando un texto, flechas y Ctrl+C/V funcionan dentro del texto, no sobre la caja

Decisiones del nivel 14:
- Eventos nativos `copy/cut/paste` (no keydown + API asíncrona): no piden permiso al usuario, funcionan entre pestañas y reciben archivos de otras apps.
- Al portapapeles van dos formatos: `application/x-mini-canvas` (el mismo `Doc` de guardar) y `text/plain` con los textos, para pegar en un chat o documento.
- Si el navegador pierde el formato propio, se usa la última copia en memoria, pero solo si el texto del portapapeles sigue siendo el nuestro y no viene una imagen.
- Imágenes subidas viajan como `asset`: al pegar se reusa la URL de un elemento vivo o se lee el Blob de IndexedDB (sirve aunque el original ya se haya borrado).
- Flechas: deltas sumados y escritos una vez por frame (la repetición de tecla da ~30 eventos/s); `begin()` al primer keydown y `end()` al soltar la tecla. Cualquier otra tecla cierra el paso antes.
- Fuera de alcance: pegar en la posición del cursor, "pegar estilo", copiar entre navegadores distintos con el formato propio.

**15. Pulido**
- [ ] Elemento chico en pantalla (lado < 36 px): sin manijas laterales; al hacer zoom vuelven
- [ ] Dos textos de distinto color seleccionados: la muestra de color es una rueda, no un negro falso
- [ ] Mantener una flecha con varios seleccionados vecinos: se mueven como una capa; al soltar, un paso de deshacer
- [ ] Soltar un arrastre de 2000 se siente más corto

Decisiones del nivel 15:
- `PAGE_SIZE` vive en `doc.js` (es parte del formato del diseño); antes estaba repetido en 3 archivos.
- Manijas laterales según tamaño EN PANTALLA (`sideHandles`, umbral 36 px = pastilla 22 + esquina 13). CSS no puede: las container queries no aceptan `var(--inv)`. viewport.js avisa la escala a selection.js en cada frame de zoom.
- Flechas movidas a interactions.js con la misma estrategia que el arrastre: mientras se mantiene, solo DOM (capa única si son vecinos); al soltar, una `transaction`.
- Soltar 2000 (perfil con CDP Profiler): `getSelected().includes` por cada update (62 ms) → `isSelected` O(1); autoguardado reiniciaba un timer por update (21 ms) → un solo timer que se re-arma con la hora del último cambio; `fitHandles` en cajas sin manijas (7 ms) → salida temprana. JS al soltar: 435 → 266 ms (CPU 4x). Lo que queda son escrituras necesarias (`applyEl`, `positionBox`).

**16. Como Canva: contorno, tamaños, fuentes**
- [ ] Pasar el mouse sobre un elemento: contorno morado del tamaño real (rotado incluido); no sale sobre el fondo bloqueado ni sobre lo ya seleccionado
- [ ] Muestra nueva con hoja blanca
- [ ] "Nuevo diseño": 6 plantillas (Instagram cuadrado/vertical, Historia/TikTok, Facebook, miniatura YouTube, carta) y tamaño personalizado 100–5000 px
- [ ] El tamaño elegido queda fijo, se guarda con el diseño y se ve en la barra superior
- [ ] Menú de fuentes por grupos, cada opción con su letra; título en Bebas/Pacifico se exporta igual

Decisiones del nivel 16:
- Tamaño solo al crear (como Canva gratis): `page` viaja en el `Doc` y `setPage` se llama antes de montar todo; crear guarda un doc nuevo y recarga. Evita reescalar elementos a mitad de edición.
- Contorno de hover = un nodo más en el overlay (como la caja de selección); se oculta al arrastrar, editar o con botón presionado.
- Fuentes Google (OFL/Apache) en `assets/fonts`, subconjunto latino, woff2, 547 KB en total, licencias en `assets/fonts/licenses`. Sin CDN: funciona sin internet y no manda datos a terceros.
- `ensureFont` espera la fuente antes de medir el alto del texto; si no, el auto-alto se calcula con la fuente de respaldo.
- Fuera de alcance: cambiar tamaño durante la edición, cursivas reales de las fuentes web (se sintetizan), contorno de hover desde el panel de capas.

**17. Menú de clic derecho e imagen**
- [ ] Al abrir por primera vez o crear un diseño: hoja limpia (la muestra está en Laboratorio > Cargar ejemplo)
- [ ] Clic en la hoja vacía: "Color de fondo" en la barra; el selector es un solo paso de deshacer
- [ ] Clic derecho en un elemento: Copiar, Copiar estilo, Pegar, Duplicar, Eliminar, Capa ▸, Alinear a la página ▸, Bloquear, Enlace
- [ ] Clic derecho en la hoja vacía: Pegar, Color de fondo, Seleccionar todo, Mostrar capas
- [ ] El menú no se sale de la pantalla; flechas, Enter y Esc funcionan
- [ ] Bloquear: se selecciona, muestra candado, no se mueve ni se borra; la copia pegada sale desbloqueada
- [ ] Copiar estilo (Ctrl+Alt+C): el siguiente clic pinta el estilo; Esc cancela; un Ctrl+Z lo quita
- [ ] Imagen: voltear horizontal/vertical y esquinas redondeadas, iguales en el export
- [ ] Enlace (Ctrl+K): solo http/https; funciona como link en el PDF para imprimir

Decisiones del nivel 17:
- El fondo dejó de ser un rect bloqueado: ahora es `page.background`, como en Canva. Así `locked` puede significar "no mover" y el orden de capas ya no tiene piso. Los diseños viejos se migran al cargar (`liftBackground` en doc.js).
- El color de fondo entra al historial como op `page`; varias del selector de color en una transacción se juntan en una.
- Imagen = `div > img`: volteo con `scale` en el img (las manijas y los gestos no se enteran), esquinas con `overflow: hidden` en el div. Es la misma estructura que necesita recortar (nivel 19).
- Menú en su propio módulo (`context-menu.js`), construido desde una lista. Escucha teclas en fase de captura mientras está abierto, para que Esc no limpie también la selección.
- Copiar estilo guarda el redondeo como fracción del lado corto (`pickStyle`/`styleFor`), así se ve igual en otro tamaño.
- Pegar desde el menú usa `navigator.clipboard.read()` (puede pedir permiso); si no hay permiso, pega la última copia propia.
- Enlace: `safeLink` acepta solo http/https y se vuelve a validar al imprimir: un diseño pegado podría traer `javascript:`. Los links se crean como capa de `<a>` solo durante la impresión (`beforeprint`).
- Fuera de alcance: Comentar (sin colaboración no aporta), pegar en la posición del cursor, distribuir espacio entre elementos, indicador visual de enlace (solo tooltip).

**18. Figuras y elementos**
- [ ] Panel "Elementos": Figuras, Líneas e Íconos con vista previa en el color elegido
- [ ] Buscador sin acentos ni mayúsculas ("corazon", "FLECHA"); aviso si no hay resultados
- [ ] Figura rellena: color + borde (color y grosor); línea o ícono: color + grosor
- [ ] Redimensionar: la figura se estira, el grosor del trazo no cambia; escalar en grupo sí lo escala
- [ ] Con zoom el trazo escala con la página (no queda fijo en pantalla)
- [ ] Copiar estilo, copiar/pegar, capas y guardado funcionan con figuras
- [ ] Export igual a la pantalla

Decisiones del nivel 18:
- Nuevo tipo `shape` que guarda solo la clave del catálogo (`shape: 'heart'`); el trazo vive en `shapes.js`. Un diseño guardado o pegado no puede meter su propio SVG: claves desconocidas se descartan al cargar (`Object.hasOwn`, así `constructor` tampoco pasa).
- Trazos en píxeles de página: `scalePath` estira los números del path a la caja (H/V un eje, radios de arco por eje). Se probó `vector-effect: non-scaling-stroke` y se descartó: ignora también el zoom de la página, así que en pantalla no coincidía con el export.
- `shapePaint` (paint.js) decide relleno/trazo/punteado para el SVG y para el canvas: una sola regla, dos dibujos.
- Líneas e íconos usan `fill` como su color (un solo selector de color para todo); las figuras rellenas suman `stroke` + `strokeWidth` como borde.
- La barra elige controles por etiquetas (`solid-shape`, `line-shape`), no solo por tipo.
- Polígonos y estrellas se generan (`polygonPath`, `starPath`) y se ajustan a la caja completa, como en Canva.
- Arreglo de paso: escalar un grupo ahora también escala las esquinas de las imágenes.
- Fuera de alcance: líneas con extremos arrastrables (las puntas de flecha se deforman si la caja cambia mucho de proporción), editar nodos del trazo, íconos rellenos.

**19. Recortar imagen**
- [ ] Doble clic en una imagen, botón "Recortar" o clic derecho > Recortar: entra al modo recorte; la foto completa se ve atenuada detrás del marco
- [ ] Arrastrar dentro del marco mueve la foto; el zoom (100–500%) la agranda
- [ ] Manijas: mueven el marco, la foto queda quieta; el marco no sale de la foto
- [ ] Funciona igual con la imagen rotada y volteada
- [ ] Listo / Enter / clic afuera aplican (un paso de deshacer); Esc cancela; Supr y flechas no hacen nada mientras se recorta
- [ ] Redimensionar normal por un lado recorta en vez de estirar
- [ ] Bloqueada: no se puede recortar
- [ ] Export igual a la pantalla; el recorte se guarda

Decisiones del nivel 19:
- `crop = { cx, cy, zoom }`: punto de la foto que queda en el centro del marco (fracción) y zoom sobre "cover". Se guarda en fracciones, no en píxeles, para que sobreviva a cualquier resize. `placeImage` lo acota: el marco nunca muestra un borde vacío.
- La foto nunca se estira: sin `crop` se ve como `object-fit: cover` (igual que antes); con `crop` el img lleva tamaño y posición absolutos, los mismos números que usa el export.
- Modo recorte en su propio módulo (`crop.js`). Igual que un arrastre: durante el gesto solo se toca el DOM (borrador); al aplicar, un solo `update` con x, y, w, h y crop.
- Manijas en recorte: `resizeEl` de siempre, luego el marco nuevo se pasa a coordenadas locales de la caja vieja (des-rotando alrededor del centro), `cropForFrame` lo acota a la foto y se vuelve a rotar a la página. Volteo: lo que se ve está espejado, así que `cx`/`cy` y el arrastre se espejan.
- Teclas en fase de captura mientras se recorta (como el menú): Supr, flechas y Ctrl+Z no tocan nada a medias. Si otro cambio llega al elemento (deshacer desde el botón, capas), el recorte se cancela.
- Fuera de alcance: recortar con proporción fija, rotar la foto dentro del marco, recortar varias imágenes a la vez, recortar figuras.

## Mediciones
Nivel 2 — arrastre automatizado de 60 movimientos (Edge headless, sin throttling):

| Escenario | Eventos | Escrituras al DOM | ms por evento |
|-----------|---------|-------------------|---------------|
| 5 elementos, optimizado | 60 | 60 | 0.04 |
| 5 elementos, ingenuo | 60 | 300 | 0.60 |
| 205 elementos, ingenuo | 60 | 12 300 | 2.54 |
| 205 elementos, optimizado | 60 | 60 | 0.03 |

Nivel 6 — costo del snapping (Node, 10 000 llamadas):

| Elementos | Líneas X | Preparar (1 vez por arrastre) | snapBox por evento |
|-----------|----------|-------------------------------|--------------------|
| 205 | 618 | 1.4 ms | 0.5 µs |
| 2000 | 6003 | 8.4 ms | 0.5 µs |

Lectura nivel 6: el costo por evento no crece con N (búsqueda binaria); lo caro se paga una vez al empezar.

Nivel 9 — estrés, Edge headless con **CPU 4x más lenta** (métricas de DevTools: `Performance.getMetrics`).
Los fps varían entre corridas en headless; los ms de estilos/layout/script son más estables.

| Escenario | Antes | Después | Causa / arreglo |
|-----------|-------|---------|-----------------|
| Agregar 500 | 7 160 ms JS | 50 ms | Lista de capas se reconstruía en CADA elemento agregado (O(n²)) → máx. 1 vez por frame y solo si el panel está visible |
| Agregar 2000 | 103 848 ms JS | 168 ms | Igual (≈ 600× más rápido) |
| Zoom con 2000 (estilos) | 507 ms | 58 ms | `--inv` en `.page` se heredaba a los 2000 elementos → se movió a `.overlay` |
| Seleccionar con 2000 | rehacía 2000 filas | cambia 2 atributos | La lista solo voltea `aria-selected` de las filas que cambian |
| Arrastrar TODO (2000) | 3 fps | 14 fps | `will-change` creaba 2000 capas de GPU → solo si se mueven ≤ 20; marcos ocultos durante arrastre de grupo |
| Arrastrar TODO (500) | 13 fps | 25 fps | Igual |
| Arrastrar uno (505) | ~120 fps | ~100–120 fps | Sin cambio (ya era bueno) |
| Arrastrar ingenuo (2005) | 7–14 fps | 8 fps | A propósito: es el ejemplo de lo que no hay que hacer |

Lecciones del nivel 9:
1. Medir antes de optimizar: el peor problema (lista de capas) no estaba en el lienzo.
2. Una variable CSS en un contenedor se hereda: cambiarla recalcula todos sus descendientes.
3. `will-change` es bueno para pocos nodos; en cientos multiplica capas y memoria.
4. Agrupar trabajo por frame (rAF) convierte 2000 actualizaciones en 1.

Límite conocido: arrastrar 2000 seleccionados sigue escribiendo 2000 transforms por frame (~69 ms de estilos). Siguiente idea: mover el grupo como una sola capa (nivel 11, grupos).

Lectura nivel 2: el optimizado cuesta lo mismo con 5 o 205 elementos (toca 1 nodo por frame). El ingenuo crece lineal con N y además fuerza layout por cada nodo. Chrome ya entrega `pointermove` alineado a frames, así que la ganancia está en el trabajo por evento, no en la cantidad de eventos.

Nivel 11 — arrastrar 2000 seleccionados, solo los frames intermedios (CPU 4x, Edge headless):

| Camino | Estilos | JS | Layout | fps headless |
|--------|---------|----|--------|--------------|
| Por elemento (no vecinos) | 2409 ms | 1069 ms | 26 ms | 7 |
| Capa única | 72 ms | 61 ms | 5 ms | 8 |

El hilo principal trabaja ~25× menos. El fps en headless casi no cambia: ahí el límite es el rasterizado por software (sin GPU), fuera del hilo principal. Falta medirlo en una ventana real con GPU (DevTools → Performance). Al soltar sigue costando ~400 ms de JS (2000 `update` + historial).

Nivel 12 — con 2005 elementos: guardar no se nota (estado vuelve a "Guardado" en < 1 s) y recargar hasta ver los 2005 nodos tarda ~0.4 s (Edge headless, sin throttling).

Nivel 13 — fidelidad del export: captura del DOM a 1080 px vs `renderDesign` a 1×, píxeles con diferencia > 48/255: **0.97%**, todos en bordes (antialiasing). Con `drawImage` + rectángulo de origen era 14% (SVG mal recortados).

Nivel 15 — soltar un arrastre de 2004 seleccionados (CPU 4x): JS 435 → 266 ms, reloj 944 → 727 ms.
Estrés final (`stress-nivel15`): como el diseño ahora persiste, el escenario "2000" arrancó con 2505 elementos. Aun así "arrastrar TODO seleccionado" da 20 fps (antes 13-14 con 2005).

Nivel 16 — export con Bebas Neue + Pacifico vs DOM: 0.34% de píxeles distintos. Historia 1080×1920: PNG 2× = 2160×3840; hoja de impresión MediaBox 810×1440 pt.

Nivel 17 — pantalla vs export con imagen volteada, esquinas al 25% y fondo de color: 0.60% de píxeles distintos.

Nivel 18 — pantalla vs export con corazón con borde, estrella, anillo (evenodd), flecha, línea punteada e íconos: 0.35% de píxeles distintos. Con zoom 68% → 106% el trazo en pantalla pasa de 5.02 a 7.85 px: 7.4 px de página en ambos casos.

Nivel 19 — pantalla vs export con una imagen recortada (zoom 161%, marco movido) y otra rotada 20°, volteada y recortada (zoom 180%): 0.12% de píxeles distintos. Con las manijas de recorte la foto atenuada no se mueve ni un píxel (también rotada y volteada).
