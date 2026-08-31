-- ============================================================
-- Allow managers to record sales (auto-approved)
-- Sellers still require manager review
-- Run this in Supabase SQL Editor
-- ============================================================

DROP FUNCTION IF EXISTS deduct_inventory(UUID, UUID, TEXT, NUMERIC);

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
  v_proof_status TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_user_id != p_seller_id THEN
    RAISE EXCEPTION 'Can only deduct for your own sales';
  END IF;

  SELECT role INTO v_user_role FROM users WHERE id = v_user_id;

  IF v_user_role NOT IN ('seller', 'manager') THEN
    RAISE EXCEPTION 'Only sellers and managers can record sales';
  END IF;

  SELECT shop_id INTO v_seller_shop FROM users WHERE id = p_seller_id;
  IF v_seller_shop IS NULL AND v_user_role = 'seller' THEN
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

  -- Managers auto-approve, sellers get pending_review
  IF v_user_role = 'manager' THEN
    v_proof_status := 'approved';
  ELSE
    v_proof_status := 'pending_review';
  END IF;

  INSERT INTO sales_proof (inventory_id, seller_id, proof_url, status, sale_price, reviewed_by, reviewed_at)
  VALUES (p_inventory_id, p_seller_id, p_proof_url, v_proof_status, p_sale_price,
    CASE WHEN v_user_role = 'manager' THEN v_user_id ELSE NULL END,
    CASE WHEN v_user_role = 'manager' THEN now() ELSE NULL END
  )
  RETURNING * INTO proof_row;

  INSERT INTO audit_log (user_id, action, table_name, record_id, new_values)
  VALUES (v_user_id, 'deduct_inventory', 'inventory', p_inventory_id, jsonb_build_object(
    'previous_quantity', v_current_qty,
    'new_quantity', inventory_row.quantity,
    'proof_id', proof_row.id,
    'auto_approved', v_user_role = 'manager'
  ));

  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
