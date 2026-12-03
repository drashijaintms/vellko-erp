<?php
/**
 * Admin Authentication Configuration (Server-Side Only)
 * Direct HTTP access is blocked via .htaccess.
 */
if (!defined('VELLKO_AUTH_EMAIL')) {
    define('VELLKO_AUTH_EMAIL', 'admin@vellkoerp.com');
}

// PBKDF2-SHA256 salted hash (100,000 iterations). You may also replace this
// with a standard PHP password_hash('your-new-password', PASSWORD_BCRYPT) string.
if (!defined('VELLKO_AUTH_PASSWORD_HASH')) {
    define(
        'VELLKO_AUTH_PASSWORD_HASH',
        'pbkdf2$100000$c0429fbddbcc0e9f13f406e5b23681af$bb446cb412a3d932aa7d7c98f62d41b6eef98bd38132bff532db2c7c2940c7f6'
    );
}

if (!defined('VELLKO_TOKEN_TTL')) {
    define('VELLKO_TOKEN_TTL', 86400); // 24 hours
}
