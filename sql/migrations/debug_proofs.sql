-- ============================================================
-- DEBUG: Check if proofs exist and who can see them
-- Run each query separately in Supabase SQL Editor
-- ============================================================

-- 1. Check if ANY proofs exist in the table
SELECT id, inventory_id, seller_id, proof_url, status, sale_price, created_at
FROM sales_proof
ORDER BY created_at DESC
LIMIT 10;

-- 2. Check what role the current logged-in user has
SELECT id, full_name, role, shop_id FROM users WHERE id = auth.uid();

-- 3. Check if get_my_role() returns 'manager'
SELECT get_my_role();

-- 4. Check all users and their roles
SELECT id, full_name, role, shop_id FROM users;

-- 5. Check all proofs with seller and inventory info
SELECT
  sp.id,
  sp.status,
  sp.proof_url,
  sp.created_at,
  u.full_name AS seller_name,
  i.item_name,
  i.price
FROM sales_proof sp
LEFT JOIN users u ON sp.seller_id = u.id
LEFT JOIN inventory i ON sp.inventory_id = i.id
ORDER BY sp.created_at DESC
LIMIT 10;
