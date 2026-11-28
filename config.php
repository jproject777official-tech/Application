<?php
// API key hanya dibaca dari environment server, tidak disimpan di Git.
function getGeminiApiKeys(): array {
    $keys = [];
    $list = getenv('GEMINI_API_KEYS');
    if ($list !== false && trim($list) !== '') {
        foreach (preg_split('/[,\r\n]+/', $list) as $key) {
            $key = trim($key);
            if ($key !== '' && strpos($key, 'PASTE_KEY') === false && strpos($key, 'API_KEY_GEMINI') === false) $keys[] = $key;
        }
    }
    for ($i = 1; $i <= 10; $i++) {
        $key = getenv('GEMINI_API_KEY_' . $i);
        if ($key !== false && trim($key) !== '' && strpos($key, 'API_KEY_GEMINI') === false) $keys[] = trim($key);
    }
    return array_values(array_unique($keys));
}
function jsonError(string $message, int $status = 500): void { http_response_code($status); die($message); }
function ensureCsrfToken(): string {
    if (session_status() !== PHP_SESSION_ACTIVE) session_start();
    if (empty($_SESSION['csrf_token'])) $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    return $_SESSION['csrf_token'];
}
function verifyCsrfToken(?string $token): void {
    if (session_status() !== PHP_SESSION_ACTIVE) session_start();
    if (!$token || empty($_SESSION['csrf_token']) || !hash_equals($_SESSION['csrf_token'], $token)) jsonError('Permintaan tidak valid atau sesi telah kedaluwarsa. Silakan kembali dan coba lagi.', 403);
}
