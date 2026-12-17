
CREATE OR REPLACE FUNCTION private.v67_handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  r text;
BEGIN
  r := COALESCE(new.raw_app_meta_data ->> 'app_role', 'member');

  IF r NOT IN ('admin', 'executive', 'treasurer', 'registrar', 'collector', 'auditor', 'member') THEN
    r := 'member';
  END IF;

  INSERT INTO public.v67_profiles (user_id, display_name, app_role, is_active)
  VALUES (
    new.id,
    COALESCE(new.raw_user_meta_data ->> 'display_name', new.raw_user_meta_data ->> 'name'),
    r,
    true
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN new;
END;
$function$;
