let autoTimer = null;
let countdownTimer = null;
let lastCandleTime = null;
let audioCtx = null;

// Registrar Service Worker para instalar como App (PWA) en Android
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').catch(() => {});
    });
}

window.addEventListener('DOMContentLoaded', () => {
    document.getElementById('tdKey').value = localStorage.getItem('td_api_key') || '';
    document.getElementById('parDivisa').value = localStorage.getItem('fx_pair') || 'USD/AUD';
    document.getElementById('temporalidad').value = localStorage.getItem('fx_tf') || '5min';
    document.getElementById('estrategia').value = localStorage.getItem('fx_strat') || 'institucional';
    document.getElementById('soundEnabled').checked = localStorage.getItem('fx_sound') !== 'false';
    actualizarBadgePar();
    iniciarRelojVela();
});

function guardarKey() {
    const k = document.getElementById('tdKey').value.trim();
    localStorage.setItem('td_api_key', k);
    const st = document.getElementById('saveStatus');
    st.textContent = k ? '✅ API Key guardada en este dispositivo.' : '⚠️ Ingresa una API Key válida.';
    setTimeout(() => (st.textContent = ''), 3000);
}

function guardarPreferencias() {
    localStorage.setItem('fx_pair', document.getElementById('parDivisa').value);
    localStorage.setItem('fx_tf', document.getElementById('temporalidad').value);
    localStorage.setItem('fx_strat', document.getElementById('estrategia').value);
    localStorage.setItem('fx_sound', document.getElementById('soundEnabled').checked ? 'true' : 'false');
    iniciarRelojVela();
}

function actualizarBadgePar() {
    const pair = document.getElementById('parDivisa').value;
    const tf = document.getElementById('temporalidad').value;
    document.getElementById('activePairBadge').textContent = `${pair} • ${tf}`;
}

function setLiveState(mode, text) {
    const dot = document.getElementById('liveDot');
    const lbl = document.getElementById('liveText');
    dot.className = 'dot';
    if (mode === 'active') dot.classList.add('active');
    if (mode === 'working') dot.classList.add('working');
    lbl.textContent = text;
}

// --- AUDIO CON WEB AUDIO API (Sin archivos mp3 externos) ---
function playTone(freqs, duration = 0.14, type = 'sine') {
    if (!document.getElementById('soundEnabled').checked) return;
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        let start = audioCtx.currentTime;
        freqs.forEach(f => {
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(f, start);
            gain.gain.setValueAtTime(0.001, start);
            gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
            osc.connect(gain);
            gain.connect(audioCtx.destination);
            osc.start(start);
            osc.stop(start + duration + 0.02);
            start += duration * 0.9;
        });
    } catch (e) {}
}

function sonidoCompra() { playTone([523.25, 659.25, 783.99], 0.13, 'triangle'); }
function sonidoVenta() { playTone([440, 349.23, 293.66], 0.15, 'sawtooth'); }
function sonidoMantener() { playTone([392], 0.1, 'sine'); }
function probarSonido() { sonidoCompra(); }

// --- CUENTA REGRESIVA HASTA EL CIERRE DE LA VELA ---
function intervalToSeconds(tf) {
    const map = { '1min': 60, '5min': 300, '15min': 900, '30min': 1800, '1h': 3600, '4h': 14400 };
    return map[tf] || 300;
}

function iniciarRelojVela() {
    if (countdownTimer) clearInterval(countdownTimer);
    const update = () => {
        const tf = document.getElementById('temporalidad').value;
        const sec = intervalToSeconds(tf);
        const now = Math.floor(Date.now() / 1000);
        const rem = sec - (now % sec);
        const m = String(Math.floor(rem / 60)).padStart(2, '0');
        const s = String(rem % 60).padStart(2, '0');
        document.getElementById('countdownTimer').textContent = `Próxima vela: ${m}:${s}`;
    };
    update();
    countdownTimer = setInterval(update, 1000);
}

// --- MODO AUTOMÁTICO (Escanea cada 30 segundos) ---
function toggleAutoScan() {
    const btn = document.getElementById('btnAuto');
    if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
        btn.classList.remove('auto-on');
        btn.textContent = '🔄 Auto: OFF';
        setLiveState('', 'EN ESPERA');
    } else {
        btn.classList.add('auto-on');
        btn.textContent = '🔄 Auto: ON';
        setLiveState('active', 'VIGILANDO');
        ejecutarAnalisis();
        autoTimer = setInterval(ejecutarAnalisis, 30000);
    }
}

// --- INDICADORES TÉCNICOS PROFESIONALES ---
function calcEMA(arr, period) {
    const k = 2 / (period + 1);
    let ema = arr[0];
    const out = [ema];
    for (let i = 1; i < arr.length; i++) {
        ema = arr[i] * k + ema * (1 - k);
        out.push(ema);
    }
    return out;
}

function calcRSI(closes, period = 14) {
    if (closes.length <= period) return 50;
    let gains = 0, losses = 0;
    for (let i = 1; i <= period; i++) {
        const d = closes[i] - closes[i - 1];
        if (d >= 0) gains += d; else losses -= d;
    }
    let avgG = gains / period;
    let avgL = losses / period;
    for (let i = period + 1; i < closes.length; i++) {
        const d = closes[i] - closes[i - 1];
        avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
        avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    }
    if (avgL === 0) return 100;
    return 100 - 100 / (1 + avgG / avgL);
}

function calcMACD(closes) {
    const e12 = calcEMA(closes, 12);
    const e26 = calcEMA(closes, 26);
    const macdLine = e12.map((v, i) => v - e26[i]);
    const sigLine = calcEMA(macdLine, 9);
    const last = closes.length - 1;
    return {
        macd: macdLine[last],
        signal: sigLine[last],
        hist: macdLine[last] - sigLine[last],
        prevHist: macdLine[last - 1] - sigLine[last - 1]
    };
}

function calcBollinger(closes, period = 20, mult = 2) {
    const slice = closes.slice(-period);
    const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
    const variance = slice.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / slice.length;
    const std = Math.sqrt(variance);
    return { upper: mean + mult * std, mid: mean, lower: mean - mult * std };
}

function calcATR(candles, period = 14) {
    const trs = [];
    for (let i = 1; i < candles.length; i++) {
        const h = candles[i].high, l = candles[i].low, pc = candles[i - 1].close;
        trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
    }
    const slice = trs.slice(-period);
    return slice.reduce((a, b) => a + b, 0) / slice.length;
}

// --- MOTOR DE ESTRATEGIAS ---
function evaluarEstrategia(candles, estrategia) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];

    const ema9 = calcEMA(closes, 9).at(-1);
    const ema21 = calcEMA(closes, 21).at(-1);
    const ema50 = calcEMA(closes, 50).at(-1);
    const rsi = calcRSI(closes, 14);
    const macd = calcMACD(closes);
    const bb = calcBollinger(closes, 20, 2);
    const atr = calcATR(candles, 14);

    let score = 0; // Positivo = Compra, Negativo = Venta
    const razones = [];

    const tendenciaAlcista = ema9 > ema21 && ema21 > ema50;
    const tendenciaBajista = ema9 < ema21 && ema21 < ema50;

    if (estrategia === 'institucional' || estrategia === 'tendencia') {
        if (tendenciaAlcista) { score += 35; razones.push('▲ Tendencia alcista alineada (EMA 9 > 21 > 50).'); }
        else if (tendenciaBajista) { score -= 35; razones.push('▼ Tendencia bajista alineada (EMA 9 < 21 < 50).'); }
        else { razones.push('• EMAs cruzadas/mixtas (mercado en consolidación).'); }

        if (macd.hist > 0 && macd.hist > macd.prevHist) { score += 20; razones.push('▲ Momentum MACD alcista acelerando.'); }
        else if (macd.hist < 0 && macd.hist < macd.prevHist) { score -= 20; razones.push('▼ Momentum MACD bajista acelerando.'); }
    }

    if (estrategia === 'institucional' || estrategia === 'reversion') {
        if (rsi <= 32) { score += 25; razones.push(`▲ RSI en sobreventa (${rsi.toFixed(1)}): posible rebote.`); }
        else if (rsi >= 68) { score -= 25; razones.push(`▼ RSI en sobrecompra (${rsi.toFixed(1)}): posible corrección.`); }
        else { razones.push(`• RSI neutral (${rsi.toFixed(1)}).`); }

        if (last.close <= bb.lower) { score += 20; razones.push('▲ Precio tocando/rompiendo Banda Inferior de Bollinger.'); }
        else if (last.close >= bb.upper) { score -= 20; razones.push('▼ Precio tocando/rompiendo Banda Superior de Bollinger.'); }
    }

    if (estrategia === 'institucional' || estrategia === 'price_action') {
        const cuerpo = Math.abs(last.close - last.open);
        const rango = Math.max(last.high - last.low, 1e-9);
        const mechaInf = Math.min(last.open, last.close) - last.low;
        const mechaSup = last.high - Math.max(last.open, last.close);

        if (mechaInf > cuerpo * 1.8 && mechaInf / rango > 0.45) {
            score += 20; razones.push('▲ Vela de rechazo alcista (mecha inferior larga).');
        } else if (mechaSup > cuerpo * 1.8 && mechaSup / rango > 0.45) {
            score -= 20; razones.push('▼ Vela de rechazo bajista (mecha superior larga).');
        }

        const envolventeAlcista = last.close > last.open && prev.close < prev.open && last.close > prev.open && last.open < prev.close;
        const envolventeBajista = last.close < last.open && prev.close > prev.open && last.close < prev.open && last.open > prev.close;
        if (envolventeAlcista) { score += 20; razones.push('▲ Patrón envolvente alcista en la última vela.'); }
        if (envolventeBajista) { score -= 20; razones.push('▼ Patrón envolvente bajista en la última vela.'); }
    }

    // Decisión final
    const absScore = Math.min(100, Math.abs(score));
    let decision = 'MANTENER';
    if (score >= 35) decision = 'COMPRA';
    else if (score <= -35) decision = 'VENTA';

    return {
        decision,
        score,
        absScore,
        razones,
        indicators: { ema9, ema21, ema50, rsi, macd, bb, atr, price: last.close, tendenciaAlcista, tendenciaBajista }
    };
}

// --- GRÁFICO CANVAS DE VELAS ---
function dibujarVelas(candles) {
    const canvas = document.getElementById('candleChart');
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const view = candles.slice(-30);
    const maxP = Math.max(...view.map(c => c.high));
    const minP = Math.min(...view.map(c => c.low));
    const pad = (maxP - minP) * 0.1 || 0.0001;
    const top = maxP + pad, bot = minP - pad;
    const y = p => h - ((p - bot) / (top - bot)) * (h - 20) - 10;

    const step = (w - 20) / view.length;
    const bodyW = Math.max(4, step * 0.58);

    view.forEach((c, i) => {
        const x = 10 + i * step + step / 2;
        const bull = c.close >= c.open;
        ctx.strokeStyle = bull ? '#10b981' : '#ef4444';
        ctx.fillStyle = bull ? '#10b981' : '#ef4444';

        // Mecha
        ctx.beginPath();
        ctx.moveTo(x, y(c.high));
        ctx.lineTo(x, y(c.low));
        ctx.stroke();

        // Cuerpo
        const yO = y(c.open), yC = y(c.close);
        const rectH = Math.max(2, Math.abs(yC - yO));
        ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, rectH);
    });
}

// --- EJECUTAR ANÁLISIS ---
async function ejecutarAnalisis() {
    const tdKey = localStorage.getItem('td_api_key');
    const pair = document.getElementById('parDivisa').value;
    const tf = document.getElementById('temporalidad').value;
    const estrategia = document.getElementById('estrategia').value;

    if (!tdKey) {
        document.getElementById('signalSub').textContent = 'Pega y guarda tu API Key de Twelve Data abajo.';
        sonidoMantener();
        return;
    }

    const btn = document.getElementById('btnAnalizar');
    btn.disabled = true;
    btn.textContent = '⏳ Analizando...';
    setLiveState('working', 'ANALIZANDO');

    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${tf}&outputsize=65&apikey=${encodeURIComponent(tdKey)}`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
            throw new Error(data.message || 'No se recibieron suficientes velas.');
        }

        const candles = [...data.values].reverse().map(v => ({
            time: v.datetime,
            open: parseFloat(v.open),
            high: parseFloat(v.high),
            low: parseFloat(v.low),
            close: parseFloat(v.close)
        }));

        const evalRes = evaluarEstrategia(candles, estrategia);
        const { decision, absScore, razones, indicators } = evalRes;

        // Actualizar tarjeta gigante de Compra / Venta
        const box = document.getElementById('bigSignal');
        box.className = 'big-signal';
        if (decision === 'COMPRA') {
            box.classList.add('signal-buy');
            document.getElementById('signalIcon').textContent = '🟢';
            document.getElementById('signalLabel').textContent = 'COMPRA (BUY)';
            document.getElementById('signalSub').textContent = `Alta confluencia alcista en ${pair} (${tf})`;
            sonidoCompra();
        } else if (decision === 'VENTA') {
            box.classList.add('signal-sell');
            document.getElementById('signalIcon').textContent = '🔴';
            document.getElementById('signalLabel').textContent = 'VENTA (SELL)';
            document.getElementById('signalSub').textContent = `Alta confluencia bajista en ${pair} (${tf})`;
            sonidoVenta();
        } else {
            box.classList.add('signal-hold');
            document.getElementById('signalIcon').textContent = '🟡';
            document.getElementById('signalLabel').textContent = 'MANTENER / ESPERAR';
            document.getElementById('signalSub').textContent = `Sin ventaja clara todavía en ${pair} (${tf})`;
            sonidoMantener();
        }

        document.getElementById('scoreText').textContent = `${absScore} / 100`;
        document.getElementById('scoreBar').style.width = `${absScore}%`;

        // Métricas
        document.getElementById('mTrend').textContent = indicators.tendenciaAlcista ? 'Alcista ▲' : (indicators.tendenciaBajista ? 'Bajista ▼' : 'Lateral •');
        document.getElementById('mRsi').textContent = indicators.rsi.toFixed(1);
        document.getElementById('mMacd').textContent = indicators.macd.hist.toFixed(5);
        const bbPos = ((indicators.price - indicators.bb.lower) / (indicators.bb.upper - indicators.bb.lower || 1e-9)) * 100;
        document.getElementById('mBb').textContent = `${bbPos.toFixed(0)}%`;
        document.getElementById('mAtr').textContent = indicators.atr.toFixed(5);
        document.getElementById('mPrice').textContent = indicators.price.toFixed(5);

        document.getElementById('reasonsBox').textContent =
            `Última vela: ${candles.at(-1).time}
` + razones.join('
');

        dibujarVelas(candles);
        setLiveState(autoTimer ? 'active' : '', autoTimer ? 'VIGILANDO' : 'ACTUALIZADO');
    } catch (err) {
        document.getElementById('bigSignal').className = 'big-signal signal-hold';
        document.getElementById('signalIcon').textContent = '⚠️';
        document.getElementById('signalLabel').textContent = 'SIN DATOS';
        document.getElementById('signalSub').textContent = err.message;
        setLiveState('', 'ERROR');
    } finally {
        btn.disabled = false;
        btn.textContent = '🚀 Analizar Ahora';
    }
}
