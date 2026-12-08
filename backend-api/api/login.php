<?php
/**
 * POST /api/login.php
 * Body: { "pin": "1234" }
 * Authenticates the user by PIN alone and returns their profile + session token.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$input = read_input();

$pin = trim((string) ($input['pin'] ?? ''));

if (!preg_match('/^\d{4}$/', $pin)) {
    json_response(['success' => false, 'message' => 'PIN must be exactly 4 digits.'], 422);
}

try {
    $pdo = db();

    $stmt = $pdo->query(
        'SELECT id, name, email, avatar, password_hash, color, latitude, longitude, last_seen,
                (last_seen IS NOT NULL
                 AND last_seen >= (NOW() - INTERVAL ' . (int) ONLINE_WINDOW_SECONDS . ' SECOND)) AS is_online
         FROM users
         ORDER BY id ASC'
    );

    $user = null;
    foreach ($stmt->fetchAll() as $row) {
        if (password_verify($pin, $row['password_hash'])) {
            $user = $row;
            break;
        }
    }

    if (!$user) {
        json_response(['success' => false, 'message' => 'Incorrect PIN.'], 401);
    }

    $token = bin2hex(random_bytes(32));
    $update = $pdo->prepare('UPDATE users SET token = :token, last_seen = NOW() WHERE id = :id');
    $update->execute([':token' => $token, ':id' => $user['id']]);

    $seen = $pdo->prepare('SELECT last_seen FROM users WHERE id = :id LIMIT 1');
    $seen->execute([':id' => $user['id']]);
    $seenRow = $seen->fetch();

    $user['token'] = $token;
    $user['last_seen'] = $seenRow['last_seen'] ?? null;
    $user['is_online'] = 1;

    json_response([
        'success' => true,
        'message' => 'Signed in successfully.',
        'token'   => $token,
        'user'    => public_user($user),
    ]);
} catch (PDOException $e) {
    error_log('login.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not sign in right now.'], 500);
}
