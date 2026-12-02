<?php
/* API Test telefon – salvează rapoarte și întoarce istoricul pe IMEI.
   POST ?action=save              (public, limitat pe IP)   corp: JSON raport
   GET  ?action=history&imei=...  (header X-Key: api_key)
   GET  ?action=get&id=...        (header X-Key: api_key)  raport complet */
declare(strict_types=1);
$cfg = require __DIR__ . '/config.php';

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if (in_array($origin, $cfg['origins'], true)) {
  header('Access-Control-Allow-Origin: ' . $origin);
  header('Vary: Origin');
  header('Access-Control-Allow-Headers: X-Key, Content-Type');
  header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
  header('Access-Control-Max-Age: 86400');
}
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') { http_response_code(204); exit; }
header('Content-Type: application/json; charset=utf-8');

function out(array $a, int $code = 200): void { http_response_code($code); echo json_encode($a, JSON_UNESCAPED_UNICODE); exit; }
function need_key(array $cfg): void {
  $k = $_SERVER['HTTP_X_KEY'] ?? '';
  if ($k === '' || !hash_equals($cfg['api_key'], $k)) out(['ok' => false, 'error' => 'Cheie API greșită'], 403);
}
$imeiOk = fn($s) => is_string($s) && preg_match('/^\d{15}$/', $s);

try {
  $db = new PDO("mysql:host={$cfg['db_host']};dbname={$cfg['db_name']};charset=utf8mb4", $cfg['db_user'], $cfg['db_pass'],
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
} catch (Throwable $e) { out(['ok' => false, 'error' => 'Baza de date nu răspunde'], 500); }

$action = $_GET['action'] ?? '';

if ($action === 'save' && $_SERVER['REQUEST_METHOD'] === 'POST') {
  $raw = file_get_contents('php://input', false, null, 0, 400000);
  $r = json_decode((string)$raw, true);
  if (!is_array($r) || ($r['v'] ?? '') === '') out(['ok' => false, 'error' => 'Raport invalid'], 400);
  $ip = $_SERVER['REMOTE_ADDR'] ?? '';
  $q = $db->prepare('SELECT COUNT(*) FROM phone_tests WHERE ip = ? AND created_at > NOW() - INTERVAL 1 HOUR');
  $q->execute([$ip]);
  if ((int)$q->fetchColumn() >= (int)$cfg['max_per_hour']) out(['ok' => false, 'error' => 'Prea multe rapoarte, încearcă mai târziu'], 429);
  $fails = [];
  foreach (($r['tests'] ?? []) as $id => $t) if (is_array($t) && ($t['s'] ?? '') === 'fail') $fails[] = preg_replace('/[^a-z]/', '', (string)$id);
  $dev = $r['device'] ?? [];
  $ins = $db->prepare('INSERT INTO phone_tests (ticket, imei1, imei2, model, grade, auth_level, imei_status, fails, ip, report) VALUES (?,?,?,?,?,?,?,?,?,?)');
  $ins->execute([
    substr(preg_replace('/[^\w-]/', '', (string)($r['ticket'] ?? '')), 0, 20) ?: null,
    $imeiOk($r['imei1'] ?? null) ? $r['imei1'] : null,
    $imeiOk($r['imei2'] ?? null) ? $r['imei2'] : null,
    mb_substr((string)($dev['model'] ?? ''), 0, 120),
    preg_match('/^[A-D]$/', (string)($r['grade'] ?? '')) ? $r['grade'] : null,
    substr((string)($r['auth']['level'] ?? ''), 0, 4),
    substr((string)($r['imeiStatus'] ?? ''), 0, 12),
    substr(implode(', ', $fails), 0, 500),
    $ip,
    json_encode($r, JSON_UNESCAPED_UNICODE),
  ]);
  out(['ok' => true, 'id' => (int)$db->lastInsertId()]);
}

if ($action === 'history') {
  need_key($cfg);
  $imei = preg_replace('/\D/', '', (string)($_GET['imei'] ?? ''));
  $ticket = preg_replace('/[^\w-]/', '', (string)($_GET['ticket'] ?? ''));
  if ($imeiOk($imei)) { $q = $db->prepare('SELECT id, created_at, ticket, model, grade, auth_level, imei_status, fails FROM phone_tests WHERE imei1 = ? OR imei2 = ? ORDER BY id DESC LIMIT 50'); $q->execute([$imei, $imei]); }
  elseif ($ticket !== '') { $q = $db->prepare('SELECT id, created_at, ticket, model, grade, auth_level, imei_status, fails FROM phone_tests WHERE ticket = ? ORDER BY id DESC LIMIT 50'); $q->execute([$ticket]); }
  else out(['ok' => false, 'error' => 'IMEI sau fișă invalidă'], 400);
  out(['ok' => true, 'items' => $q->fetchAll()]);
}

if ($action === 'get') {
  need_key($cfg);
  $q = $db->prepare('SELECT * FROM phone_tests WHERE id = ?'); $q->execute([(int)($_GET['id'] ?? 0)]);
  $row = $q->fetch(); if (!$row) out(['ok' => false, 'error' => 'Inexistent'], 404);
  $row['report'] = json_decode($row['report'], true);
  out(['ok' => true, 'item' => $row]);
}

out(['ok' => false, 'error' => 'Acțiune necunoscută'], 400);
