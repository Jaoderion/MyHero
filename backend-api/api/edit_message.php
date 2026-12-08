<?php
/**
 * POST /api/edit_message.php
 * Body: { "message_id": 12, "message": "new text", "is_public": true }
 * Header: Authorization: Bearer <token>
 * Edits one of the authenticated user's own messages (public or direct).
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

$messageId = (int) ($input['message_id'] ?? 0);
$body      = trim((string) ($input['message'] ?? ''));

$isPublic = !empty($input['is_public']) || !empty($input['public']);
$table    = $isPublic ? 'public_messages' : 'messages';

if ($messageId <= 0) {
    json_response(['success' => false, 'message' => 'A message id is required.'], 422);
}

if ($body === '') {
    json_response(['success' => false, 'message' => 'Message is empty.'], 422);
}

if (mb_strlen($body) > 500) {
    json_response(['success' => false, 'message' => 'Message must be 500 characters or fewer.'], 422);
}

try {
    $pdo = db();

    $find = $pdo->prepare(
        "SELECT id FROM {$table} WHERE id = :id AND sender_id = :me LIMIT 1"
    );
    $find->execute([':id' => $messageId, ':me' => (int) $me['id']]);

    if (!$find->fetch()) {
        json_response(['success' => false, 'message' => 'Message not found.'], 404);
    }

    $update = $pdo->prepare("UPDATE {$table} SET body = :body WHERE id = :id");
    $update->execute([':body' => $body, ':id' => $messageId]);

    json_response([
        'success'    => true,
        'message'    => 'Message updated.',
        'message_id' => $messageId,
        'body'       => $body,
    ]);
} catch (PDOException $e) {
    error_log('edit_message.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not edit the message.'], 500);
}
