<?php
/**
 * POST /api/delete_message.php
 * Body: { "message_id": 12, "is_public": true }
 * Header: Authorization: Bearer <token>
 * Deletes one of the authenticated user's own messages (public or direct).
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

$messageId = (int) ($input['message_id'] ?? 0);

$isPublic = !empty($input['is_public']) || !empty($input['public']);
$table    = $isPublic ? 'public_messages' : 'messages';

if ($messageId <= 0) {
    json_response(['success' => false, 'message' => 'A message id is required.'], 422);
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

    $delete = $pdo->prepare("DELETE FROM {$table} WHERE id = :id");
    $delete->execute([':id' => $messageId]);

    json_response([
        'success'    => true,
        'message'    => 'Message deleted.',
        'message_id' => $messageId,
    ]);
} catch (PDOException $e) {
    error_log('delete_message.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not delete the message.'], 500);
}
