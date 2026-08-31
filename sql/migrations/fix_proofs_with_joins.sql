-- ============================================================
-- Fix: Updated functions with joined data (seller name, item name, price)
-- Run this in Supabase SQL Editor
-- ============================================================

-- Drop old functions first
DROP FUNCTION IF EXISTS get_pending_proofs();
DROP FUNCTION IF EXISTS get_my_proofs(UUID);

-- Manager function: returns pending proofs with inventory and seller info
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
  WHERE sp.status = 'pending_review'
  ORDER BY sp.created_at DESC;
$$;

-- Seller function: returns their proofs with inventory info
CREATE OR REPLACE FUNCTION get_my_proofs(p_seller_id UUID)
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
  WHERE sp.seller_id = p_seller_id
  ORDER BY sp.created_at DESC;
$$;
