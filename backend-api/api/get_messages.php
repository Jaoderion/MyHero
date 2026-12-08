<?php
/**
 * GET /api/get_messages.php?with_user_id=4
 * Returns the latest messages between the authenticated user and another user.
 */

require_once __DIR__ . '/../config/database.php';

require_method('GET');

$me   = authenticate();
$with = (int) ($_GET['with_user_id'] ?? 0);

if ($with <= 0) {
    json_response(['success' => false, 'message' => 'with_user_id is required.'], 422);
}

try {
    $pdo = db();

    $other = $pdo->prepare('SELECT id, name, color, avatar FROM users WHERE id = :id LIMIT 1');
    $other->execute([':id' => $with]);
    $otherUser = $other->fetch();

    if (!$otherUser) {
        json_response(['success' => false, 'message' => 'User not found.'], 404);
    }

    $meId = (int) $me['id'];

    $stmt = $pdo->prepare(
        'SELECT id, sender_id, recipient_id, body, is_read, created_at
         FROM (
             SELECT id, sender_id, recipient_id, body, is_read, created_at
             FROM messages
             WHERE (sender_id = :me1 AND recipient_id = :other1)
                OR (sender_id = :other2 AND recipient_id = :me2)
             ORDER BY created_at DESC, id DESC
             LIMIT 100
         ) recent
         ORDER BY created_at ASC, id ASC'
    );
    $stmt->execute([
        ':me1'    => $meId,
        ':other1' => $with,
        ':other2' => $with,
        ':me2'    => $meId,
    ]);

    $markRead = $pdo->prepare(
        'UPDATE messages SET is_read = 1
         WHERE recipient_id = :me AND sender_id = :other AND is_read = 0'
    );
    $markRead->execute([':me' => $meId, ':other' => $with]);

    $messages = array_map(static function (array $row) use ($meId): array {
        return [
            'id'           => (int) $row['id'],
            'sender_id'    => (int) $row['sender_id'],
            'recipient_id' => (int) $row['recipient_id'],
            'body'         => $row['body'],
            'created_at'   => $row['created_at'],
            'is_mine'      => (int) $row['sender_id'] === $meId,
            'is_read'      => (bool) $row['is_read'],
        ];
    }, $stmt->fetchAll());

    json_response([
        'success' => true,
        'user'    => [
            'id'         => (int) $otherUser['id'],
            'name'       => $otherUser['name'],
            'color'      => $otherUser['color'],
            'avatar'     => $otherUser['avatar'] ?? null,
            'avatar_url' => !empty($otherUser['avatar'])
                ? base_url() . '/' . UPLOAD_AVATAR_DIR . '/' . rawurlencode($otherUser['avatar'])
                : null,
        ],
        'messages' => $messages,
    ]);
} catch (PDOException $e) {
    error_log('get_messages.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not load messages.'], 500);
}
