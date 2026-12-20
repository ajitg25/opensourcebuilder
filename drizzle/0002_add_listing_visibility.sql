-- Track whether a listed repository is public or private
ALTER TABLE "listings" ADD COLUMN IF NOT EXISTS "is_private" boolean NOT NULL DEFAULT false;
