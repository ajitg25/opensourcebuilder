-- Add optional X (Twitter) handle for builder collaboration outreach
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "x_handle" text;
