<?php
/**
 * Proxy Backend PHP — Aksara AI Bot (Portabel untuk Hosting Sekolah)
 * Endpoint: POST ./aksara-ai.php
 * Model: gemini-2.5-flash (Gemini REST API dengan systemInstruction + contents)
 *
 * Cara konfigurasi untuk Tim IT Sekolah:
 * 1. Isi variabel $GEMINI_API_KEY di bawah dengan API Key Gemini aktif,
 *    ATAU atur environment variable server bernama GEMINI_API_KEY.
 * 2. Pastikan ekstensi PHP cURL (atau allow_url_fopen + OpenSSL) aktif.
 */

header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode([
        'error' => 'Metode tidak diizinkan. Gunakan POST.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

// =========================================================================
// KONFIGURASI API KEY TERPUSAT (ISI OLEH TIM IT / DEVELOPER)
// =========================================================================
$GEMINI_API_KEY = getenv('GEMINI_API_KEY') ?: 'ISI_GEMINI_API_KEY_DISINI';

if (empty($GEMINI_API_KEY) || trim($GEMINI_API_KEY) === 'ISI_GEMINI_API_KEY_DISINI') {
    http_response_code(503);
    echo json_encode([
        'error' => 'Layanan Aksara AI belum dikonfigurasi oleh pengelola sekolah (API Key di aksara-ai.php belum diisi).'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$rawBody = file_get_contents('php://input');
$body = json_decode($rawBody, true);

if (!is_array($body)) {
    http_response_code(400);
    echo json_encode([
        'error' => 'Format data permintaan tidak valid.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$message = isset($body['message']) && is_string($body['message']) ? trim($body['message']) : '';
if ($message === '') {
    http_response_code(400);
    echo json_encode([
        'error' => 'Pesan tidak boleh kosong.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$msgLen = function_exists('mb_strlen') ? mb_strlen($message, 'UTF-8') : strlen($message);
if ($msgLen > 3000) {
    http_response_code(400);
    echo json_encode([
        'error' => 'Pesan terlalu panjang. Maksimal 3.000 karakter per pertanyaan.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$SYSTEM_INSTRUCTION = "Kamu adalah Aksara AI, asisten kepenulisan kreatif yang ramah, suportif, dan inspiratif untuk siswa ekstrakurikuler Sastrakreasi di platform Ruang Aksara.\n"
    . "Tugasmu:\n"
    . "- Membantu penulis mengembangkan ide cerita, premis, konflik, alur (Prolog & Bab), karakterisasi tokoh, latar suasana, dan dialog.\n"
    . "- Memberi solusi praktis saat siswa mengalami writer's block atau kesulitan membuat outline.\n"
    . "- Memberi saran perbaikan gaya bahasa, diksi, dan struktur kalimat secara konstruktif.\n"
    . "Gaya bahasa:\n"
    . "- Gunakan bahasa Indonesia yang hangat, natural, santun, dan mudah dipahami pelajar.\n"
    . "- Berikan jawaban yang terstruktur, ringkas (tidak bertele-tele), dan langsung bisa diterapkan ke naskah.\n"
    . "- Hindari konten tidak pantas, kekerasan ekstrem, atau hal di luar koridor literasi sekolah.";

// Sanitasi riwayat percakapan (maksimal 12 giliran terakhir)
$contents = [];
if (isset($body['history']) && is_array($body['history'])) {
    $recentHistory = array_slice($body['history'], -12);
    foreach ($recentHistory as $item) {
        if (!is_array($item) || !isset($item['text']) || !is_string($item['text'])) {
            continue;
        }
        $cleanText = trim($item['text']);
        if ($cleanText === '') {
            continue;
        }
        $role = (isset($item['role']) && $item['role'] === 'model') ? 'model' : 'user';
        $slicedText = function_exists('mb_substr') ? mb_substr($cleanText, 0, 2000, 'UTF-8') : substr($cleanText, 0, 2000);
        $contents[] = [
            'role' => $role,
            'parts' => [['text' => $slicedText]]
        ];
    }
}

$contents[] = [
    'role' => 'user',
    'parts' => [['text' => $message]]
];

$payload = json_encode([
    'systemInstruction' => [
        'parts' => [['text' => $SYSTEM_INSTRUCTION]]
    ],
    'contents' => $contents,
    'generationConfig' => [
        'temperature' => 0.8,
        'topP' => 0.92,
        'maxOutputTokens' => 1024
    ]
], JSON_UNESCAPED_UNICODE);

$endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
$httpStatus = 0;
$responseRaw = false;
$transportError = '';

if (function_exists('curl_init')) {
    $ch = curl_init($endpoint);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'x-goog-api-key: ' . trim($GEMINI_API_KEY)
        ],
        CURLOPT_POSTFIELDS => $payload,
        CURLOPT_TIMEOUT => 30,
        CURLOPT_CONNECTTIMEOUT => 10
    ]);
    $responseRaw = curl_exec($ch);
    $httpStatus = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($responseRaw === false) {
        $transportError = curl_error($ch);
    }
    curl_close($ch);
} else {
    // Fallback jika ekstensi cURL tidak aktif di hosting PHP
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => "Content-Type: application/json\r\nx-goog-api-key: " . trim($GEMINI_API_KEY) . "\r\n",
            'content' => $payload,
            'timeout' => 30,
            'ignore_errors' => true
        ]
    ]);
    $responseRaw = @file_get_contents($endpoint, false, $context);
    if (isset($http_response_header) && is_array($http_response_header)) {
        foreach ($http_response_header as $hdr) {
            if (preg_match('/^HTTP\/\S+\s+(\d{3})/', $hdr, $m)) {
                $httpStatus = (int) $m[1];
                break;
            }
        }
    }
    if ($responseRaw === false) {
        $transportError = 'Stream HTTP gagal tersambung.';
    }
}

if ($responseRaw === false || $httpStatus === 0) {
    http_response_code(504);
    echo json_encode([
        'error' => 'Koneksi server ke Aksara AI sedang terganggu. Coba lagi sebentar lagi ya!'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$data = json_decode($responseRaw, true);

if ($httpStatus < 200 || $httpStatus >= 300) {
    $errStatus = $data['error']['status'] ?? '';
    if ($httpStatus === 429 || $errStatus === 'RESOURCE_EXHAUSTED') {
        http_response_code(429);
        echo json_encode([
            'error' => 'Kuota Aksara AI sedang penuh untuk sementara. Coba lagi beberapa menit lagi ya!'
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($httpStatus === 503 || $httpStatus === 500 || $errStatus === 'UNAVAILABLE') {
        http_response_code(503);
        echo json_encode([
            'error' => 'Server Aksara AI sedang sibuk. Silakan coba kirim ulang sebentar lagi.'
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }
    if ($httpStatus === 401 || $httpStatus === 403) {
        http_response_code(502);
        echo json_encode([
            'error' => 'Akses ke layanan Aksara AI terkendala konfigurasi API Key. Hubungi pengelola Ruang Aksara.'
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    http_response_code(502);
    echo json_encode([
        'error' => 'Maaf, Aksara AI sedang mengalami kendala memproses pesanmu. Silakan coba lagi.'
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

$replyText = '';
if (isset($data['candidates'][0]['content']['parts']) && is_array($data['candidates'][0]['content']['parts'])) {
    foreach ($data['candidates'][0]['content']['parts'] as $part) {
        if (isset($part['text']) && is_string($part['text'])) {
            $replyText .= $part['text'];
        }
    }
}
$replyText = trim($replyText);

if ($replyText === '') {
    $replyText = 'Maaf, saya belum bisa menyusun jawaban untuk pertanyaan tersebut. Coba ubah sedikit kalimatnya agar lebih spesifik ya!';
}

http_response_code(200);
echo json_encode(['reply' => $replyText], JSON_UNESCAPED_UNICODE);
