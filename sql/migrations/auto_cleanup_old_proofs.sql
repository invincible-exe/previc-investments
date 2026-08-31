-- ============================================================
-- Auto-cleanup: Approved/rejected proofs older than 7 days
-- Run this in Supabase SQL Editor
-- ============================================================

-- 1. Update get_pending_proofs() to exclude proofs older than 7 days
--    (approved/rejected proofs are auto-hidden after 7 days)

DROP FUNCTION IF EXISTS get_pending_proofs();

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
     OR sp.created_at >= now() - interval '7 days'
  ORDER BY
    CASE sp.status
      WHEN 'pending_review' THEN 0
      WHEN 'approved' THEN 1
      WHEN 'rejected' THEN 2
    END,
    sp.created_at DESC;
$$;

-- 2. Manual cleanup function: permanently delete proofs older than 7 days
--    Managers can call this to free up storage

CREATE OR REPLACE FUNCTION cleanup_old_proofs()
RETURNS INTEGER
LANGUAGE sql
SECURITY DEFINER
AS $$
  WITH deleted AS (
    DELETE FROM sales_proof
    WHERE status IN ('approved', 'rejected')
      AND created_at < now() - interval '7 days'
    RETURNING id
  )
  SELECT count(*) FROM deleted;
$$;

-- 3. Also clean up the associated proof images from storage
--    (Supabase storage files are not auto-deleted by SQL, so we log a note)

COMMENT ON FUNCTION cleanup_old_proofs() IS
  'Deletes approved/rejected proofs older than 7 days. Returns count of deleted rows. Storage files may need manual cleanup.';
