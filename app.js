const STORAGE_KEY = 'fx_pulse_td_key_v6';
const PREF_PAIR = 'fx_pulse_pair_v6';
const PREF_TF = 'fx_pulse_tf_v6';
const TRADES_KEY = 'fx_pulse_trades_v6';

let audioCtx = null;
let analyser = null;
let autoTimer = null;
let clockTimer = null;
let deferredInstallPrompt = null;
let specEnergy = 0.25;
let specColor = '#38bdf8';
let specPhase = 0;

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('sw.js?v=6.1').then(r => r.update()).catch(() => {});
    });
}

// --- CAPTURAR EVENTO DE INSTALACIÓN ANDROID (PWA) ---
window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    const st = document.getElementById('installStatus');
    if (st) st.textContent = 'Lista para instalar en este dispositivo';
});

window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    const st = document.getElementById('installStatus');
    const btn = document.getElementById('btnInstallApp');
    if (st) st.textContent = 'App ya instalada';
    if (btn) { btn.textContent = '✓ Instalada'; btn.disabled = true; }
});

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

function loadTrades() {
    try {
        const raw = localStorage.getItem(TRADES_KEY);
        return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
}

function saveTrades(list) {
    try { localStorage.setItem(TRADES_KEY, JSON.stringify(list.slice(0, 100))); } catch (e) {}
}

// --- DETECCIÓN DE MERCADO REAL CERRADO / SOLO OTC ---
function checkMarketStatus() {
    const now = new Date();
    const dayUTC = now.getUTCDay();
    const hourUTC = now.getUTCHours();

    const isClosed =
        dayUTC === 6 ||
        (dayUTC === 5 && hourUTC >= 22) ||
        (dayUTC === 0 && hourUTC < 22);

    const alertBox = document.getElementById('marketAlert');
    const alertTitle = document.getElementById('marketAlertTitle');
    const alertSub = document.getElementById('marketAlertSub');

    if (isClosed) {
        alertBox.hidden = false;
        alertTitle.textContent = '⛔ ACTIVO REAL CERRADO — SOLO OTC DEL BRÓKER';
        alertSub.innerHTML =
            'El mercado Forex interbancario está cerrado (fin de semana). Solo opera el <strong>OTC del bróker</strong>, cuyas cotizaciones no coinciden con Twelve Data.';
    } else {
        alertBox.hidden = true;
    }
    return isClosed;
}

// --- AUDIO AUTOMÁTICO ---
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
        if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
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

// --- ESPECTRO ---
function startSpectrum() {
    const canvas = document.getElementById('spectrum');
    const ctx = canvas.getContext('2d');
    const bars = 32;
    const bins = new Uint8Array(64);

    function frame() {
        const dpr = window.devicePixelRatio || 1;
        const w = Math.max(240, Math.floor(canvas.getBoundingClientRect().width || 480));
        const h = 40;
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
            const n = hasLive
                ? (bins[i] || 0) / 255
                : (0.14 + 0.72 * (Math.sin(specPhase + i * 0.35) * 0.5 + 0.5) * (Math.cos(specPhase * 0.65 - i * 0.25) * 0.5 + 0.5)) * specEnergy;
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

// --- RELOJ ---
function tfSeconds(tf) {
    return ({ '1min': 60, '5min': 300, '15min': 900, '30min': 1800, '1h': 3600, '4h': 14400 })[tf] || 300;
}

function startClock() {
    if (clockTimer) clearInterval(clockTimer);
    const update = () => {
        checkMarketStatus();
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

// --- CONEXIÓN ---
function setConnection(state, text) {
    const ring = document.getElementById('statusRing');
    const sub = document.getElementById('connStatusText');
    const banner = document.getElementById('connBanner');
    ring.className = 'pulse-ring';
    banner.className = 'conn-banner';

    if (state === 'ok') { ring.classList.add('ok'); banner.classList.add('ok'); sub.textContent = 'Conectado a Twelve Data'; }
    else if (state === 'work') { ring.classList.add('work'); sub.textContent = 'Consultando mercado...'; }
    else if (state === 'err') { ring.classList.add('err'); banner.classList.add('err'); sub.textContent = 'Sin conexión con Twelve Data'; }
    else { sub.textContent = 'Sin conectar a Twelve Data'; }
    banner.innerHTML = text;
}

async function fetchWithTimeout(url, ms = 12000) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), ms);
    try {
        const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store' });
        return await res.json();
    } finally { clearTimeout(t); }
}

// --- INDICADORES PROFESIONALES ---
function ema(values, period) {
    const k = 2 / (period + 1);
    const out = [values[0]];
    for (let i = 1; i < values.length; i++) out.push(values[i] * k + out[i - 1] * (1 - k));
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
    const sd = Math.sqrt(s.reduce((a, b) => a + (b - mean) ** 2, 0) / s.length);
    return { upper: mean + 2 * sd, mid: mean, lower: mean - 2 * sd };
}

function stochastic(candles, period = 14) {
    const slice = candles.slice(-period);
    const high = Math.max(...slice.map(c => c.high));
    const low = Math.min(...slice.map(c => c.low));
    const close = slice[slice.length - 1].close;
    return ((close - low) / (high - low || 1e-9)) * 100;
}

function adx(candles, period = 14) {
    if (candles.length < period + 2) return { value: 20, plusDI: 0, minusDI: 0 };
    let plusDM = 0, minusDM = 0, trSum = 0;
    for (let i = candles.length - period; i < candles.length; i++) {
        const cur = candles[i], prev = candles[i - 1];
        const upMove = cur.high - prev.high;
        const downMove = prev.low - cur.low;
        if (upMove > downMove && upMove > 0) plusDM += upMove;
        if (downMove > upMove && downMove > 0) minusDM += downMove;
        trSum += Math.max(cur.high - cur.low, Math.abs(cur.high - prev.close), Math.abs(cur.low - prev.close));
    }
    const plusDI = (plusDM / (trSum || 1e-9)) * 100;
    const minusDI = (minusDM / (trSum || 1e-9)) * 100;
    const dx = (Math.abs(plusDI - minusDI) / (plusDI + minusDI || 1e-9)) * 100;
    return { value: dx, plusDI, minusDI };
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
    const stochK = stochastic(candles, 14);
    const adxData = adx(candles, 14);

    let score = 0;
    const reasons = [];

    const bullTrend = ema9 > ema21 && ema21 > ema50;
    const bearTrend = ema9 < ema21 && ema21 < ema50;
    const strongTrend = adxData.value >= 25;

    if (bullTrend) {
        score += strongTrend ? 32 : 20;
        reasons.push(`Tendencia alcista (EMA 9 > 21 > 50)${strongTrend ? ' con ADX fuerte.' : '.'}`);
    } else if (bearTrend) {
        score -= strongTrend ? 32 : 20;
        reasons.push(`Tendencia bajista (EMA 9 < 21 < 50)${strongTrend ? ' con ADX fuerte.' : '.'}`);
    } else {
        reasons.push('EMAs mixtas / mercado en rango.');
    }

    if (m.hist > 0 && m.hist > m.prev) { score += 18; reasons.push('MACD alcista acelerando.'); }
    else if (m.hist < 0 && m.hist < m.prev) { score -= 18; reasons.push('MACD bajista acelerando.'); }

    if (r <= 30 && stochK <= 25) { score += 26; reasons.push(`Confluencia de sobreventa: RSI ${r.toFixed(1)} y Estocástico ${stochK.toFixed(0)}.`); }
    else if (r >= 70 && stochK >= 75) { score -= 26; reasons.push(`Confluencia de sobrecompra: RSI ${r.toFixed(1)} y Estocástico ${stochK.toFixed(0)}.`); }
    else { reasons.push(`RSI ${r.toFixed(1)} | Estocástico ${stochK.toFixed(0)}.`); }

    const bbPct = ((last.close - bb.lower) / (bb.upper - bb.lower || 1e-9)) * 100;
    if (bbPct <= 5) { score += 16; reasons.push('Precio en extremo inferior de Bollinger (rebote probable).'); }
    else if (bbPct >= 95) { score -= 16; reasons.push('Precio en extremo superior de Bollinger (retroceso probable).'); }

    const body = Math.abs(last.close - last.open);
    const range = Math.max(last.high - last.low, 1e-9);
    const lowerWick = Math.min(last.open, last.close) - last.low;
    const upperWick = last.high - Math.max(last.open, last.close);

    if (lowerWick > body * 1.5 && lowerWick / range > 0.4) {
        score += 15; reasons.push('Rechazo comprador en la mecha inferior.');
    } else if (upperWick > body * 1.5 && upperWick / range > 0.4) {
        score -= 15; reasons.push('Rechazo vendedor en la mecha superior.');
    }

    if (last.close > last.open && prev.close < prev.open && last.close > prev.open) {
        score += 15; reasons.push('Envolvente alcista.');
    } else if (last.close < last.open && prev.close > prev.open && last.close < prev.open) {
        score -= 15; reasons.push('Envolvente bajista.');
    }

    let signal = 'ESPERAR';
    if (score >= 38) signal = 'COMPRA';
    else if (score <= -38) signal = 'VENTA';

    return {
        signal,
        confidence: Math.min(100, Math.abs(score)),
        reasons,
        e9, e21,
        stats: {
            trend: bullTrend ? 'Alcista ▲' : bearTrend ? 'Bajista ▼' : 'Lateral •',
            adx: `${adxData.value.toFixed(1)}${strongTrend ? ' ★' : ''}`,
            rsi: r.toFixed(1),
            stoch: stochK.toFixed(0),
            macd: m.hist.toFixed(5),
            bb: `${bbPct.toFixed(0)}%`,
            price: last.close.toFixed(5),
            time: last.time
        }
    };
}

// --- AUTO-EVALUACIÓN DE ACIERTOS Y FALLOS (CORREGIDO) ---
function evaluatePendingTrades(pair, tf, candles) {
    const trades = loadTrades();
    let changed = false;
    const lastCandle = candles[candles.length - 1];

    trades.forEach(t => {
        if (t.status !== 'PENDIENTE') return;
        if (t.pair !== pair || t.tf !== tf) return;

        const idx = candles.findIndex(c => c.time === t.candleTime);
        if (idx !== -1 && idx < candles.length - 1) {
            const evalCandle = candles[idx + 1];
            const entry = t.entryPrice;
            const exit = evalCandle.close;
            const isWin = t.signal === 'COMPRA' ? exit > entry : exit < entry;
            t.exitPrice = exit;
            t.status = isWin ? 'ACIERTO' : 'FALLO';
            changed = true;
        } else if (t.candleTime !== lastCandle.time && lastCandle.time > t.candleTime) {
            const isWin = t.signal === 'COMPRA' ? lastCandle.close > t.entryPrice : lastCandle.close < t.entryPrice;
            t.exitPrice = lastCandle.close;
            t.status = isWin ? 'ACIERTO' : 'FALLO';
            changed = true;
        }
    });

    if (changed) saveTrades(trades);
}

function recordSignal(pair, tf, signal, entryPrice, candleTime, confidence, isClosed) {
    if (signal !== 'COMPRA' && signal !== 'VENTA') return;
    const trades = loadTrades();
    // Evitar duplicar la misma señal para la misma vela
    if (trades.some(t => t.pair === pair && t.tf === tf && t.candleTime === candleTime)) return;

    trades.unshift({
        id: Date.now(),
        pair,
        tf,
        signal,
        entryPrice: parseFloat(entryPrice),
        exitPrice: null,
        candleTime,
        confidence,
        isClosed: !!isClosed,
        status: 'PENDIENTE'
    });
    saveTrades(trades);
}

function renderPerformance() {
    const trades = loadTrades();
    const wins = trades.filter(t => t.status === 'ACIERTO').length;
    const losses = trades.filter(t => t.status === 'FALLO').length;
    const pending = trades.filter(t => t.status === 'PENDIENTE').length;
    const decided = wins + losses;

    const winPct = decided ? (wins / decided) * 100 : 0;
    const lossPct = decided ? (losses / decided) * 100 : 0;

    document.getElementById('pfWins').textContent = wins;
    document.getElementById('pfWinPct').textContent = `${winPct.toFixed(1)}%`;
    document.getElementById('pfLosses').textContent = losses;
    document.getElementById('pfLossPct').textContent = `${lossPct.toFixed(1)}%`;
    document.getElementById('pfPending').textContent = pending;
    document.getElementById('pfTotal').textContent = `Total: ${trades.length}`;
    document.getElementById('winrateBar').style.width = `${winPct}%`;

    const histCount = document.getElementById('histCount');
    const histList = document.getElementById('histList');
    histCount.textContent = `${trades.length} registro${trades.length === 1 ? '' : 's'}`;

    if (trades.length === 0) {
        histList.innerHTML = '<div class="hist-empty">Aún no hay operaciones registradas.</div>';
        return;
    }

    histList.innerHTML = trades.slice(0, 15).map(t => {
        const badgeCls = t.status === 'ACIERTO' ? 'hb-win' : t.status === 'FALLO' ? 'hb-loss' : 'hb-pend';
        const badgeTxt = t.status === 'ACIERTO' ? '✓ ACIERTO' : t.status === 'FALLO' ? '✗ FALLO' : '⏳ PENDIENTE';
        const exitTxt = t.exitPrice !== null ? ` → ${t.exitPrice.toFixed(5)}` : '';
        const tag = t.isClosed ? ' [CERRADO]' : '';
        return `
            <div class="hist-item">
                <div class="hist-left">
                    <span class="hist-pair">${t.signal} • ${t.pair} (${t.tf})${tag}</span>
                    <span class="hist-meta">${t.candleTime} | ${t.entryPrice.toFixed(5)}${exitTxt}</span>
                </div>
                <span class="hist-badge ${badgeCls}">${badgeTxt}</span>
            </div>
        `;
    }).join('');
}

// --- GRÁFICO ---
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
        ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.moveTo(x, y(c.high)); ctx.lineTo(x, y(c.low)); ctx.stroke();
        const yO = y(c.open), yC = y(c.close);
        ctx.fillRect(x - bw / 2, Math.min(yO, yC), bw, Math.max(2, Math.abs(yC - yO)));
        if (i === view.length - 1) {
            ctx.strokeStyle = '#38bdf8'; ctx.lineWidth = 1.5;
            ctx.strokeRect(x - bw / 2 - 2, Math.min(yO, yC) - 2, bw + 4, Math.max(2, Math.abs(yC - yO)) + 4);
        }
    });

    const drawLine = (arr, col) => {
        ctx.strokeStyle = col; ctx.lineWidth = 1.5; ctx.beginPath();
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

// --- ANALIZAR ---
async function analyzeNow(keyOverride) {
    const key = (keyOverride !== undefined ? keyOverride : document.getElementById('apiKeyInput').value).trim();
    const pair = document.getElementById('pairSelect').value;
    const tf = document.getElementById('tfSelect').value;

    document.getElementById('heroPair').textContent = pair;
    document.getElementById('heroTf').textContent = tf;

    const isClosed = checkMarketStatus();

    if (!key) {
        setConnection('err', 'Falta tu API Key de Twelve Data.');
        return;
    }

    const btn = document.getElementById('btnAnalyze');
    const sp = document.getElementById('btnSpinner');
    const bt = document.getElementById('btnAnalyzeText');
    btn.disabled = true; sp.classList.add('show'); bt.textContent = 'Analizando...';
    specEnergy = 0.85; specColor = '#38bdf8';
    setConnection('work', 'Consultando velas en Twelve Data...');

    try {
        const url = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(pair)}&interval=${encodeURIComponent(tf)}&outputsize=65&apikey=${encodeURIComponent(key)}&_ts=${Date.now()}`;
        const data = await fetchWithTimeout(url, 12000);

        if (data.status === 'error' || !Array.isArray(data.values) || data.values.length < 30) {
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

        // Evaluar primero las señales pendientes anteriores con las nuevas velas
        evaluatePendingTrades(pair, tf, candles);

        const res = evaluateCandles(candles);

        // Registrar siempre la señal de COMPRAR / VENDER (incluso en fin de semana para que el contador funcione al probar)
        recordSignal(pair, tf, res.signal, res.stats.price, res.stats.time, res.confidence, isClosed);
        renderPerformance();

        const hero = document.getElementById('signalHero');
        hero.className = 'signal-hero';

        if (res.signal === 'COMPRA') {
            hero.classList.add('state-buy');
            specColor = '#10b981';
            document.getElementById('heroAction').textContent = 'COMPRAR';
            document.getElementById('heroDetail').textContent = isClosed
                ? `Última lectura alcista (Mercado real cerrado • solo OTC)`
                : `Señal alcista en ${pair} (${tf}) • Próxima vela`;
        } else if (res.signal === 'VENTA') {
            hero.classList.add('state-sell');
            specColor = '#ef4444';
            document.getElementById('heroAction').textContent = 'VENDER';
            document.getElementById('heroDetail').textContent = isClosed
                ? `Última lectura bajista (Mercado real cerrado • solo OTC)`
                : `Señal bajista en ${pair} (${tf}) • Próxima vela`;
        } else {
            hero.classList.add('state-wait');
            specColor = '#f59e0b';
            document.getElementById('heroAction').textContent = 'ESPERAR';
            document.getElementById('heroDetail').textContent = isClosed
                ? `Mercado real cerrado • solo OTC del bróker`
                : `Sin confluencia suficiente en ${pair} (${tf})`;
        }

        playSignalSound(res.signal);

        document.getElementById('heroPrice').textContent = res.stats.price;
        document.getElementById('heroScore').textContent = `${res.confidence}%`;
        document.getElementById('heroBar').style.width = `${res.confidence}%`;

        document.getElementById('stTrend').textContent = res.stats.trend;
        document.getElementById('stAdx').textContent = res.stats.adx;
        document.getElementById('stRsi').textContent = res.stats.rsi;
        document.getElementById('stStoch').textContent = res.stats.stoch;
        document.getElementById('stMacd').textContent = res.stats.macd;
        document.getElementById('stBb').textContent = res.stats.bb;

        document.getElementById('reasonList').innerHTML = res.reasons.map(r => `<li>${r}</li>`).join('');
        drawCandles(candles, res.e9, res.e21);

        const nowStr = new Date().toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        document.getElementById('lastUpdate').textContent = `Actualizado ${nowStr}`;
        setConnection('ok', `✅ Conectado a Twelve Data • Última vela: ${res.stats.time}`);
    } catch (err) {
        specColor = '#ef4444';
        const msg = err.name === 'AbortError'
            ? 'Tiempo de espera agotado (revisa tu internet).'
            : err.message;
        setConnection('err', `❌ No se pudo conectar: ${msg}`);
        document.getElementById('chartEmpty').classList.remove('hide');
        document.getElementById('chartEmpty').textContent = `Error: ${msg}`;
    } finally {
        btn.disabled = false; sp.classList.remove('show'); bt.textContent = 'Analizar vela actual';
    }
}

// --- EVENTOS ---
window.addEventListener('DOMContentLoaded', () => {
    startSpectrum();
    renderPerformance();
    checkMarketStatus();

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

    document.getElementById('btnResetStats').addEventListener('click', () => {
        saveTrades([]);
        renderPerformance();
    });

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
            autoTimer = setInterval(() => { if (loadKey()) analyzeNow(); }, 30000);
            btn.classList.add('on');
            btn.textContent = 'Auto cada 30s: ON';
            if (loadKey()) analyzeNow();
        }
    });

    document.getElementById('btnInstallApp').addEventListener('click', async () => {
        const tip = document.getElementById('installTip');
        if (deferredInstallPrompt) {
            deferredInstallPrompt.prompt();
            const choice = await deferredInstallPrompt.userChoice;
            if (choice.outcome === 'accepted') {
                deferredInstallPrompt = null;
            }
        } else {
            tip.hidden = false;
        }
    });
});
