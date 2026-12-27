-- Allow 'Floating' alongside the original 'Loose' and 'Fixed' values.
-- Keeping 'Loose' means any existing rows stay valid.
ALTER TABLE public.setups
  DROP CONSTRAINT IF EXISTS setups_sprocket_carrier_type_check;

ALTER TABLE public.setups
  ADD CONSTRAINT setups_sprocket_carrier_type_check
    CHECK (sprocket_carrier_type IN ('Loose', 'Fixed', 'Floating'));

notify pgrst, 'reload schema';
