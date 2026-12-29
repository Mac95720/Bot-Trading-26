# FX Signal Pulse • v9.5.3 PRO

Analizador multi-activo (Forex, Cripto, Metales, Acciones e Índices) con auto-evaluación de señales (**T → T+1**), motor de acción del precio y soporte PWA para Android.

## Archivos incluidos en el paquete (8)
- `index.html` — Interfaz principal (v9.5.3 PRO)
- `styles.css` — Estilos responsivos para móvil
- `app.js` — Lógica de indicadores, reloj, auto-cierre y actualización de Service Worker
- `price-action-engine.js` — Motor de patrones de velas y estructura
- `manifest.json` — Configuración PWA (v9.5.3 PRO)
- `sw.js` — Service Worker (`fx-signal-pulse-v9.5.3.3`) con limpieza automática de cachés antiguos
- `icon.svg` — Ícono de la aplicación
- `README.md` — Documentación de esta versión

## Qué se corrigió en este paquete (v9.5.3 PRO)
- Se unificó la versión a **`v9.5.3`** en `index.html`, `app.js`, `manifest.json`, `sw.js`, `price-action-engine.js` y `README.md` (antes figuraba `v9.5.3` en varios archivos y un README antiguo).
- Se actualizó `CACHE_NAME` en `sw.js` a `fx-signal-pulse-v9.5.3.3` para forzar la actualización al iniciar la app en Android.
- Se incluyó `./price-action-engine.js` en la lista de caché (`ASSETS`) del Service Worker.
- Se eliminó una etiqueta `</div>` huérfana al inicio del `<body>` en `index.html`.
- Se conservó la clave de almacenamiento de tu API Key para no perder tu configuración guardada.

## Cómo actualizar en GitHub Pages / Android
1. Sube y reemplaza todos los archivos de este ZIP en la raíz de tu repositorio en GitHub.
2. Espera 1-2 minutos a que GitHub Pages publique los cambios.
3. Abre la app en tu Android. Si no cambia sola a **v9.5.3**, pulsa **Desinstalar → 🧹 Limpiar caché y recargar** (o abre la URL agregando `?v=9.4`).
