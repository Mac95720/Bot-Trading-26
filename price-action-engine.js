/**
 * FX Signal Pulse v8.5 PRO — Motor complementario de Acción del Precio y Velas
 * Detecta martillos, envolventes, doble techo/piso, testeo S/R y HCH / HCH invertido.
 */
(function (global) {
    'use strict';

    function num(v) {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
    }

    function normalizeCandles(candles) {
        if (!Array.isArray(candles)) return [];
        return candles
            .map(c => ({
                open: num(c.open ?? c.o),
                high: num(c.high ?? c.h),
                low: num(c.low ?? c.l),
                close: num(c.close ?? c.c)
            }))
            .filter(c => c.high > 0 && c.low > 0 && c.close > 0);
    }

    function detectSingleAndPairCandles(list) {
        const signals = [];
        let score = 0;
        const n = list.length;
        if (n < 2) return { signals, score };

        const cur = list[n - 1];
        const prev = list[n - 2];

        const body = Math.abs(cur.close - cur.open);
        const range = Math.max(1e-9, cur.high - cur.low);
        const upperWick = cur.high - Math.max(cur.open, cur.close);
        const lowerWick = Math.min(cur.open, cur.close) - cur.low;

        const prevTrendDown = n >= 5 && list[n - 1].close < list[n - 5].close;
        if (lowerWick >= body * 2.0 && upperWick <= body * 0.6 && body / range >= 0.12) {
            if (prevTrendDown || cur.close >= cur.open) {
                score += 10;
                signals.push('Martillo alcista');
            } else {
                score -= 8;
                signals.push('Hombre colgado');
            }
        }

        const prevTrendUp = n >= 5 && list[n - 1].close > list[n - 5].close;
        if (upperWick >= body * 2.0 && lowerWick <= body * 0.6 && body / range >= 0.12) {
            if (prevTrendUp || cur.close <= cur.open) {
                score -= 10;
                signals.push('Estrella fugaz');
            } else {
                score += 6;
                signals.push('Martillo invertido');
            }
        }

        const prevBody = Math.abs(prev.close - prev.open);
        if (prev.close < prev.open && cur.close > cur.open &&
            cur.open <= prev.close * 1.0002 && cur.close >= prev.open * 0.9998 && body > prevBody * 1.05) {
            score += 9;
            signals.push('Envolvente alcista');
        } else if (prev.close > prev.open && cur.close < cur.open &&
            cur.open >= prev.close * 0.9998 && cur.close <= prev.open * 1.0002 && body > prevBody * 1.05) {
            score -= 9;
            signals.push('Envolvente bajista');
        }

        return { signals, score };
    }

    function findPivots(list, lookback = 36) {
        const start = Math.max(1, list.length - lookback);
        const highs = [];
        const lows = [];
        for (let i = start; i < list.length - 1; i++) {
            if (list[i].high >= list[i - 1].high && list[i].high >= list[i + 1].high) {
                highs.push({ idx: i, val: list[i].high });
            }
            if (list[i].low <= list[i - 1].low && list[i].low <= list[i + 1].low) {
                lows.push({ idx: i, val: list[i].low });
            }
        }
        return { highs, lows };
    }

    function detectStructures(list) {
        const signals = [];
        let score = 0;
        if (list.length < 12) return { signals, score };

        const { highs, lows } = findPivots(list, 36);
        const lastClose = list[list.length - 1].close;
        const tol = 0.0018;

        if (highs.length >= 2) {
            const h1 = highs[highs.length - 2];
            const h2 = highs[highs.length - 1];
            const diff = Math.abs(h1.val - h2.val) / Math.max(1e-9, h1.val);
            if (diff <= tol && lastClose < Math.min(h1.val, h2.val)) {
                score -= 11;
                signals.push('Doble techo');
            }
        }

        if (lows.length >= 2) {
            const l1 = lows[lows.length - 2];
            const l2 = lows[lows.length - 1];
            const diff = Math.abs(l1.val - l2.val) / Math.max(1e-9, l1.val);
            if (diff <= tol && lastClose > Math.max(l1.val, l2.val)) {
                score += 11;
                signals.push('Doble piso');
            }
        }

        if (highs.length >= 1) {
            const top = highs[highs.length - 1].val;
            const curHigh = list[list.length - 1].high;
            if (Math.abs(curHigh - top) / top <= tol && lastClose < top) {
                score -= 6;
                signals.push('Testeo resistencia');
            }
        }
        if (lows.length >= 1) {
            const bot = lows[lows.length - 1].val;
            const curLow = list[list.length - 1].low;
            if (Math.abs(curLow - bot) / bot <= tol && lastClose > bot) {
                score += 6;
                signals.push('Testeo soporte');
            }
        }

        if (highs.length >= 3) {
            const [s1, head, s2] = highs.slice(-3);
            const shouldersSimilar = Math.abs(s1.val - s2.val) / Math.max(1e-9, head.val) <= 0.0025;
            if (head.val > s1.val * 1.0008 && head.val > s2.val * 1.0008 && shouldersSimilar && lastClose < s2.val) {
                score -= 14;
                signals.push('HCH bajista');
            }
        }

        if (lows.length >= 3) {
            const [s1, head, s2] = lows.slice(-3);
            const shouldersSimilar = Math.abs(s1.val - s2.val) / Math.max(1e-9, s1.val) <= 0.0025;
            if (head.val < s1.val * 0.9992 && head.val < s2.val * 0.9992 && shouldersSimilar && lastClose > s2.val) {
                score += 14;
                signals.push('HCH invertido');
            }
        }

        return { signals, score };
    }

    function detectPriceActionPatterns(rawCandles) {
        const list = normalizeCandles(rawCandles);
        const cRes = detectSingleAndPairCandles(list);
        const sRes = detectStructures(list);
        const totalScore = Math.max(-30, Math.min(30, cRes.score + sRes.score));
        const bias = totalScore >= 8 ? 'COMPRA' : (totalScore <= -8 ? 'VENTA' : 'NEUTRO');
        const patterns = [...cRes.signals, ...sRes.signals];
        return {
            score: totalScore,
            bias,
            patterns,
            summary: patterns.length ? patterns.join(' • ') : 'Sin estructura clara'
        };
    }

    global.FXPriceAction = { detectPriceActionPatterns };
})(window);
