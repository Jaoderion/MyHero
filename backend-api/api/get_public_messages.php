<?php
/**
 * GET /api/get_public_messages.php
 * Header: Authorization: Bearer <token>
 * Returns the latest messages from the shared public chat (everyone sees them).
 * The table is created automatically if it does not exist yet.
 *
 * "Seen" is tracked with is_read: when a user opens the public chat, every
 * message they did not send is marked as read.
 */

require_once __DIR__ . '/../config/database.php';

require_method('GET');

$me   = authenticate();
$meId = (int) $me['id'];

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

    $markRead = $pdo->prepare(
        'UPDATE public_messages SET is_read = 1
         WHERE sender_id <> :me AND is_read = 0'
    );
    $markRead->execute([':me' => $meId]);

    $stmt = $pdo->prepare(
        'SELECT m.id, m.sender_id, m.body, m.is_read, m.created_at,
                u.name, u.color, u.avatar
         FROM public_messages m
         JOIN users u ON u.id = m.sender_id
         ORDER BY m.id DESC
         LIMIT 100'
    );
    $stmt->execute();

    $rows = array_reverse($stmt->fetchAll());

    $messages = array_map(static function (array $row) use ($meId): array {
        $avatar = $row['avatar'] ?? null;

        return [
            'id'         => (int) $row['id'],
            'sender_id'  => (int) $row['sender_id'],
            'name'       => $row['name'],
            'color'      => $row['color'],
            'avatar_url' => $avatar
                ? base_url() . '/' . UPLOAD_AVATAR_DIR . '/' . rawurlencode($avatar)
                : null,
            'body'       => $row['body'],
            'created_at' => $row['created_at'],
            'is_mine'    => (int) $row['sender_id'] === $meId,
            'is_read'    => (bool) $row['is_read'],
        ];
    }, $rows);

    // Mark the shared chat as seen for this user (per-user last-read id).
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS public_reads (
            user_id      INT UNSIGNED NOT NULL,
            last_read_id INT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $maxId = (int) $pdo->query('SELECT COALESCE(MAX(id), 0) FROM public_messages')->fetchColumn();
    $upsert = $pdo->prepare(
        'INSERT INTO public_reads (user_id, last_read_id) VALUES (:me, :mx)
         ON DUPLICATE KEY UPDATE last_read_id = GREATEST(last_read_id, :mx2)'
    );
    $upsert->execute([':me' => $meId, ':mx' => $maxId, ':mx2' => $maxId]);

    json_response([
        'success'  => true,
        'messages' => $messages,
    ]);
} catch (PDOException $e) {
    error_log('get_public_messages.php: ' . $e->getMessage());
    json_response([
        'success' => false,
        'message' => 'Could not load the conversation: ' . $e->getMessage(),
    ], 500);
}
