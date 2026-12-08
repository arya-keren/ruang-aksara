/**
 * Vercel Serverless Function — Aksara AI Bot
 * Endpoint: POST /api/aksara-ai
 * Model: Utama gemini-2.5-flash + auto-discover model aktif via ListModels saat fallback
 * Env Var: GEMINI_API_KEY
 */

const PRIMARY_MODEL = 'gemini-2.5-flash';
const FALLBACK_STATUS_CODES = new Set([404, 429, 500, 502, 503]);
const GEMINI_TIMEOUT_MS = 7500;

function normalizeErrorStatus(status, fallback = 502) {
    return Number.isInteger(status) && status >= 400 && status <= 599 ? status : fallback;
}

function buildGeminiEndpoint(modelName) {
    const normalized = String(modelName || '').replace(/^models\//, '');
    return `https://generativelanguage.googleapis.com/v1beta/models/${normalized}:generateContent`;
}

async function parseResponseBody(res) {
    let rawText = '';
    try {
        rawText = await res.text();
    } catch (err) {
        if (err && err.name === 'AbortError') throw err;
        rawText = '';
    }
    if (!rawText) return { data: {}, rawText: '' };
    try {
        return { data: JSON.parse(rawText), rawText };
    } catch (e) {
        return { data: {}, rawText };
    }
}

function extractGoogleErrorMessage(data, status, statusText, rawText) {
    const googleMsg = data?.error?.message;
    if (googleMsg && String(googleMsg).trim()) {
        return String(googleMsg).trim();
    }
    const googleStatus = data?.error?.status;
    if (googleStatus && String(googleStatus).trim()) {
        return `${googleStatus} (HTTP ${status})`;
    }
    if (rawText && rawText.trim()) {
        return `HTTP ${status}: ${rawText.trim().slice(0, 300)}`;
    }
    return `HTTP ${status}${statusText ? ` ${statusText}` : ''}`;
}

function pickFallbackModel(models, excludeModel) {
    if (!Array.isArray(models)) return null;

    const excludeNormalized = String(excludeModel || '').replace(/^models\//, '').toLowerCase();
    const candidates = models
        .filter(m =>
            m &&
            typeof m.name === 'string' &&
            Array.isArray(m.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent')
        )
        .map(m => m.name.replace(/^models\//, '').trim())
        .filter(name => name && name.toLowerCase() !== excludeNormalized);

    if (candidates.length === 0) return null;

    const isFlashOrLite = (name) => /flash|lite/i.test(name);
    const isSpecializedNonChat = (name) =>
        /(-tts|-image|image-generation|-audio|native-audio|computer-use|robotics|deep-research|embedding)/i.test(name);

    return (
        candidates.find(name => isFlashOrLite(name) && !isSpecializedNonChat(name)) ||
        candidates.find(name => isFlashOrLite(name)) ||
        candidates.find(name => !isSpecializedNonChat(name)) ||
        candidates[0]
    );
}

async function callGeminiModel(modelName, trimmedApiKey, requestPayload, signal) {
    const geminiRes = await fetch(buildGeminiEndpoint(modelName), {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': trimmedApiKey
        },
        body: requestPayload,
        signal
    });
    const { data, rawText } = await parseResponseBody(geminiRes);
    return {
        ok: geminiRes.ok,
        status: geminiRes.status,
        statusText: geminiRes.statusText,
        data,
        rawText
    };
}

function extractReplyText(data) {
    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    return parts
        .map(p => (typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();
}

const SYSTEM_INSTRUCTION = `Kamu adalah Aksara AI, asisten kepenulisan kreatif yang ramah, suportif, dan inspiratif untuk siswa ekstrakurikuler Sastrakreasi di platform Ruang Aksara.
Tugasmu:
- Membantu penulis mengembangkan ide cerita, premis, konflik, alur (Prolog & Bab), karakterisasi tokoh, latar suasana, dan dialog.
- Memberi solusi praktis saat siswa mengalami writer's block atau kesulitan membuat outline.
- Memberi saran perbaikan gaya bahasa, diksi, dan struktur kalimat secara konstruktif.
Gaya bahasa:
- Gunakan bahasa Indonesia yang hangat, natural, santun, dan mudah dipahami pelajar.
- Berikan jawaban yang terstruktur, ringkas (tidak bertele-tele), dan langsung bisa diterapkan ke naskah.
- Hindari konten tidak pantas, kekerasan ekstrem, atau hal di luar koridor literasi sekolah.`;

function sanitizeHistory(history) {
    if (!Array.isArray(history)) return [];
    return history
        .slice(-12)
        .filter(item => item && typeof item.text === 'string' && item.text.trim().length > 0)
        .map(item => ({
            role: item.role === 'model' ? 'model' : 'user',
            parts: [{ text: item.text.trim().slice(0, 2000) }]
        }));
}

module.exports = async function handler(req, res) {
    // CORS headers (aman untuk same-origin maupun embed portal sekolah)
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'POST') {
        return res.status(405).json({
            error: 'Metode tidak diizinkan. Gunakan POST.'
        });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || !apiKey.trim()) {
        return res.status(503).json({
            error: 'Layanan Aksara AI belum dikonfigurasi oleh pengelola (GEMINI_API_KEY belum diatur di server).'
        });
    }

    let body = req.body;
    if (Buffer.isBuffer(body)) {
        body = body.toString('utf8');
    }
    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch (e) {
            return res.status(400).json({ error: 'Format data permintaan tidak valid.' });
        }
    }

    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!message) {
        return res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
    }

    if (message.length > 3000) {
        return res.status(400).json({ error: 'Pesan terlalu panjang. Maksimal 3.000 karakter per pertanyaan.' });
    }

    const historyContents = sanitizeHistory(body?.history);
    const contents = [
        ...historyContents,
        {
            role: 'user',
            parts: [{ text: message }]
        }
    ];

    const requestPayload = JSON.stringify({
        systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }]
        },
        contents,
        generationConfig: {
            temperature: 0.8,
            topP: 0.92,
            maxOutputTokens: 1024
        }
    });

    const trimmedApiKey = apiKey.trim();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), GEMINI_TIMEOUT_MS);

    try {
        let result = await callGeminiModel(PRIMARY_MODEL, trimmedApiKey, requestPayload, controller.signal);

        if (!result.ok && FALLBACK_STATUS_CODES.has(result.status)) {
            console.warn(
                `[aksara-ai] Model ${PRIMARY_MODEL} gagal (HTTP ${result.status}), mengambil daftar model aktif untuk fallback...`
            );

            const modelsRes = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedApiKey)}`,
                { signal: controller.signal }
            );
            const { data: modelsData, rawText: modelsRawText } = await parseResponseBody(modelsRes);

            if (modelsRes.ok) {
                const fallbackModel = pickFallbackModel(modelsData?.models, PRIMARY_MODEL);
                if (fallbackModel) {
                    console.warn(`[aksara-ai] Mencoba ulang dengan model aktif: ${fallbackModel}`);
                    result = await callGeminiModel(fallbackModel, trimmedApiKey, requestPayload, controller.signal);
                } else {
                    console.warn('[aksara-ai] Tidak ditemukan model fallback generateContent lain yang aktif.');
                }
            } else {
                const listErrMsg = extractGoogleErrorMessage(
                    modelsData,
                    modelsRes.status,
                    modelsRes.statusText,
                    modelsRawText
                );
                console.warn(`[aksara-ai] Gagal mengambil daftar model (HTTP ${modelsRes.status}): ${listErrMsg}`);
                if (modelsData?.error?.message) {
                    return res.status(normalizeErrorStatus(modelsRes.status)).json({
                        error: 'Detail error: ' + listErrMsg
                    });
                }
            }
        }

        if (!result.ok) {
            const errorMessage = extractGoogleErrorMessage(
                result.data,
                result.status,
                result.statusText,
                result.rawText
            );
            return res.status(normalizeErrorStatus(result.status)).json({
                error: 'Detail error: ' + errorMessage
            });
        }

        const replyText = extractReplyText(result.data);
        if (!replyText) {
            return res.status(200).json({
                reply: 'Maaf, saya belum bisa menyusun jawaban untuk pertanyaan tersebut. Coba ubah sedikit kalimatnya agar lebih spesifik ya!'
            });
        }

        return res.status(200).json({ reply: replyText });
    } catch (error) {
        const isTimeout = Boolean(controller.signal.aborted || (error && error.name === 'AbortError'));
        if (isTimeout) {
            console.error(`[aksara-ai] Gemini API timeout setelah ${GEMINI_TIMEOUT_MS}ms`);
            return res.status(504).json({
                error: 'Detail error: Permintaan ke Gemini API melebihi batas waktu 7,5 detik (timeout). Silakan coba kirim ulang sebentar lagi.'
            });
        }
        console.error('[aksara-ai] Error calling Gemini API:', error);
        return res.status(502).json({
            error: 'Detail error: ' + (error?.message || 'Koneksi ke server Gemini API sedang terganggu.')
        });
    } finally {
        clearTimeout(timeoutId);
    }
};
