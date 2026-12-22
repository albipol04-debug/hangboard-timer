# Hang Timer

Temporizador de suspensiones para escalada (hangboard / regleta). Es una web instalable (PWA): se abre en el navegador del móvil, se puede añadir a la pantalla de inicio y funciona sin conexión.

## Funcionalidades

- **Temporizadores guardados**: crear, editar, duplicar y eliminar. Se guardan en el propio dispositivo.
- **Estructura**: preparación → intervalos de cada repetición (trabajo/descanso, con nombre, color y duración) × repeticiones → series con descanso entre series → vuelta a la calma. Puedes añadir varios bloques de intervalos.
- **Modo una mano**: cada repetición se hace primero con la **mano derecha**, luego hay un **cambio de mano** configurable (3 s por defecto) y después la **mano izquierda**. Cuenta como una sola repetición. La pantalla muestra una mano grande con la letra D o I.
- **Pantalla de entreno**: fase actual a todo color, cuenta atrás grande, tiempo total restante, fase siguiente, repeticiones y series restantes, barra de progreso.
- **Modo diablo** 😈: al anunciar cada fase añade un insulto al azar («Prepárate, maldito inútil»), con voz y en pantalla. La lista está en `insultos.txt`, uno por línea; también se puede cambiar en Ajustes, solo para ese dispositivo.
- **Vertical u horizontal**: la pantalla de entreno se adapta al girar el móvil.
- **Controles**: pausar/seguir tocando la pantalla, ir a la fase anterior o a la siguiente, repetir al terminar. Teclado: espacio (pausa), ← → (anterior/siguiente), Esc (salir).
- **Avisos**: pitido al cambiar de fase, pitidos de cuenta atrás antes de colgar (de 3 a 30 s de antelación, 5 por defecto) y en los 3 últimos segundos de las demás fases, voz opcional que anuncia cada fase, vibración y pantalla siempre encendida. Todo se configura en Ajustes.

## Probarla en local

Los módulos de JavaScript necesitan un servidor (no funciona abriendo el archivo directamente):

```powershell
python -m http.server 5173
```

y abre http://localhost:5173.

## Estructura

| Archivo | Contenido |
| --- | --- |
| `index.html` | Punto de entrada |
| `css/styles.css` | Estilos |
| `js/app.js` | Pantallas: lista, editor y temporizador |
| `js/model.js` | Modelo de datos y construcción de la secuencia de pasos |
| `js/runner.js` | Motor del temporizador |
| `js/sound.js` | Pitidos (Web Audio) y voz |
| `js/storage.js` | Guardado en `localStorage` |
| `sw.js`, `manifest.webmanifest` | Uso sin conexión e instalación |

## Pendiente

- Piramidales: un número distinto de repeticiones (y quizá de tiempo) en cada serie.
