<?php
/**
 * GET /api/tile.php?z={z}&x={x}&y={y}
 * Proxies + caches Esri World Street Map raster tiles for the Leaflet map.
 * Running tiles through the API means the phone only needs to reach this
 * server; the server (XAMPP or Hostinger) fetches the tiles from the internet.
 */

$z = isset($_GET['z']) ? (int) $_GET['z'] : -1;
$x = isset($_GET['x']) ? (int) $_GET['x'] : -1;
$y = isset($_GET['y']) ? (int) $_GET['y'] : -1;

if ($z < 0 || $z > 19 || $x < 0 || $y < 0) {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Invalid tile coordinates.']);
    exit;
}

$max = 1 << $z;
if ($x >= $max || $y >= $max) {
    http_response_code(400);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Tile coordinates out of range.']);
    exit;
}

$cacheDir = rtrim(sys_get_temp_dir(), DIRECTORY_SEPARATOR)
    . DIRECTORY_SEPARATOR . 'myhero_tiles_esri'
    . DIRECTORY_SEPARATOR . $z
    . DIRECTORY_SEPARATOR . $x;
$cacheFile = $cacheDir . DIRECTORY_SEPARATOR . $y . '.jpg';

if (is_file($cacheFile) && filesize($cacheFile) > 0 && (time() - filemtime($cacheFile)) < 86400) {
    header('Content-Type: image/jpeg');
    header('Cache-Control: public, max-age=86400');
    readfile($cacheFile);
    exit;
}

$tileUrl = 'https://server.arcgisonline.com/ArcGIS/rest/services/'
    . 'World_Street_Map/MapServer/tile/'
    . $z . '/' . $y . '/' . $x;

$userAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
    . '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

$data = false;

if (function_exists('curl_init')) {
    $ch = curl_init($tileUrl);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_TIMEOUT        => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_USERAGENT      => $userAgent,
    ]);
    $response = curl_exec($ch);
    $status   = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);

    if ($response !== false && $status === 200) {
        $data = $response;
    }
} else {
    $context = stream_context_create([
        'http' => [
            'timeout'    => 10,
            'user_agent' => $userAgent,
        ],
        'ssl' => [
            'verify_peer'      => true,
            'verify_peer_name' => true,
        ],
    ]);

    $data = @file_get_contents($tileUrl, false, $context);
}

if ($data === false || $data === '') {
    http_response_code(502);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Tile server unavailable.']);
    exit;
}

if (!is_dir($cacheDir)) {
    @mkdir($cacheDir, 0777, true);
}
if (is_dir($cacheDir) && is_writable($cacheDir)) {
    @file_put_contents($cacheFile, $data);
}

header('Content-Type: image/jpeg');
header('Cache-Control: public, max-age=86400');
echo $data;
