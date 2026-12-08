<?php
/**
 * Database connection + shared helpers for the MyHero REST API.
 *
 * Works unchanged on XAMPP (local) and Hostinger shared hosting.
 * On Hostinger, replace the DB_* values below with the database
 * credentials from hPanel (Databases > MySQL Databases).
 */

// ---------------------------------------------------------------------------
// Database credentials
// ---------------------------------------------------------------------------
define('DB_HOST', getenv('DB_HOST') ?: 'localhost');
define('DB_NAME', getenv('DB_NAME') ?: 'myhero_db');
define('DB_USER', getenv('DB_USER') ?: 'root');
define('DB_PASS', getenv('DB_PASS') !== false ? getenv('DB_PASS') : '');
define('DB_CHARSET', 'utf8mb4');

// A user counts as "online" if their location was updated within this window.
define('ONLINE_WINDOW_SECONDS', 150);

// License code required to create a new account.
define('APP_LICENSE_CODE', '191427');

// Directory (relative to the API base) where avatar images are stored.
define('UPLOAD_AVATAR_DIR', 'uploads/avatars');
define('UPLOAD_AVATAR_MAX_BYTES', 2097152);

// ---------------------------------------------------------------------------
// CORS + JSON headers (must run before any output)
// ---------------------------------------------------------------------------
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Access-Control-Max-Age: 86400');

if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ---------------------------------------------------------------------------
// PDO singleton connection
// ---------------------------------------------------------------------------
function db(): PDO
{
    static $pdo = null;

    if ($pdo === null) {
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=' . DB_CHARSET;

        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, [
                PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES   => false,
            ]);
        } catch (PDOException $e) {
            error_log('MyHero DB connection failed: ' . $e->getMessage());
            json_response(['success' => false, 'message' => 'Database connection failed.'], 500);
        }
    }

    return $pdo;
}

// ---------------------------------------------------------------------------
// Response helper
// ---------------------------------------------------------------------------
function json_response(array $data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data);
    exit;
}

/**
 * Public base URL of this backend, e.g. http://192.168.1.50/backend-api
 * or https://yourdomain.com when the API lives at the site root.
 */
function base_url(): string
{
    $https  = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    $scheme = $https ? 'https' : 'http';
    $host   = $_SERVER['HTTP_HOST'] ?? 'localhost';

    $script = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/api/index.php');
    $base   = rtrim(dirname(dirname($script)), '/');

    return $scheme . '://' . $host . $base;
}

// ---------------------------------------------------------------------------
// Request helpers
// ---------------------------------------------------------------------------
function require_method(string $method): void
{
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== $method) {
        json_response(['success' => false, 'message' => 'Method not allowed. Use ' . $method . '.'], 405);
    }
}

/**
 * Reads the request body as an array (JSON body first, then form data).
 */
function read_input(): array
{
    $raw = file_get_contents('php://input');

    if ($raw !== false && trim($raw) !== '') {
        $decoded = json_decode($raw, true);
        if (is_array($decoded)) {
            return $decoded;
        }
    }

    return $_POST ?: [];
}

/**
 * Extracts a bearer token from the Authorization header or token body/query field.
 */
function bearer_token(array $input = []): ?string
{
    $header = $_SERVER['HTTP_AUTHORIZATION']
        ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION']
        ?? null;

    if (!$header && function_exists('apache_request_headers')) {
        $headers = apache_request_headers();
        foreach ($headers as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                $header = $value;
                break;
            }
        }
    }

    if ($header && preg_match('/Bearer\s+(\S+)/i', $header, $matches)) {
        return $matches[1];
    }

    if (!empty($input['token'])) {
        return (string) $input['token'];
    }

    if (!empty($_GET['token'])) {
        return (string) $_GET['token'];
    }

    return null;
}

/**
 * Returns the authenticated user row, or terminates with 401.
 */
function authenticate(array $input = []): array
{
    $token = bearer_token($input);

    if (!$token) {
        json_response(['success' => false, 'message' => 'Authentication token is required.'], 401);
    }

    $stmt = db()->prepare(
        'SELECT id, name, email, avatar, color, latitude, longitude, token, last_seen
         FROM users WHERE token = :token LIMIT 1'
    );
    $stmt->execute([':token' => $token]);
    $user = $stmt->fetch();

    if (!$user) {
        json_response(['success' => false, 'message' => 'Invalid or expired session. Please sign in again.'], 401);
    }

    return $user;
}

/**
 * Validates and stores an uploaded avatar image, returning its filename.
 *
 * Accepts JPG/JPEG, PNG and WebP up to UPLOAD_AVATAR_MAX_BYTES. Throws a
 * RuntimeException with a machine-readable code the caller can map to a
 * friendly message: upload_failed | too_large | invalid | type | folder | move.
 */
function save_avatar_upload(array $file, int $userId): string
{
    if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        throw new RuntimeException('upload_failed');
    }

    if (($file['size'] ?? 0) <= 0 || $file['size'] > UPLOAD_AVATAR_MAX_BYTES) {
        throw new RuntimeException('too_large');
    }

    if (!is_uploaded_file($file['tmp_name'])) {
        throw new RuntimeException('invalid');
    }

    $info = @getimagesize($file['tmp_name']);
    $mime = $info['mime'] ?? '';

    $allowed = [
        'image/jpeg'  => 'jpg',
        'image/pjpeg' => 'jpg',
        'image/jpg'   => 'jpg',
        'image/png'   => 'png',
        'image/webp'  => 'webp',
    ];

    if (!isset($allowed[$mime])) {
        throw new RuntimeException('type');
    }

    $uploadDir = __DIR__ . '/../' . UPLOAD_AVATAR_DIR;
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0777, true) && !is_dir($uploadDir)) {
        throw new RuntimeException('folder');
    }

    $filename = $userId . '_' . bin2hex(random_bytes(6)) . '.' . $allowed[$mime];
    $target   = $uploadDir . '/' . $filename;

    if (!move_uploaded_file($file['tmp_name'], $target)) {
        throw new RuntimeException('move');
    }

    return $filename;
}

/**
 * Maps a save_avatar_upload() failure code to an HTTP-friendly message.
 */
function avatar_upload_message(RuntimeException $e): string
{
    switch ($e->getMessage()) {
        case 'upload_failed':
            return 'Image upload failed.';
        case 'too_large':
            return 'Image must be 2 MB or smaller.';
        case 'type':
            return 'Use a JPG, PNG or WebP image.';
        case 'folder':
            return 'Upload folder is not writable.';
        default:
            return 'Could not save the image.';
    }
}

/**
 * Serialises a user row into the public API shape (never exposes the password).
 */
function public_user(array $user): array
{
    if (array_key_exists('is_online', $user)) {
        $isOnline = (bool) $user['is_online'];
    } else {
        $lastSeenTs = !empty($user['last_seen']) ? strtotime($user['last_seen']) : null;
        $isOnline   = $lastSeenTs !== null && (time() - $lastSeenTs) <= ONLINE_WINDOW_SECONDS;
    }

    $avatar = $user['avatar'] ?? null;

    return [
        'id'         => (int) $user['id'],
        'name'       => $user['name'],
        'email'      => $user['email'] ?? null,
        'avatar'     => $avatar,
        'avatar_url' => $avatar ? base_url() . '/' . UPLOAD_AVATAR_DIR . '/' . rawurlencode($avatar) : null,
        'color'      => $user['color'],
        'latitude'   => $user['latitude'] !== null ? (float) $user['latitude'] : null,
        'longitude'  => $user['longitude'] !== null ? (float) $user['longitude'] : null,
        'last_seen'  => $user['last_seen'],
        'status'     => $isOnline ? 'online' : 'offline',
        'is_online'  => $isOnline,
    ];
}
