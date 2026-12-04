-- Campus Pulse schema (MySQL 8.0.16+ so CHECK constraints are enforced; Amazon RDS for MySQL 8.0 is fine).
-- Load it with:  npm run db:init      or      mysql -h <rds-endpoint> -u <user> -p < db/schema.sql
-- Safe to run again: it only creates what is missing and never deletes data.
--
-- Times are DATETIME(3) in UTC. The mysql2 pool uses timezone: 'Z' (as in Lab 10) and
-- sets each connection's time_zone to '+00:00', so JavaScript Dates, NOW() and the
-- column defaults below all agree, on RDS and on a laptop alike.
CREATE DATABASE IF NOT EXISTS campus_pulse
    CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE campus_pulse;

-- Accounts (spec 2). Same username rule as the class login demo: /^[A-Za-z0-9_]{1,30}$/.
-- Only the hash of the password is stored, never the password itself.
CREATE TABLE IF NOT EXISTS users (
    id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
    username       VARCHAR(30)  NOT NULL,
    password_hash  VARCHAR(255) NOT NULL,
    role           ENUM('user', 'admin') NOT NULL DEFAULT 'user',
    created_at     DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY users_username_unique (username),   -- case-insensitive: "Ali" and "ali" clash
    CONSTRAINT users_username_format CHECK (username REGEXP '^[A-Za-z0-9_]{1,30}$')
) ENGINE = InnoDB;

-- Campus buildings. The names are exactly the ones on the campus map and in the
-- building dropdown, so a resource can never be saved under a misspelled building.
CREATE TABLE IF NOT EXISTS buildings (
    name  VARCHAR(60) NOT NULL,
    PRIMARY KEY (name)
) ENGINE = InnoDB;

INSERT IGNORE INTO buildings (name) VALUES
    ('Jafet'), ('Nicely'), ('Bechtel'), ('West Hall'), ('College Hall'), ('Van Dyck'), ('Fisk');

-- The campus directory (spec 3, 10). Admins deactivate a resource (is_active = FALSE)
-- instead of deleting it, so its reports stay in history.
-- UNIQUE (id, category) lets reports check their condition against the resource's category.
CREATE TABLE IF NOT EXISTS resources (
    id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name         VARCHAR(60)  NOT NULL,
    category     ENUM('Study area', 'Computer lab', 'Printer', 'Cafeteria') NOT NULL,
    building     VARCHAR(60)  NOT NULL,
    description  VARCHAR(300) NOT NULL DEFAULT '',
    capacity     SMALLINT UNSIGNED NULL,           -- seats or PCs; NULL where it does not apply (printers)
    features     VARCHAR(200) NOT NULL DEFAULT '', -- e.g. 'Outlets, Whiteboard, Quiet zone'
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY resources_name_building_unique (name, building),
    UNIQUE KEY resources_id_category (id, category),
    KEY resources_category_active (category, is_active),
    CONSTRAINT resources_building_fk FOREIGN KEY (building)
        REFERENCES buildings (name) ON UPDATE CASCADE,
    CONSTRAINT resources_name_length CHECK (CHAR_LENGTH(name) BETWEEN 3 AND 60)
) ENGINE = InnoDB;

-- The report choices allowed for each category (spec 5). favorability (+1, 0, -1)
-- drives the status estimate and the recommendations (spec 7, 9).
-- The composite primary key (category, code) makes each choice unique per category.
CREATE TABLE IF NOT EXISTS conditions (
    category      ENUM('Study area', 'Computer lab', 'Printer', 'Cafeteria') NOT NULL,
    code          VARCHAR(30) NOT NULL,           -- value the form sends, e.g. 'quiet'
    label         VARCHAR(40) NOT NULL,           -- text users see, e.g. 'Quiet'
    favorability  TINYINT     NOT NULL,
    sort_order    TINYINT UNSIGNED NOT NULL,
    PRIMARY KEY (category, code),
    CONSTRAINT conditions_code_format  CHECK (code REGEXP '^[a-z_]{2,30}$'),
    CONSTRAINT conditions_favorability CHECK (favorability IN (-1, 0, 1))
) ENGINE = InnoDB;

INSERT IGNORE INTO conditions (category, code, label, favorability, sort_order) VALUES
    ('Study area',   'quiet',         'Quiet',            1, 1),
    ('Study area',   'moderate',      'Moderate',         0, 2),
    ('Study area',   'crowded',       'Crowded',         -1, 3),
    ('Study area',   'full',          'Full',            -1, 4),
    ('Computer lab', 'many_free',     'Many free PCs',    1, 1),
    ('Computer lab', 'few_free',      'Few free PCs',     0, 2),
    ('Computer lab', 'full',          'Full',            -1, 3),
    ('Printer',      'working',       'Working',          1, 1),
    ('Printer',      'low_supplies',  'Low paper/toner',  0, 2),
    ('Printer',      'out_of_order',  'Out of order',    -1, 3),
    ('Cafeteria',    'short_wait',    'Short wait',       1, 1),
    ('Cafeteria',    'moderate_wait', 'Moderate wait',    0, 2),
    ('Cafeteria',    'long_wait',     'Long wait',       -1, 3);

-- Crowdsourced observations (spec 5, 7). Reports are never deleted by the
-- 120-minute rule: they stay in history and the estimate ignores older rows.
-- The two composite foreign keys make an invalid condition impossible: the report's
-- category must be its resource's category, and (category, condition_code) must be a
-- real row in conditions. A cafeteria report can only hold a cafeteria condition.
-- The route still checks first, to answer with a clear 400 message.
CREATE TABLE IF NOT EXISTS reports (
    id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id         INT UNSIGNED NOT NULL,
    resource_id     INT UNSIGNED NOT NULL,
    category        ENUM('Study area', 'Computer lab', 'Printer', 'Cafeteria') NOT NULL,
    condition_code  VARCHAR(30)  NOT NULL,
    comment         VARCHAR(300) NULL,            -- optional; always shown with textContent
    is_hidden       BOOLEAN      NOT NULL DEFAULT FALSE, -- admin moderation: hidden reports never count
    created_at      DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3), -- set by the server, never the browser
    PRIMARY KEY (id),
    KEY reports_resource_recent (resource_id, created_at, id),       -- active reports of a resource
    KEY reports_user_resource_recent (user_id, resource_id, created_at), -- 10-minute duplicate check
    KEY reports_recent (created_at),                                  -- dashboard counts
    CONSTRAINT reports_user_fk FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT reports_resource_fk FOREIGN KEY (resource_id, category)
        REFERENCES resources (id, category),
    CONSTRAINT reports_condition_fk FOREIGN KEY (category, condition_code)
        REFERENCES conditions (category, code),
    CONSTRAINT reports_comment_length CHECK (comment IS NULL OR CHAR_LENGTH(comment) BETWEEN 1 AND 300)
) ENGINE = InnoDB;

-- Confirm / dispute (spec 8). UNIQUE (user_id, report_id) makes a second vote by the
-- same user on the same report impossible, even if two requests arrive at once;
-- changing a vote is INSERT ... ON DUPLICATE KEY UPDATE on that same row.
-- Voting on your own report is rejected in the vote route (403).
-- Deleting a report also deletes its votes (ON DELETE CASCADE, as in Lab 10).
CREATE TABLE IF NOT EXISTS votes (
    id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
    user_id     INT UNSIGNED NOT NULL,
    report_id   INT UNSIGNED NOT NULL,
    type        ENUM('confirm', 'dispute') NOT NULL,
    created_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    PRIMARY KEY (id),
    UNIQUE KEY votes_user_report_unique (user_id, report_id),
    KEY votes_report_type (report_id, type),      -- confirm / dispute totals per report
    CONSTRAINT votes_user_fk FOREIGN KEY (user_id) REFERENCES users (id),
    CONSTRAINT votes_report_fk FOREIGN KEY (report_id) REFERENCES reports (id) ON DELETE CASCADE
) ENGINE = InnoDB;

-- Server-side session store (spec 2, 12). The sessions slides warn that the default
-- MemoryStore loses every session on restart and is not for production; Lab 8 kept
-- sessions in MongoDB with connect-mongo. With MySQL, express-session uses the
-- express-mysql-session store, which expects exactly this table and these column names.
CREATE TABLE IF NOT EXISTS sessions (
    session_id  VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
    expires     INT UNSIGNED NOT NULL,
    data        MEDIUMTEXT   COLLATE utf8mb4_bin,
    PRIMARY KEY (session_id)
) ENGINE = InnoDB;