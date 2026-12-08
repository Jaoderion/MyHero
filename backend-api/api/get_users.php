<?php
/**
 * GET /api/get_users.php
 * Header: Authorization: Bearer <token>
 * Optional query: ?active=1 (only users that have shared a location)
 * Returns every registered user with their latest coordinates and online status.
 */

require_once __DIR__ . '/../config/database.php';

require_method('GET');

$authUser   = authenticate($_GET);
$activeOnly = isset($_GET['active']) && ($_GET['active'] === '1' || $_GET['active'] === 'true');

try {
    $onlineWindow = (int) ONLINE_WINDOW_SECONDS;

    $sql = 'SELECT id, name, email, avatar, color, latitude, longitude, last_seen,
                   (last_seen IS NOT NULL
                    AND last_seen >= (NOW() - INTERVAL ' . $onlineWindow . ' SECOND)) AS is_online
            FROM users';

    if ($activeOnly) {
        $sql .= ' WHERE latitude IS NOT NULL AND longitude IS NOT NULL';
    }

    $sql .= ' ORDER BY name ASC';

    $stmt = db()->query($sql);
    $rows = $stmt->fetchAll();

    $users = array_map(static function (array $row) use ($authUser): array {
        $data          = public_user($row);
        $data['is_me'] = ((int) $row['id'] === (int) $authUser['id']);
        return $data;
    }, $rows);

    // Shared meet-up point (single row, id = 1). The table is created by
    // set_meetup.php on first use; before that it does not exist.
    $meetup = null;
    try {
        $mrow = db()->query(
            'SELECT latitude, longitude, label, set_by, updated_at
             FROM meetup WHERE id = 1 LIMIT 1'
        )->fetch();
        if ($mrow) {
            $meetup = [
                'latitude'   => (float) $mrow['latitude'],
                'longitude'  => (float) $mrow['longitude'],
                'label'      => $mrow['label'],
                'set_by'     => $mrow['set_by'] !== null ? (int) $mrow['set_by'] : null,
                'updated_at' => $mrow['updated_at'],
            ];
        }
    } catch (PDOException $e) {
        $meetup = null;
    }

    json_response([
        'success'     => true,
        'count'       => count($users),
        'server_time' => date('c'),
        'users'       => $users,
        'meetup'      => $meetup,
    ]);
} catch (PDOException $e) {
    error_log('get_users.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not load users.'], 500);
}
