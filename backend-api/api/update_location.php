<?php
/**
 * POST /api/update_location.php
 * Header: Authorization: Bearer <token>
 * Body: { "latitude": 12.34, "longitude": 56.78 }
 * Saves the user's latest coordinates and marks them as seen now.
 */

require_once __DIR__ . '/../config/database.php';

require_method('POST');

$input = read_input();

$latitude  = isset($input['latitude']) ? (float) $input['latitude'] : null;
$longitude = isset($input['longitude']) ? (float) $input['longitude'] : null;

if ($latitude === null || $longitude === null) {
    json_response(['success' => false, 'message' => 'latitude and longitude are required.'], 422);
}

if (!is_finite($latitude) || !is_finite($longitude)
    || $latitude < -90 || $latitude > 90
    || $longitude < -180 || $longitude > 180) {
    json_response(['success' => false, 'message' => 'Coordinates are out of range.'], 422);
}

$user = authenticate($input);

try {
    $stmt = db()->prepare(
        'UPDATE users
         SET latitude = :latitude, longitude = :longitude, last_seen = NOW()
         WHERE id = :id'
    );
    $stmt->execute([
        ':latitude'  => $latitude,
        ':longitude' => $longitude,
        ':id'        => $user['id'],
    ]);

    $fetch = db()->prepare('SELECT last_seen FROM users WHERE id = :id LIMIT 1');
    $fetch->execute([':id' => $user['id']]);
    $saved = $fetch->fetch();

    json_response([
        'success'   => true,
        'message'   => 'Location updated.',
        'latitude'  => $latitude,
        'longitude' => $longitude,
        'last_seen' => $saved['last_seen'] ?? null,
    ]);
} catch (PDOException $e) {
    error_log('update_location.php: ' . $e->getMessage());
    json_response(['success' => false, 'message' => 'Could not update location.'], 500);
}
