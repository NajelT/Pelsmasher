-- The weight wheel's step the user chose for this exercise; empty means the app's general setting.
ALTER TABLE public.exercises ADD COLUMN weight_step numeric(5,2);
