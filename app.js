const STORAGE_KEY = 'fx_pulse_td_key_v64';
const PREF_PAIR = 'fx_pulse_pair_v64';
const PREF_TF = 'fx_pulse_tf_v64';
const PREF_PREC = 'fx_pulse_prec_v64';
const TRADES_KEY = 'fx_pulse_trades_v64';

const PRECISION_CONFIG = {
    rapido:     { threshold: 15, label: 'Rápido' },
    balanceado: { threshold: 26, label: 'Balanceado' },
    pro:        { threshold: 38, label: 'Pro' },
    quirurgico: { threshold: 52, label: 'Quirúrgico' }
};

function getPrecisionConfig() {
    const sel = document.getElementById('precisionSelect');
    const val = sel ? sel.value : 'pro';
    return PRECISION_CONFIG[val] || PRECISION_CONFIG.pro;
}

let autoTimer = null;

function scheduleCandleCloseAuto(callback) {
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const nowSec = Math.floor(Date.now() / 1000);
    const rem = sec - (nowSec % sec);
    const delayMs = Math.max(2, rem - 1) * 1000;
    return setTimeout(() => {
        callback();
        autoTimer = scheduleCandleCloseAuto(callback);
    }, delayMs);
}

function evaluatePendingTrades(pair, tf, candles) {
    const trades = loadTrades();
    let changed = false;
    const lastCandle = candles[candles.length - 1];

    trades.forEach(t => {
        if (t.status !== 'PENDIENTE' || t.pair !== pair || t.tf !== tf) return;
        const idx = candles.findIndex(c => c.time === t.candleTime);
        if (idx !== -1 && idx < candles.length - 1) {
            const evalIdx = (idx + 1 < candles.length - 1) ? (idx + 1) : (candles.length - 1);
            const nextCandle = candles[evalIdx];
            const refClose = t.refClosePrice ?? t.entryPrice;
            const isWin = t.signal === 'COMPRA' ? nextCandle.close > refClose : nextCandle.close < refClose;
            t.exitPrice = nextCandle.close;
            t.evalTime = nextCandle.time;
            t.status = isWin ? 'ACIERTO' : 'FALLO';
            changed = true;
        } else if (lastCandle.time > t.candleTime) {
            const refClose = t.refClosePrice ?? t.entryPrice;
            const isWin = t.signal === 'COMPRA' ? lastCandle.close > refClose : lastCandle.close < refClose;
            t.exitPrice = lastCandle.close;
            t.evalTime = lastCandle.time;
            t.status = isWin ? 'ACIERTO' : 'FALLO';
            changed = true;
        }
    });

    if (changed) saveTrades(trades);
    return changed;
}
