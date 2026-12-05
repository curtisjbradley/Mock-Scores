-- One statement keeps the migration atomic even in SQL clients that execute statements separately.
DO $$
BEGIN
ALTER TYPE custom_roster_col_data_type ADD VALUE IF NOT EXISTS 'boolean';
ALTER TABLE custom_roster_column_definitions ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid();
ALTER TABLE custom_roster_column_definitions ADD PRIMARY KEY (id);

CREATE TABLE custom_roster_column_values (
    student_id uuid NOT NULL REFERENCES team_rostered_students(student_id) ON DELETE CASCADE,
    column_id uuid NOT NULL REFERENCES custom_roster_column_definitions(id) ON DELETE CASCADE,
    value jsonb NOT NULL CHECK (jsonb_typeof(value) IN ('string', 'number', 'boolean')),
    PRIMARY KEY (student_id, column_id)
);

    IF EXISTS (SELECT 1 FROM team_rostered_students WHERE custom_data IS NOT NULL AND jsonb_typeof(custom_data) <> 'array') THEN
        RAISE EXCEPTION 'Cannot migrate non-array roster custom_data';
    END IF;
    -- Unmatched and ambiguous legacy field names cannot be associated with a
    -- unique column. Discard those entries rather than recreating definitions.
    IF EXISTS (
        SELECT 1 FROM team_rostered_students s
        JOIN teams t ON t.id=s.team_id
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.custom_data, '[]'::jsonb)) e
        WHERE (SELECT count(*) FROM custom_roster_column_definitions c
               WHERE c.tournament_id=t.tournament_id AND c.column_name=e->>'field') = 1
          AND (e->'value' IS NULL OR jsonb_typeof(e->'value') NOT IN ('string', 'number', 'boolean'))
    ) THEN
        RAISE EXCEPTION 'Cannot migrate a mapped roster value that is missing or non-scalar';
    END IF;

    IF EXISTS (
        SELECT 1 FROM team_rostered_students s
        JOIN teams t ON t.id=s.team_id
        CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.custom_data, '[]'::jsonb)) e
        WHERE (SELECT count(*) FROM custom_roster_column_definitions c
               WHERE c.tournament_id=t.tournament_id AND c.column_name=e->>'field') = 1
        GROUP BY s.student_id, e->>'field' HAVING count(*) > 1
    ) THEN
        RAISE EXCEPTION 'Cannot migrate duplicate mapped roster custom_data fields';
    END IF;

    INSERT INTO custom_roster_column_values (student_id, column_id, value)
    SELECT s.student_id, c.id, e->'value'
    FROM team_rostered_students s
    JOIN teams t ON t.id=s.team_id
    CROSS JOIN LATERAL jsonb_array_elements(COALESCE(s.custom_data, '[]'::jsonb)) e
    JOIN custom_roster_column_definitions c ON c.tournament_id=t.tournament_id AND c.column_name=e->>'field'
    WHERE (SELECT count(*) FROM custom_roster_column_definitions matching
           WHERE matching.tournament_id=t.tournament_id AND matching.column_name=e->>'field') = 1;

ALTER TABLE team_rostered_students DROP COLUMN custom_data;
END $$;
