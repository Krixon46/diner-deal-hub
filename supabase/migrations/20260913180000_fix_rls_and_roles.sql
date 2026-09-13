-- Fix handle_new_user() to assign admin/manager roles based on email or metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _role TEXT;
  _email TEXT;
  _is_admin BOOLEAN;
BEGIN
  INSERT INTO public.profiles (id, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.raw_user_meta_data->>'phone'
  )
  ON CONFLICT (id) DO NOTHING;

  _role := COALESCE(NEW.raw_user_meta_data->>'role', 'staff');
  _email := COALESCE(NEW.email, '');
  _is_admin := (_role = 'admin') OR (_email ILIKE '%admin%') OR (_email ILIKE '%manager%');

  IF _is_admin THEN
    -- Grant admin, manager, and staff roles
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
      ON CONFLICT (user_id, role) DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'manager')
      ON CONFLICT (user_id, role) DO NOTHING;
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff')
      ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    -- Grant staff role only
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'staff')
      ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- Allow authenticated users to insert their OWN roles (needed for role sync on sign-in)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE policyname = 'roles_insert_own' AND tablename = 'user_roles'
  ) THEN
    CREATE POLICY "roles_insert_own" ON public.user_roles FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid());
  END IF;
END
$$;

-- Grant INSERT permission on user_roles to authenticated (the GRANT was missing - only SELECT was granted)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_roles TO authenticated;
