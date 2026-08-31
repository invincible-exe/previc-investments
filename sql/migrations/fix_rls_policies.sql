-- ============================================================
-- Fix: Ensure deduct_inventory bypasses RLS with SECURITY DEFINER
-- ============================================================

-- Recreate deduct_inventory with SECURITY DEFINER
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

  SELECT role INTO v_user_role FROM users WHERE id = v_user_id;
  IF v_user_role != 'seller' THEN
    RAISE EXCEPTION 'Only sellers can record sales';
  END IF;

  SELECT shop_id INTO v_seller_shop FROM users WHERE id = p_seller_id;
  IF v_seller_shop IS NULL THEN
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
-- Fix: Drop and recreate ALL sales_proof policies to be safe
-- ============================================================
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'sales_proof'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON sales_proof', r.policyname);
  END LOOP;
END $$;

-- Sellers can insert their own proofs
CREATE POLICY "proof_seller_insert" ON sales_proof FOR INSERT
  WITH CHECK (seller_id = auth.uid());

-- Sellers can see their own proofs
CREATE POLICY "proof_seller_select_own" ON sales_proof FOR SELECT
  USING (seller_id = auth.uid());

-- Managers can do everything with proofs
CREATE POLICY "proof_manager_all" ON sales_proof FOR ALL
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager'));

-- ============================================================
-- Fix: Recreate upsert_inventory with SECURITY DEFINER
-- ============================================================
CREATE OR REPLACE FUNCTION upsert_inventory(
  p_shop_id UUID,
  p_item_name TEXT,
  p_type TEXT,
  p_tags JSONB DEFAULT '[]'::jsonb,
  p_quantity INTEGER DEFAULT 1,
  p_image_url TEXT DEFAULT NULL,
  p_price NUMERIC DEFAULT 0
) RETURNS inventory AS $$
DECLARE
  result inventory;
  v_user_id UUID;
  v_user_role TEXT;
  v_user_shop_id UUID;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role, shop_id INTO v_user_role, v_user_shop_id FROM users WHERE id = v_user_id;
  IF v_user_role IS NULL OR v_user_role = 'pending' THEN
    RAISE EXCEPTION 'Insufficient permissions';
  END IF;

  IF v_user_role = 'seller' THEN
    IF v_user_shop_id IS NULL THEN
      RAISE EXCEPTION 'Seller must be assigned to a shop';
    END IF;
    IF v_user_shop_id != p_shop_id THEN
      RAISE EXCEPTION 'Sellers can only add items to their assigned shop';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM shops WHERE id = p_shop_id) THEN
    RAISE EXCEPTION 'Shop does not exist';
  END IF;

  IF length(p_item_name) < 1 OR length(p_item_name) > 200 THEN
    RAISE EXCEPTION 'Item name must be 1-200 characters';
  END IF;

  IF p_type NOT IN ('electronics', 'clothing', 'grocery', 'accessories', 'general') THEN
    RAISE EXCEPTION 'Invalid item type';
  END IF;

  IF jsonb_typeof(p_tags) != 'array' THEN
    RAISE EXCEPTION 'Tags must be a JSON array';
  END IF;

  IF p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 999999 THEN
    RAISE EXCEPTION 'Quantity must be between 1 and 999999';
  END IF;

  INSERT INTO inventory (shop_id, item_name, type, tags, quantity, image_url, price, created_by)
  VALUES (p_shop_id, p_item_name, p_type, p_tags, p_quantity, p_image_url, p_price, v_user_id)
  ON CONFLICT (shop_id, item_name)
  DO UPDATE SET
    quantity = inventory.quantity + p_quantity,
    image_url = COALESCE(p_image_url, inventory.image_url),
    price = CASE WHEN p_price > 0 THEN p_price ELSE inventory.price END,
    updated_at = now()
  RETURNING * INTO result;

  INSERT INTO audit_log (user_id, action, table_name, record_id, new_values)
  VALUES (v_user_id, 'upsert_inventory', 'inventory', result.id, jsonb_build_object(
    'item_name', p_item_name,
    'type', p_type,
    'quantity', result.quantity,
    'price', result.price
  ));

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- Fix: Ensure storage bucket exists
-- ============================================================
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM storage.buckets WHERE name = 'sale-proofs'
  ) THEN
    INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    VALUES (
      'sale-proofs',
      'sale-proofs',
      true,
      10485760,
      ARRAY['image/jpeg', 'image/png', 'image/webp']::text[]
    );
  END IF;
END $$;

-- Storage policy: allow authenticated users to upload to proofs folder
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND policyname LIKE '%proof%'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON storage.objects', r.policyname);
  END LOOP;
END $$;

CREATE POLICY "Allow authenticated uploads to sale-proofs"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'sale-proofs'
  AND auth.role() = 'authenticated'
);

CREATE POLICY "Allow public read from sale-proofs"
ON storage.objects FOR SELECT
USING (bucket_id = 'sale-proofs');
