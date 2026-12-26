const ESTRATEGIAS_DESC = {
    tendencia: "Prioriza operar a favor de EMA7 vs EMA20 y RSI(14). Si las EMAs se cruzan sin momentum, responde MANTENER.",
    reversion: "Busca agotamiento en extremos de RSI(14) (<30 o >70) y rechazos cerca de máximos/mínimos recientes de 20 velas.",
    ruptura: "Solo sugiere COMPRAR o VENDER si el cierre reciente supera o pierde el rango de las últimas 10-20 velas con cuerpo sólido.",
    price_action: "Evalúa proporción cuerpo/mechas, velas envolventes y cierres consecutivos en las últimas 3 velas."
};

window.onload = () => {
    document.getElementById('tdKey').value = localStorage.getItem('td_api_key') || '';
    document.getElementById('openaiKey').value = localStorage.getItem('openai_api_key') || '';
    document.getElementById('openaiModel').value = localStorage.getItem('openai_model') || 'gpt-4.1-mini';
};

function guardarConfig() {
    localStorage.setItem('td_api_key', document.getElementById('tdKey').value.trim());
    localStorage.setItem('openai_api_key', document.getElementById('openaiKey').value.trim());
    localStorage.setItem('openai_model', document.getElementById('openaiModel').value.trim() || 'gpt-4.1-mini');
    const st = document.getElementById('saveStatus');
    st.textContent = "✅ Configuración guardada en este navegador.";
    setTimeout(() => (st.textContent = ""), 3000);
}

function calcularEMA(valores, periodo) {
    const k = 2 / (periodo + 1);
    let ema = valores[0];
    for (let i = 1; i < valores.length; i++) {
        ema = valores[i] * k + ema * (1 - k);
    }
    return ema;
}

function calcularRSI(closes, periodo = 14) {
    if (closes.length <= periodo) return null;
    let gains = 0, losses = 0;
    for (let i = 1; i <= periodo; i++) {
        const diff = closes[i] - closes[i - 1];
        if (diff >= 0) gains += diff; else losses -= diff;
    }
    let avgGain = gains / periodo;
    let avgLoss = losses / periodo;
    for (let i = periodo + 1; i < closes.length; i++) {
        const diff = closes[i] - closes[i - 1];
        const g = diff > 0 ? diff : 0;
        const l = diff < 0 ? -diff : 0;
        avgGain = (avgGain * (periodo - 1) + g) / periodo;
        avgLoss = (avgLoss * (periodo - 1) + l) / periodo;
    }
    if (avgLoss === 0) return 100;
    const rs = avgGain / avgLoss;
    return 100 - (100 / (1 + rs));
}

function setBadge(senal) {
    const badge = document.getElementById('senalBadge');
    badge.className = 'badge';
    if (senal === 'COMPRAR') {
        badge.classList.add('badge-buy');
        badge.textContent = '🟢 COMPRAR (Demo)';
    } else if (senal === 'VENDER') {
        badge.classList.add('badge-sell');
        badge.textContent = '🔴 VENDER (Demo)';
    } else {
        badge.classList.add('badge-hold');
        badge.textContent = '🟡 MANTENER / ESPERAR';
    }
}

async function analizarMercado() {
    const tdKey = localStorage.getItem('td_api_key');
    const openaiKey = localStorage.getItem('openai_api_key');
    const model = localStorage.getItem('openai_model') || 'gpt-4.1-mini';
    const symbol = document.getElementById('parDivisa').value;
    const interval = document.getElementById('temporalidad').value;
    const estrategia = document.getElementById('estrategia').value;
    const minRangePct = parseFloat(document.getElementById('minRangePct').value) || 0;

    const resBox = document.getElementById('resultado');
    const metricsBox = document.getElementById('metricasBox');
    const btn = document.getElementById('btnAnalizar');

    if (!tdKey || !openaiKey) {
        resBox.textContent = "⚠️ Guarda primero tus API Keys de Twelve Data y OpenAI.";
        return;
    }

    btn.disabled = true;
    btn.textContent = "⏳ Descargando velas y calculando...";

    try {
        const tdUrl = `https://api.twelvedata.com/time_series?symbol=${encodeURIComponent(symbol)}&interval=${interval}&outputsize=30&apikey=${encodeURIComponent(tdKey)}`;
        const tdRes = await fetch(tdUrl);
        const tdData = await tdRes.json();

        if (tdData.status === "error" || !Array.isArray(tdData.values) || tdData.values.length < 16) {
            throw new Error("Twelve Data: " + (tdData.message || "Velas insuficientes."));
        }

        const velasCron = [...tdData.values].reverse();
        const closes = velasCron.map(v => parseFloat(v.close));
        const highs = velasCron.map(v => parseFloat(v.high));
        const lows = velasCron.map(v => parseFloat(v.low));

        const ema7 = calcularEMA(closes.slice(-14), 7);
        const ema20 = calcularEMA(closes, 20);
        const rsi14 = calcularRSI(closes, 14);

        const ultima = velasCron[velasCron.length - 1];
        const rangoUltima = parseFloat(ultima.high) - parseFloat(ultima.low);
        const rangoPct = (rangoUltima / parseFloat(ultima.close)) * 100;
        const maxPrev20 = Math.max(...highs.slice(-21, -1));
        const minPrev20 = Math.min(...lows.slice(-21, -1));

        metricsBox.textContent =
            `EMA7: ${ema7.toFixed(5)} | EMA20: ${ema20.toFixed(5)} | RSI(14): ${rsi14 ? rsi14.toFixed(1) : 'N/A'} | Rango última vela: ${rangoPct.toFixed(3)}% | Max/Min 20: ${maxPrev20.toFixed(5)} / ${minPrev20.toFixed(5)}`;

        if (minRangePct > 0 && rangoPct < minRangePct) {
            setBadge('MANTENER');
            resBox.textContent = `SEÑAL: MANTENER | CONFIANZA: ALTA (filtro)
La última vela tuvo un rango de ${rangoPct.toFixed(3)}%, por debajo de tu mínimo de ${minRangePct}%. Evita operar en zona estrecha.`;
            return;
        }

        const velasTexto = tdData.values.slice(0, 15).map((v, i) =>
            `${i === 0 ? '[ÚLTIMA]' : '[V-' + i + ']'} ${v.datetime} | O:${v.open} H:${v.high} L:${v.low} C:${v.close}`
        ).join('
');

        const prompt = [
            `Analiza ${symbol} (${interval}) para uso educativo en cuenta demo antes de abrir la siguiente vela.`,
            `Estrategia seleccionada: ${estrategia}. Regla: ${ESTRATEGIAS_DESC[estrategia]}`,
            `Resumen técnico: EMA7=${ema7.toFixed(5)}, EMA20=${ema20.toFixed(5)}, RSI14=${rsi14 ? rsi14.toFixed(1) : 'N/A'}, Max20=${maxPrev20.toFixed(5)}, Min20=${minPrev20.toFixed(5)}.`,
            `Últimas 15 velas (más reciente primero):
${velasTexto}`,
            `Responde en este formato exacto:
SEÑAL: [COMPRAR|VENDER|MANTENER]
CONFIANZA: [BAJA|MEDIA]
MOTIVO: (1-2 líneas)
INVALIDACION: (nivel o condición)`
        ].join('

');

        const aiRes = await fetch("https://api.openai.com/v1/chat/completions", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${openaiKey}`
            },
            body: JSON.stringify({
                model,
                messages: [{ role: "user", content: prompt }],
                temperature: 0.2
            })
        });

        const aiData = await aiRes.json();
        if (aiData.error) {
            throw new Error("OpenAI: " + aiData.error.message);
        }

        const texto = aiData.choices[0].message.content.trim();
        const match = texto.match(/SEÑAL:\s*(COMPRAR|VENDER|MANTENER)/i);
        const senal = match ? match[1].toUpperCase() : 'MANTENER';

        setBadge(senal);
        resBox.textContent = texto;
    } catch (err) {
        setBadge('MANTENER');
        resBox.textContent = "❌ Error: " + err.message;
    } finally {
        btn.disabled = false;
        btn.textContent = "🚀 Analizar Velas Ahora";
    }
}
