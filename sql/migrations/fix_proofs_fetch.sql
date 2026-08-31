-- ============================================================
-- Fix: Create a function to fetch proofs that bypasses RLS join issues
-- Run this in Supabase SQL Editor
-- ============================================================

-- Function for managers to get all pending proofs
CREATE OR REPLACE FUNCTION get_pending_proofs()
RETURNS SETOF sales_proof
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT sp.*
  FROM sales_proof sp
  WHERE sp.status = 'pending_review'
  ORDER BY sp.created_at DESC;
$$;

-- Function for sellers to get their own proofs
CREATE OR REPLACE FUNCTION get_my_proofs(p_seller_id UUID)
RETURNS SETOF sales_proof
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT sp.*
  FROM sales_proof sp
  WHERE sp.seller_id = p_seller_id
  ORDER BY sp.created_at DESC;
$$;
