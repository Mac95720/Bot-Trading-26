let autoTimer = null;
let countdownTimer = null;
let audioCtx = null;
let audioUnlocked = false;
let lastCandles = [];

// Service Worker (con versión v3 para forzar actualización en Android)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then(reg => reg.update()).catch(() => {});
    });
}

// --- PERSISTENCIA ROBUSTA DE API KEY (localStorage + cookie respaldo) ---
function setCookie(name, value, days = 365) {
    const d = new Date();
    d.setTime(d.getTime() + (days * 86400000));
    document.cookie = `${name}=${encodeURIComponent(value)};expires=${d.toUTCString()};path=/;SameSite=Lax`;
}

function getCookie(name) {
    const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return match ? decodeURIComponent(match[2]) : '';
}

function readStoredKey() {
    try {
        const k = localStorage.getItem('td_api_key');
        if (k && k.trim()) return k.trim();
    } catch (e) {}
    return getCookie('td_api_key') || '';
}

function saveStoredKey(key) {
    const clean = (key || '').trim();
    try { localStorage.setItem('td_api_key', clean); } catch (e) {}
    setCookie('td_api_key', clean, 365);
    actualizarBadgeKey(clean);
}

function actualizarBadgeKey(k) {
    const b = document.getElementById('keySavedBadge');
    if (k && k.length > 5) {
        b.textContent = '✅ Guardada';
        b.classList.add('ok');
    } else {
        b.textContent = 'No guardada';
        b.classList.remove('ok');
    }
}

function autoGuardarKey() {
    const k = document.getElementById('tdKey').value;
    saveStoredKey(k);
}

function guardarKeyManual() {
    const k = document.getElementById('tdKey').value.trim();
    saveStoredKey(k);
    const st = document.getElementById('saveStatus');
    st.textContent = k ? '✅ API Key guardada permanentemente en este dispositivo.' : '⚠️ Pega una API Key válida.';
    setTimeout(() => (st.textContent = ''), 3500);
}

function toggleShowKey() {
    const inp = document.getElementById('tdKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
}

// --- INICIALIZACIÓN ---
window.addEventListener('DOMContentLoaded', () => {
    const savedKey = readStoredKey();
    document.getElementById('tdKey').value = savedKey;
    actualizarBadgeKey(savedKey);

    try {
        document.getElementById('parDivisa').value = localStorage.getItem('fx_pair') || 'USD/AUD';
        document.getElementById('temporalidad').value = localStorage.getItem('fx_tf') || '5min';
        document.getElementById('estrategia').value = localStorage.getItem('fx_strat') || 'institucional';
    } catch (e) {}

    actualizarBadgePar();
    iniciarRelojVela();

    // Si ya hay key guardada, cargar las velas automáticamente al abrir
    if (savedKey) {
        analizarVelaEnFormacion(true);
    } else {
        document.getElementById('chartOverlayText').textContent = 'Ingresa tu API Key de Twelve Data abajo para ver las velas.';
    }
});

function onChangeParam() {
    try {
        localStorage.setItem('fx_pair', document.getElementById('parDivisa').value);
        localStorage.setItem('fx_tf', document.getElementById('temporalidad').value);
        localStorage.setItem('fx_strat', document.getElementById('estrategia').value);
    } catch (e) {}
    actualizarBadgePar();
    iniciarRelojVela();
    if (readStoredKey()) {
        analizarVelaEnFormacion(true);
    }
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
    if (mode === 'error') dot.classList.add('error');
    lbl.textContent = text;
}

// --- AUDIO COMPATIBLE CON ANDROID (Desbloqueo obligatorio al primer toque) ---
function ensureAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audioCtx = new AC();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function playTone(freqs, duration = 0.14, type = 'triangle', force = false) {
    if (!audioUnlocked && !force) return;
    try {
        const ctx = ensureAudio();
        if (!ctx) return;
        let t = ctx.currentTime;
        freqs.forEach(f => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.exponentialRampToValueAtTime(0.28, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t);
            osc.stop(t + duration + 0.03);
            t += duration * 0.92;
        });
    } catch (e) {}
}

function activarYProbarAudio() {
    ensureAudio();
    audioUnlocked = true;
    const btn = document.getElementById('btnAudioUnlock');
    btn.classList.add('audio-on');
    btn.textContent = '🔊 Sonido ACTIVO';
    // Tono claro de confirmación
    playTone([523.25, 659.25, 783.99], 0.14, 'triangle', true);
    if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
}

function sonidoCompra() {
    playTone([523.25, 659.25, 783.99], 0.14, 'triangle');
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
}
function sonidoVenta() {
    playTone([440, 349.23, 293.66], 0.16, 'sawtooth');
    if (navigator.vibrate) navigator.vibrate([250]);
}
function sonidoMantener() {
    playTone([392], 0.09, 'sine');
}

// --- RELOJ DE VELA ---
function intervalToSeconds(tf) {
    const map = { '1min': 60, '5min': 300, '15min': 900, '30min': 1800, '1h': 3600, '4h': 14400 };
    return map[tf] || 300;
}

function iniciarRelojVela() {
    if (countdownTimer) clearInterval(countdownTimer);
    const tick = () => {
        const tf = document.getElementById('temporalidad').value;
        const sec = intervalToSeconds(tf);
        const now = Math.floor(Date.now() / 1000);
        const rem = sec - (now % sec);
        const m = String(Math.floor(rem / 60)).padStart(2, '0');
        const s = String(rem % 60).padStart(2, '0');
        document.getElementById('countdownTimer').textContent = `Cierra en: ${m}:${s}`;
    };
    tick();
    countdownTimer = setInterval(tick, 1000);
}

// --- AUTO ESCANEO CADA 30 SEGUNDOS ---
function toggleAutoScan() {
    const btn = document.getElementById('btnAuto');
    if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
        btn.classList.remove('auto-on');
        btn.textContent = '🔄 Auto (30s): OFF';
        setLiveState('', 'LISTO');
    } else {
        // Desbloquear audio también si el usuario activa Auto
        if (!audioUnlocked) activarYProbarAudio();
        btn.classList.add('auto-on');
        btn.textContent = '🔄 Auto (30s): ON';
        setLiveState('active', 'VIGILANDO');
        analizarVelaEnFormacion(true);
        autoTimer = setInterval(() => analizarVelaEnFormacion(true), 30000);
    }
}

// --- INDICADORES ---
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
    let avgG = gains / period, avgL = losses / period;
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
    const line = e12.map((v, i) => v - e26[i]);
    const sig = calcEMA(line, 9);
    const last = closes.length - 1;
    return {
        hist: line[last] - sig[last],
        prevHist: line[last - 1] - sig[last - 1]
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

function evaluarEstrategia(candles, estrategia) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];

    const ema9Arr = calcEMA(closes, 9);
    const ema21Arr = calcEMA(closes, 21);
    const ema50Arr = calcEMA(closes, 50);

    const ema9 = ema9Arr.at(-1);
    const ema21 = ema21Arr.at(-1);
    const ema50 = ema50Arr.at(-1);
    const rsi = calcRSI(closes, 14);
    const macd = calcMACD(closes);
    const bb = calcBollinger(closes, 20, 2);
    const atr = calcATR(candles, 14);

    let score = 0;
    const razones = [];

    const tendenciaAlcista = ema9 > ema21 && ema21 > ema50;
    const tendenciaBajista = ema9 < ema21 && ema21 < ema50;

    if (estrategia === 'institucional' || estrategia === 'tendencia') {
        if (tendenciaAlcista) { score += 30; razones.push('▲ Tendencia alcista alineada (EMA 9 > 21 > 50).'); }
        else if (tendenciaBajista) { score -= 30; razones.push('▼ Tendencia bajista alineada (EMA 9 < 21 < 50).'); }
        else { razones.push('• EMAs cruzadas/mixtas (consolidación).'); }

        if (macd.hist > 0 && macd.hist > macd.prevHist) { score += 20; razones.push('▲ Momentum MACD alcista acelerando.'); }
        else if (macd.hist < 0 && macd.hist < macd.prevHist) { score -= 20; razones.push('▼ Momentum MACD bajista acelerando.'); }
    }

    if (estrategia === 'institucional' || estrategia === 'reversion') {
        if (rsi <= 32) { score += 25; razones.push(`▲ RSI en sobreventa (${rsi.toFixed(1)}): posible rebote.`); }
        else if (rsi >= 68) { score -= 25; razones.push(`▼ RSI en sobrecompra (${rsi.toFixed(1)}): posible giro.`); }
        else { razones.push(`• RSI neutral (${rsi.toFixed(1)}).`); }

        if (last.close <= bb.lower) { score += 20; razones.push('▲ Precio en Banda Inferior de Bollinger.'); }
        else if (last.close >= bb.upper) { score -= 20; razones.push('▼ Precio en Banda Superior de Bollinger.'); }
    }

    if (estrategia === 'institucional' || estrategia === 'price_action') {
        const cuerpo = Math.abs(last.close - last.open);
        const rango = Math.max(last.high - last.low, 1e-9);
        const mechaInf = Math.min(last.open, last.close) - last.low;
        const mechaSup = last.high - Math.max(last.open, last.close);

        if (mechaInf > cuerpo * 1.6 && mechaInf / rango > 0.42) {
            score += 20; razones.push('▲ Vela en formación con rechazo alcista (mecha inferior).');
        } else if (mechaSup > cuerpo * 1.6 && mechaSup / rango > 0.42) {
            score -= 20; razones.push('▼ Vela en formación con rechazo bajista (mecha superior).');
        }

        if (last.close > last.open && prev.close < prev.open && last.close > prev.open) {
            score += 20; razones.push('▲ Presión envolvente alcista en vela actual.');
        } else if (last.close < last.open && prev.close > prev.open && last.close < prev.open) {
            score -= 20; razones.push('▼ Presión envolvente bajista en vela actual.');
        }
    }

    const absScore = Math.min(100, Math.abs(score));
    let decision = 'MANTENER';
    if (score >= 30) decision = 'COMPRA';
    else if (score <= -30) decision = 'VENTA';

    return {
        decision,
        absScore,
        razones,
        ema9Arr,
        ema21Arr,
        indicators: { ema9, ema21, ema50, rsi, macd, bb, atr, price: last.close, tendenciaAlcista, tendenciaBajista }
    };
}

// --- GRÁFICO DE VELAS + EMAS (Responsive Retina) ---
function dibujarVelas(candles, ema9Arr, ema21Arr) {
    const canvas = document.getElementById('candleChart');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(300, Math.floor(rect.width || 680));
    const cssH = 230;
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const view = candles.slice(-30);
    const e9 = ema9Arr.slice(-30);
    const e21 = ema21Arr.slice(-30);

    const maxP = Math.max(...view.map(c => c.high), ...e9, ...e21);
    const minP = Math.min(...view.map(c => c.low), ...e9, ...e21);
    const pad = (maxP - minP) * 0.1 || 0.0001;
    const top = maxP + pad, bot = minP - pad;
    const y = p => cssH - ((p - bot) / (top - bot)) * (cssH - 28) - 14;

    // Líneas guía horizontales
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
        const gy = (cssH / 4) * i;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(cssW, gy); ctx.stroke();
    }

    const step = (cssW - 24) / view.length;
    const bodyW = Math.max(4, step * 0.56);

    // Velas
    view.forEach((c, i) => {
        const x = 12 + i * step + step / 2;
        const bull = c.close >= c.open;
        const isLast = i === view.length - 1;
        ctx.strokeStyle = bull ? '#10b981' : '#ef4444';
        ctx.fillStyle = bull ? '#10b981' : '#ef4444';
        ctx.lineWidth = isLast ? 2 : 1.2;

        ctx.beginPath();
        ctx.moveTo(x, y(c.high));
        ctx.lineTo(x, y(c.low));
        ctx.stroke();

        const yO = y(c.open), yC = y(c.close);
        const rectH = Math.max(2, Math.abs(yC - yO));
        ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, rectH);

        // Resaltar la vela en formación
        if (isLast) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x - bodyW / 2 - 2, Math.min(yO, yC) - 2, bodyW + 4, rectH + 4);
        }
    });

    // EMA 9
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    e9.forEach((v, i) => {
        const x = 12 + i * step + step / 2;
        if (i === 0) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
    });
    ctx.stroke();

    // EMA 21
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    e21.forEach((v, i) => {
        const x = 12 + i * step + step / 2;
        if (i === 0) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
    });
    ctx.stroke();

    document.getElementById('chartOverlay').classList.add('hidden');
}

// --- ANALIZAR VELA EN FORMACIÓN ---
async function analizarVelaEnFormacion(silenciosoInicio = false) {
    // Si el usuario tocó el botón manualmente, aprovechamos de desbloquear el sonido
    if (!silenciosoInicio && !audioUnlocked) {
        ensureAudio();
        audioUnlocked = true;
        const btnA = document.getElementById('btnAudioUnlock');
        btnA.classList.add('audio-on');
        btnA.textContent = '🔊 Sonido ACTIVO';
    }

    const tdKey = readStoredKey();
    const pair = document.getElementById('parDivisa').value;
    const tf = document.getElementById('temporalidad').value;
    const estrategia = document.getElementById('estrategia').value;

    if (!tdKey) {
        document.getElementById('signalSub').textContent = 'Primero pega tu API Key de Twelve Data abajo.';
        document.getElementById('chartOverlayText').textContent = 'Falta API Key de Twelve Data.';
        return;
    }

    const btn = document.getElementById('btnForming');
    const spinner = document.getElementById('miniSpinner');
    btn.disabled = true;
    btn.textContent = '⏳ Analizando vela en formación...';
    spinner.classList.add('show');
    setLiveState('working', 'TRABAJANDO...');

    try {
        // _ts evita caché para traer siempre la vela en formación más reciente
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${tf}&outputsize=65&apikey=${encodeURIComponent(tdKey)}&_ts=${Date.now()}`;
        const res = await fetch(url);
        const data = await res.json();

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
            throw new Error(data.message || 'No se recibieron suficientes velas de Twelve Data.');
        }

        const candles = [...data.values].reverse().map(v => ({
            time: v.datetime,
            open: parseFloat(v.open),
            high: parseFloat(v.high),
            low: parseFloat(v.low),
            close: parseFloat(v.close)
        }));
        lastCandles = candles;

        const evalRes = evaluarEstrategia(candles, estrategia);
        const { decision, absScore, razones, ema9Arr, ema21Arr, indicators } = evalRes;

        const box = document.getElementById('bigSignal');
        box.className = 'big-signal';
        if (decision === 'COMPRA') {
            box.classList.add('signal-buy');
            document.getElementById('signalIcon').textContent = '🟢';
            document.getElementById('signalLabel').textContent = 'COMPRA (BUY)';
            document.getElementById('signalSub').textContent = `Entrada sugerida para próxima vela en ${pair} (${tf})`;
            sonidoCompra();
        } else if (decision === 'VENTA') {
            box.classList.add('signal-sell');
            document.getElementById('signalIcon').textContent = '🔴';
            document.getElementById('signalLabel').textContent = 'VENTA (SELL)';
            document.getElementById('signalSub').textContent = `Entrada sugerida para próxima vela en ${pair} (${tf})`;
            sonidoVenta();
        } else {
            box.classList.add('signal-hold');
            document.getElementById('signalIcon').textContent = '🟡';
            document.getElementById('signalLabel').textContent = 'MANTENER / ESPERAR';
            document.getElementById('signalSub').textContent = `Sin ventaja clara aún en la vela actual (${pair})`;
            sonidoMantener();
        }

        document.getElementById('scoreText').textContent = `${absScore} / 100`;
        document.getElementById('scoreBar').style.width = `${absScore}%`;

        document.getElementById('mTrend').textContent = indicators.tendenciaAlcista ? 'Alcista ▲' : (indicators.tendenciaBajista ? 'Bajista ▼' : 'Lateral •');
        document.getElementById('mRsi').textContent = indicators.rsi.toFixed(1);
        document.getElementById('mMacd').textContent = indicators.macd.hist.toFixed(5);
        const bbPos = ((indicators.price - indicators.bb.lower) / (indicators.bb.upper - indicators.bb.lower || 1e-9)) * 100;
        document.getElementById('mBb').textContent = `${bbPos.toFixed(0)}%`;
        document.getElementById('mAtr').textContent = indicators.atr.toFixed(5);
        document.getElementById('mPrice').textContent = indicators.price.toFixed(5);

        document.getElementById('reasonsBox').textContent =
            `Vela en formación: ${candles.at(-1).time}
` + razones.join('
');

        const horaLocal = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('scanText').textContent = `Último análisis: ${horaLocal} (Actualizado)`;
        document.getElementById('chartBadge').textContent = `${pair} • ${horaLocal}`;

        dibujarVelas(candles, ema9Arr, ema21Arr);
        setLiveState(autoTimer ? 'active' : 'active', autoTimer ? 'VIGILANDO' : 'EN LÍNEA');
    } catch (err) {
        document.getElementById('bigSignal').className = 'big-signal signal-hold';
        document.getElementById('signalIcon').textContent = '⚠️';
        document.getElementById('signalLabel').textContent = 'ERROR DE DATOS';
        document.getElementById('signalSub').textContent = err.message;
        document.getElementById('chartOverlay').classList.remove('hidden');
        document.getElementById('chartOverlayText').textContent = 'Error cargando velas: ' + err.message;
        setLiveState('error', 'ERROR');
    } finally {
        btn.disabled = false;
        btn.textContent = '🎯 Analizar Vela en Formación (Próxima Entrada)';
        spinner.classList.remove('show');
    }
}
