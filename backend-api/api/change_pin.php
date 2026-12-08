<?php
/**
 * POST /api/change_pin.php
 * Body: { "old_pin": "1234", "new_pin": "5678" }
 * Header: Authorization: Bearer <token>
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

$oldPin = trim((string) ($input['old_pin'] ?? ''));
$newPin = trim((string) ($input['new_pin'] ?? ''));

if (!preg_match('/^\d{4}$/', $oldPin) || !preg_match('/^\d{4}$/', $newPin)) {
    json_response(['success' => false, 'message' => 'Both PINs must be exactly 4 digits.'], 422);
}

try {
    $pdo = db();

    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = :id LIMIT 1');
    $stmt->execute([':id' => (int) $me['id']]);
    $row = $stmt->fetch();

    if (!$row || !password_verify($oldPin, $row['password_hash'])) {
        json_response(['success' => false, 'message' => 'Current PIN is incorrect.'], 401);
    }

    $update = $pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id');
    $update->execute([
        ':hash' => password_hash($newPin, PASSWORD_DEFAULT),
        ':id'   => (int) $me['id'],
    ]);

    json_response(['success' => true, 'message' => 'PIN updated successfully.']);
} catch (PDOException $e) {
    error_log('change_pin.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not update the PIN.'], 500);
}
