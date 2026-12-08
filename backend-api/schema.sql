-- ---------------------------------------------------------------------------
-- MyHero real-time location API - database schema
--
-- XAMPP:      http://localhost/phpmyadmin -> Import -> choose this file
-- Hostinger:  hPanel -> Databases -> phpMyAdmin -> Import -> choose this file
--
-- Change the database name below if your host requires a prefixed name
-- (Hostinger often gives you something like u123456_myhero). If so, also
-- update DB_NAME in config/database.php.
--
-- Accounts use a display name + a 4-digit PIN. A license code is required
-- to create new accounts (see APP_LICENSE_CODE in config/database.php).
-- ---------------------------------------------------------------------------

CREATE DATABASE IF NOT EXISTS `myhero_db`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `myhero_db`;

CREATE TABLE IF NOT EXISTS `users` (
  `id`            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `name`          VARCHAR(100) NOT NULL,
  `email`         VARCHAR(190) DEFAULT NULL,
  `password_hash` VARCHAR(255) NOT NULL COMMENT 'Hash of the 4-digit PIN',
  `avatar`        VARCHAR(255) DEFAULT NULL COMMENT 'Filename inside uploads/avatars',
  `color`         VARCHAR(7)   NOT NULL DEFAULT '#3B82F6',
  `latitude`      DECIMAL(10, 7) DEFAULT NULL,
  `longitude`     DECIMAL(10, 7) DEFAULT NULL,
  `token`         VARCHAR(64)  NOT NULL,
  `last_seen`     DATETIME     DEFAULT NULL,
  `created_at`    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_users_name` (`name`),
  UNIQUE KEY `uniq_users_email` (`email`),
  UNIQUE KEY `uniq_users_token` (`token`),
  KEY `idx_users_last_seen` (`last_seen`),
  KEY `idx_users_coords` (`latitude`, `longitude`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `messages` (
  `id`           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sender_id`    INT UNSIGNED NOT NULL,
  `recipient_id` INT UNSIGNED NOT NULL,
  `body`         VARCHAR(500) NOT NULL,
  `is_read`      TINYINT(1)   NOT NULL DEFAULT 0,
  `created_at`   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_messages_pair` (`sender_id`, `recipient_id`, `created_at`),
  KEY `idx_messages_recipient` (`recipient_id`, `created_at`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Shared public chat (everyone can read/post). Created automatically by the
-- API if missing, so importing this file is optional.
CREATE TABLE IF NOT EXISTS `public_messages` (
  `id`         INT UNSIGNED NOT NULL AUTO_INCREMENT,
  `sender_id`  INT UNSIGNED NOT NULL,
  `body`       VARCHAR(500) NOT NULL,
  `is_read`    TINYINT(1)   NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_public_created` (`created_at`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Per-user "seen" pointer for the shared public chat. Each user stores the
-- highest public message id they have opened, so the app can show an unseen
-- count on the message bubble. Created automatically by the API if missing.
CREATE TABLE IF NOT EXISTS `public_reads` (
  `user_id`      INT UNSIGNED NOT NULL,
  `last_read_id` INT UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`user_id`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;

-- Single shared meet-up point that every user sees on the map. Created
-- automatically by set_meetup.php on first use.
CREATE TABLE IF NOT EXISTS `meetup` (
  `id`         TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `latitude`   DECIMAL(10,7) NOT NULL,
  `longitude`  DECIMAL(10,7) NOT NULL,
  `label`      VARCHAR(100) NULL,
  `set_by`     INT UNSIGNED NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
               ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
