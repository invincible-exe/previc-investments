-- 1. Add image_url column to inventory table
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS image_url TEXT;

-- 2. Update upsert_inventory to accept image_url
CREATE OR REPLACE FUNCTION upsert_inventory(
  p_shop_id UUID,
  p_item_name TEXT,
  p_type TEXT,
  p_tags JSONB DEFAULT '[]'::jsonb,
  p_quantity INTEGER DEFAULT 1,
  p_image_url TEXT DEFAULT NULL
) RETURNS inventory AS $$
DECLARE
  result inventory;
  v_user_id UUID;
  v_user_role TEXT;
BEGIN
  v_user_id := auth.uid();
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT role INTO v_user_role FROM users WHERE id = v_user_id;
  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'Insufficient permissions';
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

  INSERT INTO inventory (shop_id, item_name, type, tags, quantity, image_url)
  VALUES (p_shop_id, p_item_name, p_type, p_tags, p_quantity, p_image_url)
  ON CONFLICT (shop_id, item_name)
  DO UPDATE SET
    quantity = inventory.quantity + p_quantity,
    image_url = COALESCE(p_image_url, inventory.image_url),
    updated_at = now()
  RETURNING * INTO result;

  INSERT INTO audit_log (user_id, action, table_name, record_id, new_values)
  VALUES (v_user_id, 'upsert_inventory', 'inventory', result.id, jsonb_build_object(
    'item_name', p_item_name,
    'type', p_type,
    'quantity', result.quantity
  ));

  RETURN result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 3. Create storage bucket for inventory images
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'inventory-images',
  'inventory-images',
  true,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- 4. Storage policies
DROP POLICY IF EXISTS "inventory_images_insert" ON storage.objects;
CREATE POLICY "inventory_images_insert" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'inventory-images');

DROP POLICY IF EXISTS "inventory_images_select" ON storage.objects;
CREATE POLICY "inventory_images_select" ON storage.objects
  FOR SELECT USING (bucket_id = 'inventory-images');
