const STORAGE_KEY = 'fx_pulse_td_key_v5';
const PREF_PAIR = 'fx_pulse_pair_v5';
const PREF_TF = 'fx_pulse_tf_v5';

let audioCtx = null;
let analyser = null;
let autoTimer = null;
let clockTimer = null;
let specEnergy = 0.25;
let specColor = '#38bdf8';
let specPhase = 0;

// Service worker limpio v5
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js?v=5').then(r => r.update()).catch(() => {});
    });
}

// --- ALMACENAMIENTO ---
function saveKey(val) {
    const clean = (val || '').trim();
    try { localStorage.setItem(STORAGE_KEY, clean); } catch (e) {}
    try {
        const exp = new Date(Date.now() + 365 * 86400000).toUTCString();
        document.cookie = `${STORAGE_KEY}=${encodeURIComponent(clean)};expires=${exp};path=/;SameSite=Lax`;
    } catch (e) {}
}

function loadKey() {
    try {
        const v = localStorage.getItem(STORAGE_KEY);
        if (v) return v.trim();
    } catch (e) {}
    const m = document.cookie.match(new RegExp('(?:^|; )' + STORAGE_KEY + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]).trim() : '';
}

// --- AUDIO AUTOMÁTICO (se desbloquea en cualquier toque del usuario) ---
function unlockAudio() {
    try {
        if (!audioCtx) {
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return;
            audioCtx = new AC();
            analyser = audioCtx.createAnalyser();
            analyser.fftSize = 128;
            analyser.connect(audioCtx.destination);
        }
        if (audioCtx.state === 'suspended') {
            audioCtx.resume().catch(() => {});
        }
    } catch (e) {}
}

document.addEventListener('pointerdown', unlockAudio, { passive: true });
document.addEventListener('keydown', unlockAudio, { passive: true });

function playSignalSound(type) {
    unlockAudio();
    specEnergy = 1.0;
    try {
        if (!audioCtx || !analyser) return;
        const seq = type === 'COMPRA'
            ? [523.25, 659.25, 783.99]
            : type === 'VENTA'
                ? [440, 349.23, 293.66]
                : [392];
        const wave = type === 'VENTA' ? 'sawtooth' : 'triangle';
        let t = audioCtx.currentTime;
        seq.forEach(freq => {
            const osc = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            osc.type = wave;
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.001, t);
            g.gain.exponentialRampToValueAtTime(0.32, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
            osc.connect(g);
            g.connect(analyser);
            osc.start(t);
            osc.stop(t + 0.18);
            t += 0.13;
        });
    } catch (e) {}

    if (navigator.vibrate) {
        if (type === 'COMPRA') navigator.vibrate([100, 50, 100]);
        else if (type === 'VENTA') navigator.vibrate([220]);
    }
}

// --- ESPECTRO ANIMADO ---
function startSpectrum() {
    const canvas = document.getElementById('spectrum');
    const ctx = canvas.getContext('2d');
    const bars = 32;
    const bins = new Uint8Array(64);

    function frame() {
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(240, Math.floor(canvas.getBoundingClientRect().width || 480));
        const h = 44;
        if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        let hasLive = false;
        if (analyser) {
            analyser.getByteFrequencyData(bins);
            let sum = 0;
            for (let i = 0; i < bars; i++) sum += bins[i] || 0;
            hasLive = sum > 25;
        }

        specPhase += 0.08 + specEnergy * 0.12;
        specEnergy = Math.max(0.24, specEnergy * 0.96);

        const gap = 3;
        const bw = (w - gap * (bars + 1)) / bars;
        for (let i = 0; i < bars; i++) {
            let n;
            if (hasLive) {
                n = (bins[i] || 0) / 255;
            } else {
                const a = Math.sin(specPhase + i * 0.35) * 0.5 + 0.5;
                const b = Math.cos(specPhase * 0.65 - i * 0.25) * 0.5 + 0.5;
                n = (0.14 + 0.72 * a * b) * specEnergy;
            }
            const bh = Math.max(4, n * (h - 8));
            ctx.fillStyle = specColor;
            ctx.globalAlpha = 0.35 + n * 0.65;
            ctx.fillRect(gap + i * (bw + gap), h - bh - 4, bw, bh);
        }
        ctx.globalAlpha = 1;
        requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
}

// --- RELOJ DE VELA ---
function tfSeconds(tf) {
    return ({ '1min': 60, '5min': 300, '15min': 900, '30min': 1800, '1h': 3600, '4h': 14400 })[tf] || 300;
}

function startClock() {
    if (clockTimer) clearInterval(clockTimer);
    const update = () => {
        const tf = document.getElementById('tfSelect').value;
        const sec = tfSeconds(tf);
        const rem = sec - (Math.floor(Date.now() / 1000) % sec);
        const mm = String(Math.floor(rem / 60)).padStart(2, '0');
        const ss = String(rem % 60).padStart(2, '0');
        document.getElementById('candleTimer').textContent = `${mm}:${ss}`;
    };
    update();
    clockTimer = setInterval(update, 1000);
}

// --- ESTADO DE CONEXIÓN ---
function setConnection(state, text) {
    const ring = document.getElementById('statusRing');
    const sub = document.getElementById('connStatusText');
    const banner = document.getElementById('connBanner');
    ring.className = 'pulse-ring';
    banner.className = 'conn-banner';

    if (state === 'ok') {
        ring.classList.add('ok');
        banner.classList.add('ok');
        sub.textContent = 'Conectado a Twelve Data';
    } else if (state === 'work') {
        ring.classList.add('work');
        sub.textContent = 'Consultando mercado...';
    } else if (state === 'err') {
        ring.classList.add('err');
        banner.classList.add('err');
        sub.textContent = 'Sin conexión con Twelve Data';
    } else {
        sub.textContent = 'Sin conectar a Twelve Data';
    }
    banner.innerHTML = text;
}

// --- FETCH CON TIMEOUT (evita quedarse pegado "pensando") ---
async function fetchWithTimeout(url, ms = 12000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        return await res.json();
    } finally {
        clearTimeout(t);
    }
}

// --- INDICADORES ---
function ema(values, period) {
    const k = 2 / (period + 1);
    const out = [values[0]];
    for (let i = 1; i < values.length; i++) {
        out.push(values[i] * k + out[i - 1] * (1 - k));
    }
    return out;
}

function rsi(closes, period = 14) {
    if (closes.length <= period) return 50;
    let g = 0, l = 0;
    for (let i = 1; i <= period; i++) {
        const d = closes[i] - closes[i - 1];
        if (d >= 0) g += d; else l -= d;
    }
    let avgG = g / period, avgL = l / period;
    for (let i = period + 1; i < closes.length; i++) {
        const d = closes[i] - closes[i - 1];
        avgG = (avgG * (period - 1) + (d > 0 ? d : 0)) / period;
        avgL = (avgL * (period - 1) + (d < 0 ? -d : 0)) / period;
    }
    return avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
}

function macd(closes) {
    const e12 = ema(closes, 12);
    const e26 = ema(closes, 26);
    const line = e12.map((v, i) => v - e26[i]);
    const sig = ema(line, 9);
    const i = closes.length - 1;
    return { hist: line[i] - sig[i], prev: line[i - 1] - sig[i - 1] };
}

function bollinger(closes, period = 20) {
    const s = closes.slice(-period);
    const mean = s.reduce((a, b) => a + b, 0) / s.length;
    const variance = s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length;
    const sd = Math.sqrt(variance);
    return { upper: mean + 2 * sd, mid: mean, lower: mean - 2 * sd };
}

function evaluateCandles(candles) {
    const closes = candles.map(c => c.close);
    const last = candles[candles.length - 1];
    const prev = candles[candles.length - 2];

    const e9 = ema(closes, 9);
    const e21 = ema(closes, 21);
    const e50 = ema(closes, 50);

    const ema9 = e9.at(-1), ema21 = e21.at(-1), ema50 = e50.at(-1);
    const r = rsi(closes, 14);
    const m = macd(closes);
    const bb = bollinger(closes, 20);

    let score = 0;
    const reasons = [];

    const bullTrend = ema9 > ema21 && ema21 > ema50;
    const bearTrend = ema9 < ema21 && ema21 < ema50;

    if (bullTrend) { score += 30; reasons.push('Tendencia alcista alineada (EMA 9 > 21 > 50).'); }
    else if (bearTrend) { score -= 30; reasons.push('Tendencia bajista alineada (EMA 9 < 21 < 50).'); }
    else { reasons.push('EMAs cruzadas / zona lateral.'); }

    if (m.hist > 0 && m.hist > m.prev) { score += 20; reasons.push('MACD alcista ganando fuerza.'); }
    else if (m.hist < 0 && m.hist < m.prev) { score -= 20; reasons.push('MACD bajista ganando fuerza.'); }

    if (r <= 32) { score += 25; reasons.push(`RSI en sobreventa (${r.toFixed(1)}).`); }
    else if (r >= 68) { score -= 25; reasons.push(`RSI en sobrecompra (${r.toFixed(1)}).`); }
    else { reasons.push(`RSI neutral (${r.toFixed(1)}).`); }

    if (last.close <= bb.lower) { score += 20; reasons.push('Precio tocando banda inferior de Bollinger.'); }
    else if (last.close >= bb.upper) { score -= 20; reasons.push('Precio tocando banda superior de Bollinger.'); }

    const body = Math.abs(last.close - last.open);
    const range = Math.max(last.high - last.low, 1e-9);
    const lowerWick = Math.min(last.open, last.close) - last.low;
    const upperWick = last.high - Math.max(last.open, last.close);

    if (lowerWick > body * 1.5 && lowerWick / range > 0.4) {
        score += 15; reasons.push('Rechazo alcista (mecha inferior marcada).');
    } else if (upperWick > body * 1.5 && upperWick / range > 0.4) {
        score -= 15; reasons.push('Rechazo bajista (mecha superior marcada).');
    }

    if (last.close > last.open && prev.close < prev.open && last.close > prev.open) {
        score += 15; reasons.push('Presión envolvente alcista.');
    } else if (last.close < last.open && prev.close > prev.open && last.close < prev.open) {
        score -= 15; reasons.push('Presión envolvente bajista.');
    }

    let signal = 'ESPERAR';
    if (score >= 30) signal = 'COMPRA';
    else if (score <= -30) signal = 'VENTA';

    const bbPct = ((last.close - bb.lower) / (bb.upper - bb.lower || 1e-9)) * 100;

    return {
        signal,
        confidence: Math.min(100, Math.abs(score)),
        reasons,
        e9, e21,
        stats: {
            trend: bullTrend ? 'Alcista ▲' : bearTrend ? 'Bajista ▼' : 'Lateral •',
            rsi: r.toFixed(1),
            macd: m.hist.toFixed(5),
            bb: `${bbPct.toFixed(0)}%`,
            price: last.close.toFixed(5),
            time: last.time
        }
    };
}

// --- GRÁFICO DE VELAS ---
function drawCandles(candles, e9, e21) {
    const canvas = document.getElementById('candleCanvas');
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(260, Math.floor(canvas.getBoundingClientRect().width || 480));
    const h = 210;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const view = candles.slice(-28);
    const l9 = e9.slice(-28);
    const l21 = e21.slice(-28);

    const maxP = Math.max(...view.map(c => c.high), ...l9, ...l21);
    const minP = Math.min(...view.map(c => c.low), ...l9, ...l21);
    const pad = (maxP - minP) * 0.1 || 0.0001;
    const top = maxP + pad, bot = minP - pad;
    const y = p => h - ((p - bot) / (top - bot)) * (h - 24) - 12;

    ctx.strokeStyle = 'rgba(148,163,184,0.12)';
    ctx.lineWidth = 1;
    for (let i = 1; i <= 3; i++) {
        const gy = (h / 4) * i;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
    }

    const step = (w - 18) / view.length;
    const bw = Math.max(4, step * 0.56);

    view.forEach((c, i) => {
        const x = 9 + i * step + step / 2;
        const bull = c.close >= c.open;
        const color = bull ? '#10b981' : '#ef4444';
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.4;

        ctx.beginPath();
        ctx.moveTo(x, y(c.high));
        ctx.lineTo(x, y(c.low));
        ctx.stroke();

        const yO = y(c.open), yC = y(c.close);
        ctx.fillRect(x - bw / 2, Math.min(yO, yC), bw, Math.max(2, Math.abs(yC - yO)));

        if (i === view.length - 1) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(x - bw / 2 - 2, Math.min(yO, yC) - 2, bw + 4, Math.max(2, Math.abs(yC - yO)) + 4);
        }
    });

    const drawLine = (arr, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        arr.forEach((v, i) => {
            const x = 9 + i * step + step / 2;
            if (i === 0) ctx.moveTo(x, y(v)); else ctx.lineTo(x, y(v));
        });
        ctx.stroke();
    };
    drawLine(l9, '#38bdf8');
    drawLine(l21, '#f59e0b');

    document.getElementById('chartEmpty').classList.add('hide');
}

// --- CONECTAR Y ANALIZAR ---
async function analyzeNow(keyOverride) {
    const key = (keyOverride !== undefined ? keyOverride : document.getElementById('apiKeyInput').value).trim();
    const pair = document.getElementById('pairSelect').value;
    const tf = document.getElementById('tfSelect').value;

    document.getElementById('heroPair').textContent = pair;
    document.getElementById('heroTf').textContent = tf;

    if (!key) {
        setConnection('err', 'Falta tu API Key de Twelve Data.');
        return;
    }

    const btn = document.getElementById('btnAnalyze');
    const sp = document.getElementById('btnSpinner');
    const bt = document.getElementById('btnAnalyzeText');
    btn.disabled = true;
    sp.classList.add('show');
    bt.textContent = 'Analizando...';
    specEnergy = 0.85;
    specColor = '#38bdf8';
    setConnection('work', 'Consultando velas en Twelve Data...');

    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${encodeURIComponent(tf)}&outputsize=60&apikey=${encodeURIComponent(key)}&_ts=${Date.now()}`;
        const data = await fetchWithTimeout(url, 12000);

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 25) {
            throw new Error(data.message || 'Twelve Data no devolvió velas válidas.');
        }

        saveKey(key);
        const candles = [...data.values].reverse().map(v => ({
            time: v.datetime,
            open: parseFloat(v.open),
            high: parseFloat(v.high),
            low: parseFloat(v.low),
            close: parseFloat(v.close)
        }));

        const res = evaluateCandles(candles);
        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero';

        if (res.signal === 'COMPRA') {
            hero.classList.add('state-buy');
            specColor = '#10b981';
            document.getElementById('heroAction').textContent = 'COMPRAR';
            document.getElementById('heroDetail').textContent = `Señal alcista en ${pair} (${tf}) • Próxima vela`;
        } else if (res.signal === 'VENTA') {
            hero.classList.add('state-sell');
            specColor = '#ef4444';
            document.getElementById('heroAction').textContent = 'VENDER';
            document.getElementById('heroDetail').textContent = `Señal bajista en ${pair} (${tf}) • Próxima vela`;
        } else {
            hero.classList.add('state-wait');
            specColor = '#f59e0b';
            document.getElementById('heroAction').textContent = 'ESPERAR';
            document.getElementById('heroDetail').textContent = `Sin confluencia clara en ${pair} (${tf})`;
        }

        playSignalSound(res.signal);

        document.getElementById('heroPrice').textContent = res.stats.price;
        document.getElementById('heroScore').textContent = `${res.confidence}%`;
        document.getElementById('heroBar').style.width = `${res.confidence}%`;

        document.getElementById('stTrend').textContent = res.stats.trend;
        document.getElementById('stRsi').textContent = res.stats.rsi;
        document.getElementById('stMacd').textContent = res.stats.macd;
        document.getElementById('stBb').textContent = res.stats.bb;

        const list = document.getElementById('reasonList');
        list.innerHTML = res.reasons.map(r => `<li>${r}</li>`).join('');

        drawCandles(candles, res.e9, res.e21);

        const nowStr = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('lastUpdate').textContent = `Actualizado ${nowStr}`;
        setConnection('ok', `✅ Conectado a Twelve Data • Última vela: ${res.stats.time}`);
    } catch (err) {
        specColor = '#ef4444';
        const msg = err.name === 'AbortError'
            ? 'Tiempo de espera agotado (revisa tu conexión a internet).'
            : err.message;
        setConnection('err', `❌ No se pudo conectar: ${msg}`);
        document.getElementById('chartEmpty').classList.remove('hide');
        document.getElementById('chartEmpty').textContent = `Error: ${msg}`;
    } finally {
        btn.disabled = false;
        sp.classList.remove('show');
        bt.textContent = 'Analizar vela actual';
    }
}

// --- EVENTOS ---
window.addEventListener('DOMContentLoaded', () => {
    startSpectrum();

    const savedPair = (() => { try { return localStorage.getItem(PREF_PAIR); } catch (e) { return null; } })();
    const savedTf = (() => { try { return localStorage.getItem(PREF_TF); } catch (e) { return null; } })();
    if (savedPair) document.getElementById('pairSelect').value = savedPair;
    if (savedTf) document.getElementById('tfSelect').value = savedTf;

    document.getElementById('heroPair').textContent = document.getElementById('pairSelect').value;
    document.getElementById('heroTf').textContent = document.getElementById('tfSelect').value;
    startClock();

    const stored = loadKey();
    if (stored) {
        document.getElementById('apiKeyInput').value = stored;
        analyzeNow(stored);
    }

    document.getElementById('btnConnect').addEventListener('click', () => {
        const k = document.getElementById('apiKeyInput').value.trim();
        saveKey(k);
        analyzeNow(k);
    });

    document.getElementById('btnToggleKey').addEventListener('click', () => {
        const inp = document.getElementById('apiKeyInput');
        inp.type = inp.type === 'password' ? 'text' : 'password';
    });

    document.getElementById('btnAnalyze').addEventListener('click', () => analyzeNow());

    document.getElementById('pairSelect').addEventListener('change', (e) => {
        try { localStorage.setItem(PREF_PAIR, e.target.value); } catch (err) {}
        if (loadKey()) analyzeNow();
    });

    document.getElementById('tfSelect').addEventListener('change', (e) => {
        try { localStorage.setItem(PREF_TF, e.target.value); } catch (err) {}
        startClock();
        if (loadKey()) analyzeNow();
    });

    document.getElementById('btnAuto').addEventListener('click', () => {
        const btn = document.getElementById('btnAuto');
        if (autoTimer) {
            clearInterval(autoTimer);
            autoTimer = null;
            btn.classList.remove('on');
            btn.textContent = 'Auto cada 30s: OFF';
        } else {
            autoTimer = setInterval(() => {
                if (loadKey()) analyzeNow();
            }, 30000);
            btn.classList.add('on');
            btn.textContent = 'Auto cada 30s: ON';
            if (loadKey()) analyzeNow();
        }
    });
});
