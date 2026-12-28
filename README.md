# FX Signal Pulse v7.3 PRO

- **Corregido el recuadro vacío en el tablero principal:** se eliminó el canvas sin contenido que aparecía arriba y se colocó ahí el analizador dinámico (`#spectrum`).
- **Análisis histórico `T+1` movido a la parte inferior del tablero principal:** ocupa el lugar anterior del analizador para predecir el comportamiento de la vela futura, manteniéndose auto-actualizable cada 15s.
