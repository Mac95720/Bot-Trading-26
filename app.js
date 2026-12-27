let isAnalyzing = false;
let armTimeout = null;

function analyzeWhenCandleCloses() {
    const tf = document.getElementById('tfSelect').value;
    const sec = tfSeconds(tf);
    const rem = sec - (Math.floor(Date.now() / 1000) % sec);

    if (armTimeout) clearTimeout(armTimeout);
    if (rem <= 2) {
        analyzeNow();
        return;
    }

    document.getElementById('btnAnalyzeText').textContent = `Esperando cierre (${rem}s)...`;
    armTimeout = setTimeout(() => {
        armTimeout = null;
        analyzeNow();
    }, rem * 1000);
}
