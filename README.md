# FX Signal Pulse v6.1 PRO

Cambios de esta versión:
1. **Contador de señales corregido**: ahora registra automáticamente cada señal de `COMPRAR` o `VENDER` (incluso al probar con mercado cerrado, etiquetándola como `[CERRADO]`) y la evalúa cuando llega la siguiente vela.
2. **Sin scroll para operar**: el aviso de mercado cerrado/OTC y el panel de aciertos/fallos se movieron **debajo** del botón `Analizar vela actual`.
3. **Botón `Instalar App` al final**: usa el instalador nativo de Android (`beforeinstallprompt`) y muestra la guía rápida si el navegador no lo abre automáticamente.
