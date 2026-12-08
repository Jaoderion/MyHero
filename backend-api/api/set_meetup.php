<?php
/**
 * POST /api/set_meetup.php
 * Header: Authorization: Bearer <token>
 * Body: { "latitude": 12.34, "longitude": 56.78, "label": "Meet-up point" }
 *   or: { "clear": true }  -> remove the shared meet-up point.
 *
 * Stores a single shared meet-up location that every user sees on the map.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$me    = authenticate();
$input = read_input();

try {
    $pdo = db();

    $pdo->exec(
        'CREATE TABLE IF NOT EXISTS meetup (
            id         TINYINT UNSIGNED NOT NULL DEFAULT 1,
            latitude   DECIMAL(10,7) NOT NULL,
            longitude  DECIMAL(10,7) NOT NULL,
            label      VARCHAR(100) NULL,
            set_by     INT UNSIGNED NULL,
            updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                       ON UPDATE CURRENT_TIMESTAMP,
            PRIMARY KEY (id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci'
    );

    if (!empty($input['clear'])) {
        $pdo->exec('DELETE FROM meetup WHERE id = 1');
        json_response(['success' => true, 'meetup' => null]);
    }

    $latitude  = isset($input['latitude']) ? (float) $input['latitude'] : null;
    $longitude = isset($input['longitude']) ? (float) $input['longitude'] : null;

    if ($latitude === null || $longitude === null
        || !is_finite($latitude) || !is_finite($longitude)
        || $latitude < -90 || $latitude > 90
        || $longitude < -180 || $longitude > 180) {
        json_response(['success' => false, 'message' => 'Invalid coordinates.'], 422);
    }

    $label = trim((string) ($input['label'] ?? ''));
    if (mb_strlen($label) > 100) {
        $label = mb_substr($label, 0, 100);
    }
    $labelValue = $label === '' ? null : $label;

    $stmt = $pdo->prepare(
        'INSERT INTO meetup (id, latitude, longitude, label, set_by)
         VALUES (1, :lat, :lng, :label, :by)
         ON DUPLICATE KEY UPDATE
            latitude = :lat2,
            longitude = :lng2,
            label = :label2,
            set_by = :by2'
    );
    $stmt->execute([
        ':lat'    => $latitude,
        ':lng'    => $longitude,
        ':label'  => $labelValue,
        ':by'     => (int) $me['id'],
        ':lat2'   => $latitude,
        ':lng2'   => $longitude,
        ':label2' => $labelValue,
        ':by2'    => (int) $me['id'],
    ]);

    $row = $pdo->query(
        'SELECT latitude, longitude, label, set_by, updated_at
         FROM meetup WHERE id = 1 LIMIT 1'
    )->fetch();

    json_response([
        'success' => true,
        'meetup'  => [
            'latitude'   => (float) $row['latitude'],
            'longitude'  => (float) $row['longitude'],
            'label'      => $row['label'],
            'set_by'     => $row['set_by'] !== null ? (int) $row['set_by'] : null,
            'updated_at' => $row['updated_at'],
        ],
    ]);
} catch (PDOException $e) {
    error_log('set_meetup.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not save the meet-up point.'], 500);
}
