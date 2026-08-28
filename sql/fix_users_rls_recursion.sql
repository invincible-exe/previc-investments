-- ============================================================
-- FIX: Infinite recursion in users RLS policies
-- The "users_select_manager" policy queries the users table
-- from within a policy ON the users table, causing infinite
-- recursion. Fix: replace with a direct auth.uid() check
-- using a SECURITY DEFINER helper function.
-- ============================================================

-- 1. Create a helper function that bypasses RLS to check role
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;

-- 2. Drop the recursive policies
DROP POLICY IF EXISTS "users_select_own" ON public.users;
DROP POLICY IF EXISTS "users_select_manager" ON public.users;
DROP POLICY IF EXISTS "users_insert" ON public.users;
DROP POLICY IF EXISTS "users_update_own" ON public.users;

-- 3. Recreate non-recursive policies
-- Anyone authenticated can read their own row
CREATE POLICY "users_select_own" ON public.users
  FOR SELECT USING (id = auth.uid());

-- Managers can read all user rows (uses SECURITY DEFINER function, no recursion)
CREATE POLICY "users_select_manager" ON public.users
  FOR SELECT USING (public.get_my_role() = 'manager');

-- Users can insert their own row
CREATE POLICY "users_insert" ON public.users
  FOR INSERT WITH CHECK (id = auth.uid());

-- Users can update their own row
CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE USING (id = auth.uid());
