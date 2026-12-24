-- Light training days keep their own "Previous". Everything logged before this counts as heavy.
ALTER TABLE public.training_options ADD COLUMN light boolean NOT NULL DEFAULT false;
ALTER TABLE public.workout_sessions ADD COLUMN light boolean NOT NULL DEFAULT false;
