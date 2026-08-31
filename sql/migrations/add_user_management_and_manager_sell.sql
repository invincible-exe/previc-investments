-- ============================================================
-- MIGRATION: User Management + Manager Sell Permission
-- Run this in the Supabase SQL Editor
-- ============================================================

-- ============================================================
-- 1. DELETE USER FUNCTION
-- Allows managers to permanently delete users from both
-- auth.users and public.users (cascading to all related data)
-- ============================================================
CREATE OR REPLACE FUNCTION delete_user_by_id(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
-- Run as postgres (superuser) so we can delete from auth.users
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  -- Only managers can delete users
  SELECT role INTO v_caller_role
  FROM public.users
  WHERE id = auth.uid();

  IF v_caller_role IS NOT DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'Only managers can delete users';
  END IF;

  -- Prevent deleting yourself
  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete your own account';
  END IF;

  -- Delete from auth.users (cascades to public.users via FK)
  DELETE FROM auth.users WHERE id = p_user_id;

  -- Note: auth.users -> public.users ON DELETE CASCADE
  -- public.users -> sales_proof ON DELETE CASCADE
  -- public.users -> inventory.created_by ON DELETE SET NULL
  -- public.users -> sales_proof.reviewed_by ON DELETE SET NULL
  -- auth.users -> audit_log.user_id ON DELETE SET NULL
END;
$$;

-- ============================================================
-- 2. UPDATE DEDUCT INVENTORY — Allow managers to sell
-- Previously only sellers could record sales.
-- Now both sellers and managers can deduct inventory.
-- ============================================================
CREATE OR REPLACE FUNCTION deduct_inventory(
  p_inventory_id UUID,
  p_seller_id UUID,
  p_proof_url TEXT,
  p_sale_price NUMERIC DEFAULT 0
) RETURNS TABLE(inventory_row inventory, proof_row sales_proof) AS $$
DECLARE
  v_current_qty INTEGER;
  v_user_id UUID;
  v_user_role TEXT;
  v_seller_shop UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_user_id != p_seller_id THEN
    RAISE EXCEPTION 'Can only deduct for your own sales';
  END IF;

  SELECT role, shop_id INTO v_user_role, v_seller_shop
  FROM users WHERE id = v_user_id;

  -- Allow both sellers and managers to record sales
  IF v_user_role NOT IN ('seller', 'manager') THEN
    RAISE EXCEPTION 'Only sellers and managers can record sales';
  END IF;

  -- Sellers must be assigned to a shop; managers can sell from any shop
  IF v_user_role = 'seller' AND v_seller_shop IS NULL THEN
    RAISE EXCEPTION 'Seller must be assigned to a shop';
  END IF;

  IF p_proof_url IS NULL OR length(p_proof_url) < 1 THEN
    RAISE EXCEPTION 'Proof URL is required';
  END IF;

  SELECT quantity INTO v_current_qty
  FROM inventory
  WHERE id = p_inventory_id;

  IF v_current_qty IS NULL OR v_current_qty <= 0 THEN
    RAISE EXCEPTION 'Insufficient stock';
  END IF;

  UPDATE inventory
  SET quantity = quantity - 1, updated_at = now()
  WHERE id = p_inventory_id
  RETURNING * INTO inventory_row;

  INSERT INTO sales_proof (inventory_id, seller_id, proof_url, status, sale_price)
  VALUES (p_inventory_id, p_seller_id, p_proof_url, 'pending_review', p_sale_price)
  RETURNING * INTO proof_row;

  INSERT INTO audit_log (user_id, action, table_name, record_id, new_values)
  VALUES (v_user_id, 'deduct_inventory', 'inventory', p_inventory_id, jsonb_build_object(
    'previous_quantity', v_current_qty,
    'new_quantity', inventory_row.quantity,
    'proof_id', proof_row.id
  ));

  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- 3. GRANT EXECUTE to authenticated users
-- ============================================================
GRANT EXECUTE ON FUNCTION delete_user_by_id(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION deduct_inventory(UUID, UUID, TEXT, NUMERIC) TO authenticated;

-- ============================================================
-- 4. Add delete policy for managers on users table
-- ============================================================
CREATE POLICY "users_manager_delete" ON users FOR DELETE
  USING (get_my_role() = 'manager');
