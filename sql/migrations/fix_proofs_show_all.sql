-- ============================================================
-- Fix: Show ALL proofs (pending + reviewed) for managers
-- Run this in Supabase SQL Editor
-- ============================================================

DROP FUNCTION IF EXISTS get_pending_proofs();

-- Manager function: returns ALL proofs with inventory and seller info
CREATE OR REPLACE FUNCTION get_pending_proofs()
RETURNS TABLE (
  id UUID,
  inventory_id UUID,
  seller_id UUID,
  proof_url TEXT,
  status TEXT,
  sale_price NUMERIC,
  notes TEXT,
  reviewed_by UUID,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ,
  item_name TEXT,
  item_type TEXT,
  item_price NUMERIC,
  seller_name TEXT,
  seller_role TEXT
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT
    sp.id,
    sp.inventory_id,
    sp.seller_id,
    sp.proof_url,
    sp.status,
    sp.sale_price,
    sp.notes,
    sp.reviewed_by,
    sp.reviewed_at,
    sp.created_at,
    i.item_name,
    i.type AS item_type,
    i.price AS item_price,
    u.full_name AS seller_name,
    u.role AS seller_role
  FROM sales_proof sp
  LEFT JOIN inventory i ON sp.inventory_id = i.id
  LEFT JOIN users u ON sp.seller_id = u.id
  ORDER BY
    CASE sp.status
      WHEN 'pending_review' THEN 0
      WHEN 'approved' THEN 1
      WHEN 'rejected' THEN 2
    END,
    sp.created_at DESC;
$$;
