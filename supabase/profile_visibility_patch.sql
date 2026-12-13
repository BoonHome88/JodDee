-- Family Finance / ArmWebb
-- Run once in Supabase SQL Editor.
-- Allows members of the same household to see each other's display names.
-- It does not expose email addresses or any other auth data.

DROP POLICY IF EXISTS ff_profiles_select_household_members ON public.ff_profiles;
CREATE POLICY ff_profiles_select_household_members
ON public.ff_profiles
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.ff_household_members AS viewer
    JOIN public.ff_household_members AS target
      ON target.household_id = viewer.household_id
    WHERE viewer.user_id = auth.uid()
      AND target.user_id = ff_profiles.user_id
  )
);
