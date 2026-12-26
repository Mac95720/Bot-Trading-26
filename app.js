let autoTimer = null;
let countdownTimer = null;
let audioCtx = null;
let analyserNode = null;
let audioUnlocked = false;
let demoMode = false;
let spectrumPhase = 0;
let spectrumEnergy = 0.25;
let spectrumColor = '#38bdf8';

// Service Worker v4 (limpia cachés viejos automáticamente)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js').then(reg => reg.update()).catch(() => {});
    });
}

// --- ANALIZADOR DE ESPECTRO EN TIEMPO REAL (Siempre en movimiento) ---
function iniciarEspectro() {
    const canvas = document.getElementById('spectrumCanvas');
    const ctx = canvas.getContext('2d');
    const bars = 36;
    const freqData = new Uint8Array(64);

    function draw() {
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(260, Math.floor(rect.width || 680));
        const h = 64;
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        let hasAudioSignal = false;
        if (analyserNode) {
            analyserNode.getByteFrequencyData(freqData);
            let sum = 0;
            for (let i = 0; i < bars; i++) sum += freqData[i] || 0;
            hasAudioSignal = sum > 20;
        }

        spectrumPhase += 0.08 + spectrumEnergy * 0.14;
        spectrumEnergy = Math.max(0.22, spectrumEnergy * 0.96);

        const gap = 3;
        const barW = (w - gap * (bars + 1)) / bars;

        for (let i = 0; i < bars; i++) {
            let norm;
            if (hasAudioSignal) {
                norm = (freqData[i] || 0) / 255;
            } else {
                const wave = Math.sin(spectrumPhase + i * 0.35) * 0.5 + 0.5;
                const wave2 = Math.cos(spectrumPhase * 0.7 - i * 0.22) * 0.5 + 0.5;
                norm = (0.12 + 0.75 * wave * wave2) * spectrumEnergy;
            }
            const bh = Math.max(4, norm * (h - 12));
            const x = gap + i * (barW + gap);
            const y = h - bh - 6;

            ctx.fillStyle = spectrumColor;
            ctx.globalAlpha = 0.35 + norm * 0.65;
            ctx.fillRect(x, y, barW, bh);
        }
        ctx.globalAlpha = 1;
        requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
}

// --- PERSISTENCIA TRIPLE DE API KEY (localStorage + cookie + window.name) ---
function setCookie(name, value, days = 365) {
    try {
        const d = new Date();
        d.setTime(d.getTime() + (days * 86400000));
        document.cookie = `${name}=${encodeURIComponent(value)};expires=${d.toUTCString()};path=/;SameSite=Lax`;
    } catch (e) {}
}

function getCookie(name) {
    try {
        const match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
        return match ? decodeURIComponent(match[2]) : '';
    } catch (e) { return ''; }
}

function readStoredKey() {
    try {
        const k = localStorage.getItem('td_api_key');
        if (k && k.trim()) return k.trim();
    } catch (e) {}
    const ck = getCookie('td_api_key');
    if (ck && ck.trim()) return ck.trim();
    try {
        if (window.name && window.name.startsWith('TDKEY:')) {
            return window.name.slice(6).trim();
        }
    } catch (e) {}
    return '';
}

function saveStoredKey(key) {
    const clean = (key || '').trim();
    let storedWhere = [];
    try {
        localStorage.setItem('td_api_key', clean);
        if (localStorage.getItem('td_api_key') === clean) storedWhere.push('localStorage');
    } catch (e) {}
    setCookie('td_api_key', clean, 365);
    if (getCookie('td_api_key') === clean && clean) storedWhere.push('cookie');
    try {
        window.name = clean ? ('TDKEY:' + clean) : '';
        if (clean) storedWhere.push('sesión');
    } catch (e) {}

    actualizarBadgeKey(clean);
    return storedWhere;
}

function actualizarBadgeKey(k) {
    const b = document.getElementById('keySavedBadge');
    if (k && k.length > 0) {
        b.textContent = '✅ Guardada';
        b.classList.add('ok');
    } else {
        b.textContent = 'No guardada';
        b.classList.remove('ok');
    }
}

function autoGuardarKey() {
    saveStoredKey(document.getElementById('tdKey').value);
}

function guardarKeyManual() {
    const k = document.getElementById('tdKey').value.trim();
    const st = document.getElementById('saveStatus');
    if (!k) {
        st.style.color = '#fca5a5';
        st.textContent = '⚠️ Pega primero tu API Key de Twelve Data en el recuadro.';
        actualizarBadgeKey('');
        return;
    }
    const where = saveStoredKey(k);
    st.style.color = '#6ee7b7';
    st.textContent = `✅ Guardada correctamente (${where.join(', ') || 'memoria activa'}).`;
    setTimeout(() => (st.textContent = ''), 4000);
}

function toggleShowKey() {
    const inp = document.getElementById('tdKey');
    inp.type = inp.type === 'password' ? 'text' : 'password';
}

// --- INICIALIZACIÓN ---
window.addEventListener('DOMContentLoaded', () => {
    iniciarEspectro();

    const savedKey = readStoredKey();
    if (savedKey) {
        document.getElementById('tdKey').value = savedKey;
    }
    actualizarBadgeKey(savedKey);

    try {
        document.getElementById('parDivisa').value = localStorage.getItem('fx_pair') || 'USD/AUD';
        document.getElementById('temporalidad').value = localStorage.getItem('fx_tf') || '5min';
        document.getElementById('estrategia').value = localStorage.getItem('fx_strat') || 'institucional';
    } catch (e) {}

    actualizarBadgePar();
    iniciarRelojVela();

    if (savedKey) {
        analizarVelaEnFormacion(true);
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
    if (demoMode || readStoredKey()) {
        analizarVelaEnFormacion(true);
    }
}

function actualizarBadgePar() {
    const pair = document.getElementById('parDivisa').value;
    const tf = document.getElementById('temporalidad').value;
    document.getElementById('activePairBadge').textContent = `${pair} • ${tf}${demoMode ? ' (DEMO)' : ''}`;
}

function setLiveState(mode, text) {
    const dot = document.getElementById('liveDot');
    const lbl = document.getElementById('liveText');
    dot.className = 'dot';
    if (mode === 'active') dot.classList.add('active');
    if (mode === 'working') dot.classList.add('working');
    if (mode === 'error') dot.classList.add('error');
    lbl.textContent = text;
    document.getElementById('specMode').textContent = text;
}

// --- AUDIO CON ANALYSER NODE (Conectado al espectro visual) ---
function ensureAudio() {
    if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) {
            audioCtx = new AC();
            analyserNode = audioCtx.createAnalyser();
            analyserNode.fftSize = 128;
            analyserNode.connect(audioCtx.destination);
        }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
    }
    return audioCtx;
}

function playTone(freqs, duration = 0.16, type = 'triangle', force = false) {
    if (!audioUnlocked && !force) return;
    spectrumEnergy = 1.0;
    try {
        const ctx = ensureAudio();
        if (!ctx || !analyserNode) return;
        let t = ctx.currentTime;
        freqs.forEach(f => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(f, t);
            gain.gain.setValueAtTime(0.001, t);
            gain.gain.exponentialRampToValueAtTime(0.4, t + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
            osc.connect(gain);
            gain.connect(analyserNode);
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
    spectrumColor = '#10b981';
    playTone([523.25, 659.25, 783.99, 1046.5], 0.14, 'triangle', true);
    if (navigator.vibrate) navigator.vibrate([80, 40, 80]);
}

function sonidoCompra() {
    spectrumColor = '#10b981';
    playTone([523.25, 659.25, 783.99], 0.15, 'triangle');
    if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
}
function sonidoVenta() {
    spectrumColor = '#ef4444';
    playTone([440, 349.23, 293.66], 0.17, 'sawtooth');
    if (navigator.vibrate) navigator.vibrate([250]);
}
function sonidoMantener() {
    spectrumColor = '#f59e0b';
    playTone([392], 0.11, 'sine');
}

// --- MODO DEMO (Velas simuladas para probar espectro, audio y gráfico sin cuota) ---
function toggleModoDemo() {
    demoMode = !demoMode;
    const btn = document.getElementById('btnDemo');
    if (demoMode) {
        btn.classList.add('demo-on');
        btn.textContent = '🧪 Modo Demo (Velas Simuladas): ON';
        actualizarBadgePar();
        analizarVelaEnFormacion(true);
    } else {
        btn.classList.remove('demo-on');
        btn.textContent = '🧪 Modo Demo (Velas Simuladas): OFF';
        actualizarBadgePar();
    }
}

function generarVelasDemo(count = 65) {
    const out = [];
    let price = 1.5200;
    const now = Date.now();
    const stepMs = 5 * 60 * 1000;
    const drift = (Math.random() - 0.5) * 0.0012;
    for (let i = count; i > 0; i--) {
        const open = price;
        const delta = (Math.random() - 0.48) * 0.0022 + drift;
        const close = open + delta;
        const high = Math.max(open, close) + Math.random() * 0.0009;
        const low = Math.min(open, close) - Math.random() * 0.0009;
        const dt = new Date(now - i * stepMs).toISOString().replace('T', ' ').slice(0, 16);
        out.push({ time: dt, open, high, low, close });
        price = close;
    }
    return out;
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

// --- AUTO ESCANEO ---
function toggleAutoScan() {
    const btn = document.getElementById('btnAuto');
    if (autoTimer) {
        clearInterval(autoTimer);
        autoTimer = null;
        btn.classList.remove('auto-on');
        btn.textContent = '🔄 Auto (30s): OFF';
        setLiveState('', 'LISTO');
    } else {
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
            score += 20; razones.push('▲ Rechazo alcista (mecha inferior larga).');
        } else if (mechaSup > cuerpo * 1.6 && mechaSup / rango > 0.42) {
            score -= 20; razones.push('▼ Rechazo bajista (mecha superior larga).');
        }

        if (last.close > last.open && prev.close < prev.open && last.close > prev.open) {
            score += 20; razones.push('▲ Presión envolvente alcista.');
        } else if (last.close < last.open && prev.close > prev.open && last.close < prev.open) {
            score -= 20; razones.push('▼ Presión envolvente bajista.');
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

// --- GRÁFICO DE VELAS + EMAS ---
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

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
        const gy = (cssH / 4) * i;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(cssW, gy); ctx.stroke();
    }

    const step = (cssW - 24) / view.length;
    const bodyW = Math.max(4, step * 0.56);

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

        if (isLast) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x - bodyW / 2 - 2, Math.min(yO, yC) - 2, bodyW + 4, rectH + 4);
        }
    });

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    e9.forEach((v, i) => {
        const x = 12 + i * step + step / 2;
        if (i === 0) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
    });
    ctx.stroke();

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
async function analizarVelaEnFormacion(silencioso = false) {
    if (!silencioso && !audioUnlocked) {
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

    if (!demoMode && !tdKey) {
        document.getElementById('signalSub').textContent = 'Pega tu API Key abajo o activa Modo Demo.';
        document.getElementById('chartOverlay').classList.remove('hidden');
        document.getElementById('chartOverlayText').textContent = 'Falta API Key de Twelve Data (o activa Modo Demo).';
        return;
    }

    const btn = document.getElementById('btnForming');
    const spinner = document.getElementById('miniSpinner');
    btn.disabled = true;
    btn.textContent = '⏳ Analizando vela en formación...';
    spinner.classList.add('show');
    spectrumEnergy = 0.85;
    spectrumColor = '#38bdf8';
    setLiveState('working', 'TRABAJANDO...');

    try {
        let candles;
        if (demoMode) {
            candles = generarVelasDemo(65);
        } else {
            const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${tf}&outputsize=65&apikey=${encodeURIComponent(tdKey)}&_ts=${Date.now()}`;
            const res = await fetch(url);
            const data = await res.json();

            if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
                throw new Error(data.message || 'No se recibieron suficientes velas de Twelve Data.');
            }
            candles = [...data.values].reverse().map(v => ({
                time: v.datetime,
                open: parseFloat(v.open),
                high: parseFloat(v.high),
                low: parseFloat(v.low),
                close: parseFloat(v.close)
            }));
        }

        const evalRes = evaluarEstrategia(candles, estrategia);
        const { decision, absScore, razones, ema9Arr, ema21Arr, indicators } = evalRes;

        const box = document.getElementById('bigSignal');
        box.className = 'big-signal';
        if (decision === 'COMPRA') {
            box.classList.add('signal-buy');
            document.getElementById('signalIcon').textContent = '🟢';
            document.getElementById('signalLabel').textContent = 'COMPRA (BUY)';
            document.getElementById('signalSub').textContent = `Entrada próxima vela en ${pair} (${tf})${demoMode ? ' [DEMO]' : ''}`;
            sonidoCompra();
        } else if (decision === 'VENTA') {
            box.classList.add('signal-sell');
            document.getElementById('signalIcon').textContent = '🔴';
            document.getElementById('signalLabel').textContent = 'VENTA (SELL)';
            document.getElementById('signalSub').textContent = `Entrada próxima vela en ${pair} (${tf})${demoMode ? ' [DEMO]' : ''}`;
            sonidoVenta();
        } else {
            box.classList.add('signal-hold');
            document.getElementById('signalIcon').textContent = '🟡';
            document.getElementById('signalLabel').textContent = 'MANTENER / ESPERAR';
            document.getElementById('signalSub').textContent = `Sin ventaja clara aún (${pair})${demoMode ? ' [DEMO]' : ''}`;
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
            `Vela en formación: ${candles.at(-1).time}${demoMode ? ' (simulada)' : ''}
` + razones.join('
');

        const horaLocal = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('scanText').textContent = `Último análisis: ${horaLocal}`;
        document.getElementById('chartBadge').textContent = `${pair} • ${horaLocal}${demoMode ? ' • DEMO' : ''}`;

        dibujarVelas(candles, ema9Arr, ema21Arr);
        setLiveState('active', autoTimer ? 'VIGILANDO' : (demoMode ? 'DEMO ACTIVO' : 'EN LÍNEA'));
    } catch (err) {
        spectrumColor = '#ef4444';
        document.getElementById('bigSignal').className = 'big-signal signal-hold';
        document.getElementById('signalIcon').textContent = '⚠️';
        document.getElementById('signalLabel').textContent = 'ERROR DE API / RED';
        document.getElementById('signalSub').textContent = err.message;
        document.getElementById('chartOverlay').classList.remove('hidden');
        document.getElementById('chartOverlayText').textContent = 'Error Twelve Data: ' + err.message;
        setLiveState('error', 'ERROR');
    } finally {
        btn.disabled = false;
        btn.textContent = '🎯 Analizar Vela en Formación (Próxima Entrada)';
        spinner.classList.remove('show');
    }
}
