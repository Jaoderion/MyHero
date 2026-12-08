<?php
/**
 * POST /api/register.php
 * Body: { "name": "...", "pin": "1234", "license_code": "191427" }
 * Creates a user account with a hashed 4-digit PIN and returns a session token.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$input = read_input();

$name    = trim((string) ($input['name'] ?? ''));
$pin     = trim((string) ($input['pin'] ?? ''));
$license = trim((string) ($input['license_code'] ?? ''));

if ($name === '' || $pin === '') {
    json_response(['success' => false, 'message' => 'Name and PIN are required.'], 422);
}

if (mb_strlen($name) < 2) {
    json_response(['success' => false, 'message' => 'Name must be at least 2 characters.'], 422);
}

if (mb_strlen($name) > 100) {
    json_response(['success' => false, 'message' => 'Name must be 100 characters or fewer.'], 422);
}

if (!preg_match('/^\d{4}$/', $pin)) {
    json_response(['success' => false, 'message' => 'PIN must be exactly 4 digits.'], 422);
}

if (!hash_equals(APP_LICENSE_CODE, $license)) {
    json_response(['success' => false, 'message' => 'Invalid license code.'], 403);
}

try {
    $pdo = db();

    $check = $pdo->prepare('SELECT id FROM users WHERE name = :name LIMIT 1');
    $check->execute([':name' => $name]);
    if ($check->fetch()) {
        json_response(['success' => false, 'message' => 'This name is already taken.'], 409);
    }

    $palette = ['#EF4444', '#F97316', '#EAB308', '#22C55E', '#14B8A6', '#3B82F6', '#8B5CF6', '#EC4899'];
    $color   = $palette[random_int(0, count($palette) - 1)];
    $token   = bin2hex(random_bytes(32));

    $stmt = $pdo->prepare(
        'INSERT INTO users (name, email, password_hash, color, token, last_seen)
         VALUES (:name, NULL, :password_hash, :color, :token, NOW())'
    );

    $stmt->execute([
        ':name'          => $name,
        ':password_hash' => password_hash($pin, PASSWORD_DEFAULT),
        ':color'         => $color,
        ':token'         => $token,
    ]);

    $userId = (int) $pdo->lastInsertId();

    if (isset($_FILES['avatar']) && (($_FILES['avatar']['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_NO_FILE)) {
        try {
            $filename = save_avatar_upload($_FILES['avatar'], $userId);
            $avatarUpdate = $pdo->prepare('UPDATE users SET avatar = :avatar WHERE id = :id');
            $avatarUpdate->execute([':avatar' => $filename, ':id' => $userId]);
        } catch (RuntimeException $e) {
            $delete = $pdo->prepare('DELETE FROM users WHERE id = :id');
            $delete->execute([':id' => $userId]);

            $code = in_array($e->getMessage(), ['type', 'too_large', 'upload_failed', 'invalid'], true) ? 422 : 500;
            json_response(['success' => false, 'message' => avatar_upload_message($e)], $code);
        }
    }

    $fetch = $pdo->prepare(
        'SELECT id, name, email, avatar, color, latitude, longitude, last_seen,
                (last_seen IS NOT NULL
                 AND last_seen >= (NOW() - INTERVAL ' . (int) ONLINE_WINDOW_SECONDS . ' SECOND)) AS is_online
         FROM users WHERE id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $userId]);
    $user = $fetch->fetch();

    json_response([
        'success' => true,
        'message' => 'Account created successfully.',
        'token'   => $token,
        'user'    => public_user($user),
    ], 201);
} catch (PDOException $e) {
    error_log('register.php: ' . $e->getMessage());

    if ($e->getCode() === '23000') {
        json_response(['success' => false, 'message' => 'This name is already taken.'], 409);
    }

    json_response(['success' => false, 'message' => 'Could not create the account.'], 500);
}
