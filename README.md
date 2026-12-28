# FX Signal Pulse v6.7 PRO

- **Modo 100% manual por defecto:** cambiar activo, temporalidad o precisión ya no dispara análisis.
- **Bloqueo mutuo Auto / Manual:** al activar **Auto cierre vela: ON**, se cancela cualquier espera manual y se deshabilita **Analizar vela actual** hasta apagar Auto.
- **Cierre real sincronizado:** tanto el modo automático como el manual esperan el cierre de la vela en formación más un margen de publicación (`rem + 1.5s`), sin disparar al instante de pulsar ON.
- **Referencia T vs T+1:** registra el cierre de la vela `T` ya cerrada y evalúa contra el cierre de `T+1` ya cerrada.
