# FX Signal Pulse v7.5 PRO

- **Fix botón manual al apagar Auto:** se introdujo `autoActive` para no depender del ID numérico de `setTimeout`; al desactivar **Auto cierre vela: OFF**, `btnAnalyze` se reactiva de inmediato incluso tras haber cerrado una vela.
- **Predictor histórico `T+1` cada 15s:** bucle alineado al reloj (`:00`, `:15`, `:30`, `:45`) con control anti-solape (`lastHistFetchAt`) y re-renderizado seguro si Twelve Data limita peticiones.
