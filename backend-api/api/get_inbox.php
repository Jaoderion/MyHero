<?php
/**
 * GET /api/get_inbox.php
 * Header: Authorization: Bearer <token>
 * Returns one row per conversation: other user, last message, unread count.
 */

require_once __DIR__ . '/../config/database.php';

require_method('GET');

$me   = authenticate();
$meId = (int) $me['id'];

try {
    $sql = 'SELECT u.id, u.name, u.color, u.avatar,
                   m.body AS last_message, m.created_at, m.sender_id,
                   (SELECT COUNT(*) FROM messages x
                     WHERE x.recipient_id = :me_count
                       AND x.sender_id = u.id
                       AND x.is_read = 0) AS unread
            FROM (
                SELECT CASE WHEN sender_id = :me_a THEN recipient_id ELSE sender_id END AS other_id,
                       MAX(id) AS last_id
                FROM messages
                WHERE sender_id = :me_b OR recipient_id = :me_c
                GROUP BY other_id
            ) t
            JOIN messages m ON m.id = t.last_id
            JOIN users u ON u.id = t.other_id
            ORDER BY m.created_at DESC, m.id DESC';

    $stmt = db()->prepare($sql);
    $stmt->execute([
        ':me_count' => $meId,
        ':me_a'     => $meId,
        ':me_b'     => $meId,
        ':me_c'     => $meId,
    ]);

    $conversations = array_map(static function (array $row) use ($meId): array {
        $avatar = $row['avatar'] ?? null;

        return [
            'user' => [
                'id'         => (int) $row['id'],
                'name'       => $row['name'],
                'color'      => $row['color'],
                'avatar'     => $avatar,
                'avatar_url' => $avatar
                    ? base_url() . '/' . UPLOAD_AVATAR_DIR . '/' . rawurlencode($avatar)
                    : null,
            ],
            'last_message' => $row['last_message'],
            'created_at'   => $row['created_at'],
            'unread'       => (int) $row['unread'],
            'is_mine'      => (int) $row['sender_id'] === $meId,
        ];
    }, $stmt->fetchAll());

    $pdo = db();

    // Per-user "seen" tracking for the shared public chat (is_read on
    // public_messages is a single global flag, so we track a last-read id
    // per user to know how many public messages each person hasn't seen).
    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS public_reads (
            user_id      INT UNSIGNED NOT NULL,
            last_read_id INT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    $readStmt = $pdo->prepare(
        'SELECT last_read_id FROM public_reads WHERE user_id = :me LIMIT 1'
    );
    $readStmt->execute([':me' => $meId]);
    $lastReadId = (int) ($readStmt->fetchColumn() ?: 0);

    $publicStmt = $pdo->prepare(
        'SELECT COUNT(*) FROM public_messages m
           JOIN users u ON u.id = m.sender_id
          WHERE m.id > :last AND m.sender_id <> :me'
    );
    $publicStmt->execute([':last' => $lastReadId, ':me' => $meId]);
    $unreadPublic = (int) $publicStmt->fetchColumn();

    $directUnread = array_sum(array_column($conversations, 'unread'));

    json_response([
        'success'       => true,
        'conversations' => $conversations,
        'unread_public' => $unreadPublic,
        'unread_total'  => $directUnread + $unreadPublic,
    ]);
} catch (PDOException $e) {
    error_log('get_inbox.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not load the inbox.'], 500);
}
