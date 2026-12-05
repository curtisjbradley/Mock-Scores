-- Run against the database where migration 005 failed, before retrying it.
-- Counts only: this does not expose student names or stored values.
WITH entries AS (
    SELECT t.tournament_id, e AS entry
    FROM team_rostered_students s
    JOIN teams t ON t.id = s.team_id
    CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(s.custom_data) = 'array'
             THEN s.custom_data ELSE '[]'::jsonb END
    ) e
), classified AS (
    SELECT entry, (SELECT count(*) FROM custom_roster_column_definitions c
                   WHERE c.tournament_id = entries.tournament_id
                     AND c.column_name = entry->>'field') AS matches
    FROM entries
)
SELECT CASE
         WHEN entry->'value' IS NULL OR jsonb_typeof(entry->'value') NOT IN ('string', 'number', 'boolean') THEN 'missing or non-scalar value'
         WHEN matches = 0 THEN 'no matching column'
         WHEN matches > 1 THEN 'multiple matching columns'
       END AS reason,
       count(*) AS entries
FROM classified
WHERE entry->'value' IS NULL
   OR jsonb_typeof(entry->'value') NOT IN ('string', 'number', 'boolean')
   OR matches <> 1
GROUP BY reason;
