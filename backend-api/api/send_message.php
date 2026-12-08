<?php
/**
 * POST /api/send_message.php
 * Body: { "to_user_id": 4, "message": "Hello!" }
 * Sends a direct message from the authenticated user to another user.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

$toId = (int) ($input['to_user_id'] ?? 0);
$body = trim((string) ($input['message'] ?? ''));

if ($toId <= 0) {
    json_response(['success' => false, 'message' => 'A recipient is required.'], 422);
}

if ((int) $me['id'] === $toId) {
    json_response(['success' => false, 'message' => 'You cannot message yourself.'], 422);
}

if ($body === '') {
    json_response(['success' => false, 'message' => 'Message is empty.'], 422);
}

if (mb_strlen($body) > 500) {
    json_response(['success' => false, 'message' => 'Message must be 500 characters or fewer.'], 422);
}

try {
    $pdo = db();

    $recipient = $pdo->prepare('SELECT id FROM users WHERE id = :id LIMIT 1');
    $recipient->execute([':id' => $toId]);

    if (!$recipient->fetch()) {
        json_response(['success' => false, 'message' => 'Recipient not found.'], 404);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO messages (sender_id, recipient_id, body)
         VALUES (:sender_id, :recipient_id, :body)'
    );
    $stmt->execute([
        ':sender_id'    => (int) $me['id'],
        ':recipient_id' => $toId,
        ':body'         => $body,
    ]);

    $messageId = (int) $pdo->lastInsertId();

    $fetch = $pdo->prepare(
        'SELECT id, sender_id, recipient_id, body, created_at
         FROM messages WHERE id = :id LIMIT 1'
    );
    $fetch->execute([':id' => $messageId]);
    $message = $fetch->fetch();

    json_response([
        'success' => true,
        'message' => [
            'id'           => (int) $message['id'],
            'sender_id'    => (int) $message['sender_id'],
            'recipient_id' => (int) $message['recipient_id'],
            'body'         => $message['body'],
            'created_at'   => $message['created_at'],
            'is_mine'      => true,
            'is_read'      => false,
        ],
    ], 201);
} catch (PDOException $e) {
    error_log('send_message.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not send the message.'], 500);
}
