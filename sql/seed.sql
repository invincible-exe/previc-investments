-- ============================================================
-- SEED DATA — Idempotent (safe to re-run)
-- Run AFTER: schema.sql
-- ============================================================

-- ============================================================
-- 1. FIX INFINITE RECURSION IN RLS POLICIES
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;

DROP POLICY IF EXISTS "users_select_own" ON public.users;
DROP POLICY IF EXISTS "users_select_manager" ON public.users;
DROP POLICY IF EXISTS "users_insert" ON public.users;
DROP POLICY IF EXISTS "users_update_own" ON public.users;

CREATE POLICY "users_select_own" ON public.users
  FOR SELECT USING (id = auth.uid());

CREATE POLICY "users_select_manager" ON public.users
  FOR SELECT USING (public.get_my_role() = 'manager');

CREATE POLICY "users_insert" ON public.users
  FOR INSERT WITH CHECK (id = auth.uid());

CREATE POLICY "users_update_own" ON public.users
  FOR UPDATE USING (id = auth.uid());

-- ============================================================
-- 2. SHOPS
-- ============================================================
INSERT INTO shops (id, name, location) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Shop 1', 'Main Street'),
  ('a0000000-0000-0000-0000-000000000002', 'Shop 2', 'Market Road')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  location = EXCLUDED.location;

-- ============================================================
-- 3. USERS (look up auth user IDs dynamically)
-- ============================================================
DO $$
DECLARE
  v_owner_id UUID;
  v_seller1_id UUID;
  v_seller2_id UUID;
BEGIN
  SELECT id INTO v_owner_id FROM auth.users WHERE email = 'owner@shop.com';
  SELECT id INTO v_seller1_id FROM auth.users WHERE email = 'seller1@shop.com';
  SELECT id INTO v_seller2_id FROM auth.users WHERE email = 'seller2@shop.com';

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO users (id, full_name, role, shop_id)
    VALUES (v_owner_id, 'Owner', 'manager', NULL)
    ON CONFLICT (id) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      shop_id = EXCLUDED.shop_id;
  END IF;

  IF v_seller1_id IS NOT NULL THEN
    INSERT INTO users (id, full_name, role, shop_id)
    VALUES (v_seller1_id, 'Seller 1', 'manager', NULL)
    ON CONFLICT (id) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      shop_id = EXCLUDED.shop_id;
  END IF;

  IF v_seller2_id IS NOT NULL THEN
    INSERT INTO users (id, full_name, role, shop_id)
    VALUES (v_seller2_id, 'Seller 2', 'seller', 'a0000000-0000-0000-0000-000000000001')
    ON CONFLICT (id) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      role = EXCLUDED.role,
      shop_id = EXCLUDED.shop_id;
  END IF;
END $$;
