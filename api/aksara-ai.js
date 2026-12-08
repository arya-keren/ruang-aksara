/**
 * Vercel Serverless Function — Aksara AI Bot
 * Endpoint: POST /api/aksara-ai
 * Model: Auto-fallback gemini-2.5-flash -> gemini-2.5-flash-lite -> gemini-2.0-flash (Gemini REST API dengan systemInstruction + contents)
 * Env Var: GEMINI_API_KEY
 */

const GEMINI_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash'
];
const FALLBACK_STATUS_CODES = new Set([429, 500, 502, 503]);

function buildGeminiEndpoint(model) {
    return `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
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

    try {
        for (let i = 0; i < GEMINI_MODELS.length; i++) {
            const model = GEMINI_MODELS[i];
            const isLastModel = i === GEMINI_MODELS.length - 1;

            const geminiRes = await fetch(buildGeminiEndpoint(model), {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': apiKey.trim()
                },
                body: requestPayload
            });

            const data = await geminiRes.json().catch(() => ({}));

            if (!geminiRes.ok) {
                const status = geminiRes.status;
                const errStatus = data?.error?.status || '';
                const isRetryableError =
                    FALLBACK_STATUS_CODES.has(status) ||
                    errStatus === 'RESOURCE_EXHAUSTED' ||
                    errStatus === 'UNAVAILABLE';

                if (isRetryableError && !isLastModel) {
                    console.warn(
                        `[aksara-ai] Model ${model} gagal (HTTP ${status}${errStatus ? ` / ${errStatus}` : ''}), mencoba fallback ke model berikutnya...`
                    );
                    continue;
                }

                if (status === 429 || errStatus === 'RESOURCE_EXHAUSTED') {
                    return res.status(429).json({
                        error: 'Kuota Aksara AI sedang penuh untuk sementara. Coba lagi beberapa menit lagi ya!'
                    });
                }
                if (status === 503 || status === 502 || status === 500 || errStatus === 'UNAVAILABLE') {
                    return res.status(503).json({
                        error: 'Server Aksara AI sedang sibuk. Silakan coba kirim ulang sebentar lagi.'
                    });
                }
                if (status === 401 || status === 403) {
                    return res.status(502).json({
                        error: 'Akses ke layanan Aksara AI sedang terkendala konfigurasi. Hubungi pengelola Ruang Aksara.'
                    });
                }
                return res.status(502).json({
                    error: 'Maaf, Aksara AI sedang mengalami kendala memproses pesanmu. Silakan coba lagi.'
                });
            }

            const candidate = data?.candidates?.[0];
            const parts = candidate?.content?.parts || [];
            const replyText = parts
                .map(p => (typeof p.text === 'string' ? p.text : ''))
                .join('')
                .trim();

            if (!replyText) {
                return res.status(200).json({
                    reply: 'Maaf, saya belum bisa menyusun jawaban untuk pertanyaan tersebut. Coba ubah sedikit kalimatnya agar lebih spesifik ya!'
                });
            }

            return res.status(200).json({ reply: replyText });
        }
    } catch (error) {
        console.error('[aksara-ai] Error calling Gemini API:', error);
        return res.status(504).json({
            error: 'Koneksi ke server Aksara AI sedang terganggu. Coba lagi sebentar lagi ya!'
        });
    }
};
