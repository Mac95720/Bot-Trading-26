# FX Signal Pulse v7.6 PRO

- **Disparo fijo anticipado (`-1.5s`):** tanto el modo automático (`scheduleCandleCloseAuto`) como el disparo manual (`analyzeWhenCandleCloses`) ahora se ejecutan **1.5 segundos antes del cierre de la vela** para absorber la latencia de red y reacción al operar en el broker.
- **Mantiene todo lo de v7.5 PRO:** reactivación del botón manual con `autoActive`, bucle histórico `T+1` alineado cada 15 s, analizador dinámico en el tablero principal, vista compacta sin scroll y API Key colapsable abajo.
