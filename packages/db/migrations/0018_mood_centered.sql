-- Mood moves from 1 to 5 to -2 to 2, centred on 0 ("okay").
UPDATE "measurement" SET "value" = "value" - 3 WHERE "metric" = 'mood';
