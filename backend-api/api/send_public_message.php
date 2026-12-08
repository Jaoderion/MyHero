<?php
/**
 * POST /api/send_public_message.php
 * Body: { "message": "Hello everyone!" }
 * Header: Authorization: Bearer <token>
 * Posts a message to the shared public chat. The table is created
 * automatically, so no manual database migration is needed.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

$body = trim((string) ($input['message'] ?? ''));

if ($body === '') {
    json_response(['success' => false, 'message' => 'Message is empty.'], 422);
}

if (mb_strlen($body) > 500) {
    json_response(['success' => false, 'message' => 'Message must be 500 characters or fewer.'], 422);
}

try {
    $pdo = db();

    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS public_messages (
            id         INT UNSIGNED NOT NULL AUTO_INCREMENT,
            sender_id  INT UNSIGNED NOT NULL,
            body       VARCHAR(500) NOT NULL,
            is_read    TINYINT(1)   NOT NULL DEFAULT 0,
            created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (id),
            KEY idx_public_created (created_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $stmt = $pdo->prepare(
        'INSERT INTO public_messages (sender_id, body) VALUES (:sender_id, :body)'
    );
    $stmt->execute([
        ':sender_id' => (int) $me['id'],
        ':body'      => $body,
    ]);

    $messageId = (int) $pdo->lastInsertId();

    $fetch = $pdo->prepare(
        'SELECT m.id, m.sender_id, m.body, m.created_at,
                u.name, u.color, u.avatar
         FROM public_messages m
         JOIN users u ON u.id = m.sender_id
         WHERE m.id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $messageId]);
    $row = $fetch->fetch();

    $avatar = $row['avatar'] ?? null;

    json_response([
        'success' => true,
        'message' => [
            'id'         => (int) $row['id'],
            'sender_id'  => (int) $row['sender_id'],
            'name'       => $row['name'],
            'color'      => $row['color'],
            'avatar_url' => $avatar
                ? base_url() . '/' . UPLOAD_AVATAR_DIR . '/' . rawurlencode($avatar)
                : null,
            'body'       => $row['body'],
            'created_at' => $row['created_at'],
            'is_mine'    => true,
            'is_read'    => false,
        ],
    ], 201);
} catch (PDOException $e) {
    error_log('send_public_message.php: ' . $e->getMessage());
    json_response([
        'success' => false,
        'message' => 'Could not send the message: ' . $e->getMessage(),
    ], 500);
}
