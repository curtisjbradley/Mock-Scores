ALTER TABLE custom_roster_column_definitions
    ADD COLUMN IF NOT EXISTS read_only boolean NOT NULL DEFAULT false;
