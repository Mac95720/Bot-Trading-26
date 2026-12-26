# Bot Analizador de Velas Forex IA (Demo)

Aplicación web estática lista para subir a **GitHub Pages**.

## Archivos incluidos
- `index.html`: Estructura principal de la app.
- `styles.css`: Estilos en modo oscuro y badges de señal (`COMPRAR / VENDER / MANTENER`).
- `app.js`: Cálculo local de EMA(7), EMA(20), RSI(14), filtro anti-ruido y conexión con Twelve Data y OpenAI.

## Cómo subirlo a GitHub Pages
1. Descomprime este archivo `.zip`.
2. Crea un repositorio público en GitHub (por ejemplo `mi-bot-trading`).
3. Sube los archivos `index.html`, `styles.css`, `app.js` y `README.md` a la raíz del repositorio.
4. Ve a **Settings** → **Pages**.
5. En **Branch**, selecciona `main` (o `master`) y haz clic en **Save**.
6. Abre la URL que te mostrará GitHub Pages e ingresa tus API Keys (se guardan solo en `localStorage` de tu navegador).

> **Aviso:** Herramienta pensada únicamente para aprendizaje y pruebas en cuenta demo.
