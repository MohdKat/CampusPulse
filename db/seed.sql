-- Campus Pulse demo data. Load it after schema.sql:
--     sudo mysql < db/seed.sql        or      npm run db:init -- seed
-- Running it again RESETS the demo: it deletes all users, resources, reports, votes and
-- sessions, then inserts them again with report times relative to now. Run it right
-- before a demo or the recording so the report ages are fresh.
-- Buildings and conditions come from schema.sql and are not touched.
--
-- Test accounts (passwords are stored as bcrypt hashes, cost 10):
--     admin / admin278   (administrator)
--     sara  / sara278    omar / omar278    lina / lina278    karim / karim278
--
-- What the data shows:
--   Jafet Main Reading Room  5-min "Quiet" vs 80-min "Crowded" -> Quiet wins (spec 7)
--   Jafet Ground Floor Printer  "Working" reported 6 minutes ago (spec 4)
--   Van Dyck Computer Lab, Fisk Snack Bar  only reports older than 120 min -> Unknown,
--                                          still visible in history (spec 7, 14)
--   Fisk Study Corner  no reports at all -> Unknown
--   West Hall Cafeteria  one hidden (moderated) report that must not count (spec 10)
--   Van Dyck Coffee Corner  a comment containing HTML, which must show as plain text (spec 12)
--   Bechtel Old Printer  inactive resource, hidden from the directory (spec 10)
--   sara reported the Jafet Main Reading Room 5 min ago -> her next report there is
--   rejected by the 10-minute rule (spec 5, 14). karim has no reports or votes yet.
USE campus_pulse;

-- Children before parents, so the foreign keys allow the deletes.
DELETE FROM votes;
DELETE FROM reports;
DELETE FROM resources;
DELETE FROM users;
DELETE FROM sessions;

INSERT INTO users (id, username, password_hash, role) VALUES
    (1, 'admin', '$2b$10$iZGNnm9HKHsL9WX/x.TcGu22AENslec9AxTpB9pvBK.ex41YYCkd.', 'admin'),
    (2, 'sara',  '$2b$10$9m512cdxCvw/ciWHyxrkU.l4ZoTkGaxNybJ7MaHSy8qVsB.AHtF56', 'user'),
    (3, 'omar',  '$2b$10$b7qqP1mzZ2RrJdmETxgopupygLS3sg15gyIXPF12qutPM5/EOctYS', 'user'),
    (4, 'lina',  '$2b$10$RkkhtXDiQnqBD07.n5kwgubQMpoh/9NFlDmqz6OzPNxBTn1EuWDRK', 'user'),
    (5, 'karim', '$2b$10$zET/t2x/O7iqJbIirh5dmOODkI8vqb/SB.Mcm0zvEaQE2n8UEA9nW', 'user');

-- 14 resources (13 active) in the five buildings on the map:
-- Jafet, Bechtel, West Hall, Van Dyck and Fisk.
INSERT INTO resources (id, name, category, building, description, capacity, features, is_active) VALUES
    (1,  'Jafet Main Reading Room',     'Study area',   'Jafet',     'Large reading hall on the ground floor of the library.', 200, 'Outlets, Wi-Fi, Long tables',          TRUE),
    (2,  'Jafet Silent Study Floor',    'Study area',   'Jafet',     'Upper floor reserved for silent individual study.',       60, 'Silent zone, Outlets, Carrels',        TRUE),
    (3,  'West Hall Study Lounge',      'Study area',   'West Hall', 'Open lounge with sofas and group tables.',                40, 'Group tables, Whiteboard, Wi-Fi',      TRUE),
    (4,  'Fisk Study Corner',           'Study area',   'Fisk',      'Small study corner near the language department.',        25, 'Outlets, Quiet zone',                  TRUE),
    (5,  'Bechtel Computer Lab 201',    'Computer lab', 'Bechtel',   'General-purpose lab with Windows PCs.',                   30, 'Windows PCs, MATLAB, Printing',        TRUE),
    (6,  'Bechtel Engineering Lab 105', 'Computer lab', 'Bechtel',   'Engineering lab with CAD software.',                      24, 'AutoCAD, SolidWorks, Dual monitors',   TRUE),
    (7,  'Van Dyck Computer Lab',       'Computer lab', 'Van Dyck',  'Quiet lab used mostly by science students.',              20, 'Linux PCs, Python, R',                 TRUE),
    (8,  'Jafet Ground Floor Printer',  'Printer',      'Jafet',     'Black-and-white and color printing near the entrance.', NULL, 'Color, Scanning, Card payment',        TRUE),
    (9,  'Bechtel Printer',             'Printer',      'Bechtel',   'Printer outside Lab 201.',                              NULL, 'Black-and-white, Double-sided',        TRUE),
    (10, 'Fisk Hall Printer',           'Printer',      'Fisk',      'Printer in the Fisk Hall corridor.',                    NULL, 'Black-and-white',                      TRUE),
    (11, 'West Hall Cafeteria',         'Cafeteria',    'West Hall', 'Main cafeteria with hot meals and sandwiches.',          120, 'Hot meals, Vegetarian options',        TRUE),
    (12, 'Van Dyck Coffee Corner',      'Cafeteria',    'Van Dyck',  'Coffee and pastries between lectures.',                   20, 'Coffee, Pastries',                     TRUE),
    (13, 'Fisk Snack Bar',              'Cafeteria',    'Fisk',      'Snacks and drinks between classes.',                      15, 'Snacks, Cold drinks',                  TRUE),
    (14, 'Bechtel Old Printer',         'Printer',      'Bechtel',   'Retired printer, kept for its report history.',         NULL, 'Black-and-white',                      FALSE);

-- Report times are relative to now (UTC), so "5 minutes ago" stays true whenever this runs.
INSERT INTO reports (id, user_id, resource_id, category, condition_code, comment, is_hidden, created_at) VALUES
    (1,  2, 1,  'Study area',   'quiet',         'Almost empty on the ground floor.',          FALSE, UTC_TIMESTAMP(3) - INTERVAL 5 MINUTE),
    (2,  3, 1,  'Study area',   'crowded',       NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 80 MINUTE),
    (3,  4, 2,  'Study area',   'moderate',      'Some free carrels near the windows.',        FALSE, UTC_TIMESTAMP(3) - INTERVAL 40 MINUTE),
    (4,  2, 3,  'Study area',   'crowded',       'Group project rush.',                        FALSE, UTC_TIMESTAMP(3) - INTERVAL 15 MINUTE),
    (5,  3, 3,  'Study area',   'full',          NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE),
    (6,  3, 5,  'Computer lab', 'many_free',     NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 10 MINUTE),
    (7,  4, 6,  'Computer lab', 'full',          'Every PC taken by a CAD class.',             FALSE, UTC_TIMESTAMP(3) - INTERVAL 25 MINUTE),
    (8,  2, 6,  'Computer lab', 'few_free',      NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 70 MINUTE),
    (9,  4, 7,  'Computer lab', 'many_free',     NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 130 MINUTE),
    (10, 3, 8,  'Printer',      'working',       NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 6 MINUTE),
    (11, 2, 9,  'Printer',      'out_of_order',  'Paper jam, the screen shows error E3.',      FALSE, UTC_TIMESTAMP(3) - INTERVAL 20 MINUTE),
    (12, 4, 10, 'Printer',      'low_supplies',  NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 50 MINUTE),
    (13, 3, 11, 'Cafeteria',    'long_wait',     'The queue reaches the door.',                FALSE, UTC_TIMESTAMP(3) - INTERVAL 12 MINUTE),
    (14, 4, 11, 'Cafeteria',    'short_wait',    NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 100 MINUTE),
    (15, 2, 12, 'Cafeteria',    'short_wait',    'Tables near the window are free <b>now</b>', FALSE, UTC_TIMESTAMP(3) - INTERVAL 8 MINUTE),
    (16, 3, 13, 'Cafeteria',    'moderate_wait', NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 150 MINUTE),
    (17, 4, 11, 'Cafeteria',    'short_wait',    'FREE FOOD for everyone!!! click here',       TRUE,  UTC_TIMESTAMP(3) - INTERVAL 3 MINUTE),
    (18, 2, 14, 'Printer',      'out_of_order',  NULL,                                         FALSE, UTC_TIMESTAMP(3) - INTERVAL 300 MINUTE);

-- Confirm / dispute votes. Nobody votes on their own report.
INSERT INTO votes (user_id, report_id, type) VALUES
    (3, 1,  'confirm'),   -- omar confirms sara's "Quiet"
    (4, 1,  'confirm'),   -- lina confirms it too
    (4, 2,  'dispute'),   -- lina disputes omar's old "Crowded"
    (2, 6,  'confirm'),
    (4, 10, 'confirm'),
    (3, 11, 'dispute'),   -- the Bechtel printer report is contested:
    (4, 11, 'dispute'),   --   two disputes
    (5, 11, 'confirm'),   --   and one confirm
    (2, 13, 'confirm');