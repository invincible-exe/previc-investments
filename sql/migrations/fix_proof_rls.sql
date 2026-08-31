-- ============================================================
-- Fix: Simplify proof RLS so managers can see all pending proofs
-- Run this in Supabase SQL Editor
-- ============================================================

-- Drop ALL existing sales_proof policies
DO $$ DECLARE r RECORD; BEGIN
  FOR r IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sales_proof' LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON sales_proof', r.policyname);
  END LOOP;
END $$;

-- Sellers can insert their own proofs
CREATE POLICY "proof_seller_insert" ON sales_proof FOR INSERT
  WITH CHECK (seller_id = auth.uid());

-- Sellers can see their own proofs
CREATE POLICY "proof_seller_select_own" ON sales_proof FOR SELECT
  USING (seller_id = auth.uid());

-- Managers can SELECT all proofs
CREATE POLICY "proof_manager_select_all" ON sales_proof FOR SELECT
  USING (get_my_role() = 'manager');

-- Managers can UPDATE all proofs (approve/reject)
CREATE POLICY "proof_manager_update_all" ON sales_proof FOR UPDATE
  USING (get_my_role() = 'manager');

-- Ensure managers can read users table (for seller names in joins)
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE policyname = 'users_manager_read_all' AND tablename = 'users'
  ) THEN
    CREATE POLICY "users_manager_read_all" ON users FOR SELECT
      USING (get_my_role() = 'manager');
  END IF;
END $$;
