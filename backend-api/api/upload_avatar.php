<?php
/**
 * POST /api/upload_avatar.php
 * Multipart field: avatar (image/jpeg, image/png or image/webp, max 2 MB)
 * Header: Authorization: Bearer <token>
 * Saves the image and sets it as the authenticated user's avatar.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me = authenticate($_POST);

if (!isset($_FILES['avatar'])) {
    json_response(['success' => false, 'message' => 'No image was uploaded.'], 422);
}

try {
    $pdo = db();
    $myId = (int) $me['id'];

    $filename = save_avatar_upload($_FILES['avatar'], $myId);
} catch (RuntimeException $e) {
    $code = in_array($e->getMessage(), ['type', 'too_large', 'upload_failed', 'invalid'], true) ? 422 : 500;
    json_response(['success' => false, 'message' => avatar_upload_message($e)], $code);
}

try {
    $uploadDir = __DIR__ . '/../' . UPLOAD_AVATAR_DIR;

    if (!empty($me['avatar'])) {
        $old = $uploadDir . '/' . basename($me['avatar']);
        if (is_file($old)) @unlink($old);
    }

    $update = $pdo->prepare('UPDATE users SET avatar = :avatar WHERE id = :id');
    $update->execute([':avatar' => $filename, ':id' => $myId]);

    $fetch = $pdo->prepare(
        'SELECT id, name, email, avatar, color, latitude, longitude, last_seen,
                (last_seen IS NOT NULL
                 AND last_seen >= (NOW() - INTERVAL ' . (int) ONLINE_WINDOW_SECONDS . ' SECOND)) AS is_online
         FROM users WHERE id = :id LIMIT 1'
    );
    $fetch->execute([':id' => (int) $me['id']]);
    $user = $fetch->fetch();

    json_response([
        'success' => true,
        'message' => 'Profile photo updated.',
        'user'    => public_user($user),
    ]);
} catch (PDOException $e) {
    error_log('upload_avatar.php: ' . $e->getMessage());
    @unlink($uploadDir . '/' . $filename);
    json_response(['success' => false, 'message' => 'Could not save the profile photo.'], 500);
}
