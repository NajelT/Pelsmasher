-- Warm-up sets are marked by hand; everything logged before this counts as working.
ALTER TABLE public.logged_sets ADD COLUMN working boolean NOT NULL DEFAULT true;
