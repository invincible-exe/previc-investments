-- ============================================================
-- PreviC Investments — IDEMPOTENT Schema
-- Safe to re-run at any time.
-- ============================================================

-- ============================================================
-- PHASE 1: TEAR DOWN (dynamic SQL so every drop is safe)
-- ============================================================

DO $teardown$
DECLARE
  r RECORD;
BEGIN
  -- Drop all triggers on our tables
  FOR r IN
    SELECT trigger_name, event_object_table
    FROM information_schema.triggers
    WHERE event_object_schema = 'public'
      AND event_object_table IN ('shops','users','inventory','sales_proof','audit_log','rate_limits')
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', r.trigger_name, r.event_object_table);
  END LOOP;

  -- Drop all policies on our tables
  FOR r IN
    SELECT policyname, tablename
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN ('shops','users','inventory','sales_proof','audit_log','rate_limits')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON %I', r.policyname, r.tablename);
  END LOOP;

  -- Drop all views
  FOR r IN
    SELECT viewname
    FROM pg_views
    WHERE schemaname = 'public'
      AND viewname IN ('manager_audit_view', 'inventory_stats')
  LOOP
    EXECUTE format('DROP VIEW IF EXISTS %I CASCADE', r.viewname);
  END LOOP;

  -- Disable RLS on all tables (must happen before DROP)
  EXECUTE 'ALTER TABLE IF EXISTS rate_limits  DISABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE IF EXISTS audit_log   DISABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE IF EXISTS sales_proof DISABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE IF EXISTS inventory   DISABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE IF EXISTS users       DISABLE ROW LEVEL SECURITY';
  EXECUTE 'ALTER TABLE IF EXISTS shops       DISABLE ROW LEVEL SECURITY';

  -- Drop tables in reverse dependency order
  EXECUTE 'DROP TABLE IF EXISTS audit_log   CASCADE';
  EXECUTE 'DROP TABLE IF EXISTS rate_limits CASCADE';
  EXECUTE 'DROP TABLE IF EXISTS sales_proof CASCADE';
  EXECUTE 'DROP TABLE IF EXISTS inventory   CASCADE';
  EXECUTE 'DROP TABLE IF EXISTS users       CASCADE';
  EXECUTE 'DROP TABLE IF EXISTS shops       CASCADE';

  -- Drop functions (use pg_proc to find exact signatures)
  FOR r IN
    SELECT oid::regprocedure AS sig
    FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace
      AND proname IN (
        'update_updated_at',
        'audit_trigger_function',
        'upsert_inventory',
        'deduct_inventory',
        'check_rate_limit',
        'cleanup_expired_sessions'
      )
  LOOP
    EXECUTE format('DROP FUNCTION IF EXISTS %s CASCADE', r.sig);
  END LOOP;

END $teardown$;

-- ============================================================
-- PHASE 2: CREATE (clean slate guaranteed)
-- ============================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================
-- SHOPS
-- ============================================================
CREATE TABLE shops (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL CHECK (length(name) >= 1 AND length(name) <= 100),
  location TEXT CHECK (location IS NULL OR length(location) <= 255),
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- USERS
-- ============================================================
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL CHECK (length(full_name) >= 1 AND length(full_name) <= 100),
  role TEXT NOT NULL DEFAULT 'seller' CHECK (role IN ('manager', 'seller')),
  shop_id UUID REFERENCES shops(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- INVENTORY
-- ============================================================
CREATE TABLE inventory (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  item_name TEXT NOT NULL CHECK (length(item_name) >= 1 AND length(item_name) <= 200),
  type TEXT NOT NULL DEFAULT 'general'
    CHECK (type IN ('electronics', 'clothing', 'grocery', 'accessories', 'general')),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0 AND quantity <= 999999),
  tags JSONB DEFAULT '[]'::jsonb,
  price NUMERIC(12,2) DEFAULT 0 CHECK (price >= 0),
  image_url TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now(),
  UNIQUE (shop_id, item_name)
);

-- ============================================================
-- SALES PROOF
-- ============================================================
CREATE TABLE sales_proof (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  inventory_id UUID NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  proof_url TEXT NOT NULL CHECK (proof_url ~ '^https?://'),
  status TEXT NOT NULL DEFAULT 'pending_review'
    CHECK (status IN ('pending_review', 'approved', 'rejected')),
  sale_price NUMERIC(12,2) DEFAULT 0 CHECK (sale_price >= 0),
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- AUDIT LOG
-- ============================================================
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  table_name TEXT NOT NULL,
  record_id UUID,
  old_values JSONB,
  new_values JSONB,
  ip_address INET,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- RATE LIMITS
-- ============================================================
CREATE TABLE rate_limits (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  identifier TEXT NOT NULL,
  action TEXT NOT NULL,
  count INTEGER DEFAULT 1,
  window_start TIMESTAMPTZ DEFAULT now(),
  created_at TIMESTAMPTZ DEFAULT now()
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_audit_log_user      ON audit_log(user_id);
CREATE INDEX idx_audit_log_action    ON audit_log(action);
CREATE INDEX idx_audit_log_created   ON audit_log(created_at DESC);
CREATE INDEX idx_audit_log_table     ON audit_log(table_name);

CREATE INDEX idx_rate_limits_identifier ON rate_limits(identifier, action);
CREATE INDEX idx_rate_limits_window     ON rate_limits(window_start);

CREATE INDEX idx_inventory_shop      ON inventory(shop_id);
CREATE INDEX idx_inventory_type      ON inventory(type);
CREATE INDEX idx_inventory_quantity  ON inventory(quantity);
CREATE INDEX idx_inventory_shop_type ON inventory(shop_id, type);

CREATE INDEX idx_sales_proof_status  ON sales_proof(status);
CREATE INDEX idx_sales_proof_seller  ON sales_proof(seller_id);
CREATE INDEX idx_sales_proof_created ON sales_proof(created_at DESC);
CREATE INDEX idx_sales_proof_seller_status ON sales_proof(seller_id, status);

CREATE INDEX idx_users_role_shop ON users(role, shop_id);

CREATE INDEX idx_pending_proofs ON sales_proof(created_at)
  WHERE status = 'pending_review';
CREATE INDEX idx_low_stock ON inventory(quantity)
  WHERE quantity <= 5 AND quantity > 0;
CREATE INDEX idx_out_of_stock ON inventory(quantity)
  WHERE quantity = 0;

-- ============================================================
-- FUNCTIONS
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION audit_trigger_function()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO audit_log (user_id, action, table_name, record_id, new_values)
    VALUES (auth.uid(), 'INSERT', TG_TABLE_NAME, NEW.id, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    INSERT INTO audit_log (user_id, action, table_name, record_id, old_values, new_values)
    VALUES (auth.uid(), 'UPDATE', TG_TABLE_NAME, NEW.id, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO audit_log (user_id, action, table_name, record_id, old_values)
    VALUES (auth.uid(), 'DELETE', TG_TABLE_NAME, OLD.id, to_jsonb(OLD));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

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

  -- Sellers can only upsert into their own shop; managers can upsert anywhere
  IF v_user_role = 'seller' THEN
    IF v_user_shop_id IS NULL THEN
      RAISE EXCEPTION 'Seller must be assigned to a shop';
    END IF;
    IF v_user_shop_id != p_shop_id THEN
      RAISE EXCEPTION 'Sellers can only add items to their assigned shop';
    END IF;
  END IF;

  -- Verify the target shop exists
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
    price = COALESCE(p_price, inventory.price),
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

CREATE OR REPLACE FUNCTION get_my_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT role FROM public.users WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION check_rate_limit(
  p_identifier TEXT,
  p_action TEXT,
  p_max_requests INTEGER DEFAULT 10,
  p_window_seconds INTEGER DEFAULT 60
) RETURNS BOOLEAN AS $$
DECLARE
  v_count INTEGER;
  v_window_start TIMESTAMPTZ;
BEGIN
  v_window_start := now() - (p_window_seconds || ' seconds')::interval;

  SELECT count(*) INTO v_count
  FROM rate_limits
  WHERE identifier = p_identifier
    AND action = p_action
    AND window_start > v_window_start;

  IF v_count >= p_max_requests THEN
    INSERT INTO audit_log (user_id, action, table_name, new_values)
    VALUES (
      CASE WHEN p_identifier ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
           THEN p_identifier::uuid ELSE NULL END,
      'rate_limit_exceeded',
      'rate_limits',
      jsonb_build_object('identifier', p_identifier, 'action', p_action, 'count', v_count)
    );
    RETURN FALSE;
  END IF;

  INSERT INTO rate_limits (identifier, action, count, window_start)
  VALUES (p_identifier, p_action, 1, now());

  DELETE FROM rate_limits
  WHERE window_start < now() - interval '1 hour';

  RETURN TRUE;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS void AS $$
BEGIN
  DELETE FROM rate_limits WHERE window_start < now() - interval '1 hour';
  DELETE FROM audit_log WHERE created_at < now() - interval '90 days';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================
-- USER MANAGEMENT FUNCTION
-- ============================================================
CREATE OR REPLACE FUNCTION delete_user_by_id(p_user_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_caller_role TEXT;
BEGIN
  SELECT role INTO v_caller_role
  FROM public.users WHERE id = auth.uid();

  IF v_caller_role IS NOT DISTINCT FROM 'manager' THEN
    RAISE EXCEPTION 'Only managers can delete users';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot delete your own account';
  END IF;

  DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

-- ============================================================
-- ROW-LEVEL SECURITY
-- ============================================================

ALTER TABLE shops       ENABLE ROW LEVEL SECURITY;
ALTER TABLE users       ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory   ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_proof ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log   ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "shops_select" ON shops FOR SELECT USING (true);
CREATE POLICY "shops_manager_all" ON shops FOR ALL
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager'));

CREATE POLICY "users_select_own" ON users FOR SELECT USING (id = auth.uid());
-- SECURITY DEFINER function avoids infinite self-referencing recursion
CREATE POLICY "users_select_manager" ON users FOR SELECT
  USING (get_my_role() = 'manager');
CREATE POLICY "users_insert" ON users FOR INSERT WITH CHECK (id = auth.uid());
CREATE POLICY "users_update_own" ON users FOR UPDATE USING (id = auth.uid());
CREATE POLICY "users_manager_delete" ON users FOR DELETE
  USING (get_my_role() = 'manager');

CREATE POLICY "inventory_manager_all" ON inventory FOR ALL
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager'));
CREATE POLICY "inventory_seller_select" ON inventory FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'seller' AND users.shop_id = inventory.shop_id
  ));
CREATE POLICY "inventory_seller_update" ON inventory FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'seller' AND users.shop_id = inventory.shop_id
  ));

CREATE POLICY "proof_seller_insert" ON sales_proof FOR INSERT
  WITH CHECK (seller_id = auth.uid());
CREATE POLICY "proof_seller_select_own" ON sales_proof FOR SELECT
  USING (seller_id = auth.uid());
CREATE POLICY "proof_manager_all" ON sales_proof FOR ALL
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager'));

CREATE POLICY "audit_log_manager_select" ON audit_log FOR SELECT
  USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager'));
-- Only SECURITY DEFINER functions (owned by postgres) can insert audit entries.
-- Regular authenticated users cannot write directly to the audit log.
CREATE POLICY "audit_log_insert_definer_only" ON audit_log FOR INSERT
  WITH CHECK (current_user = 'postgres');

CREATE POLICY "rate_limits_system" ON rate_limits FOR ALL USING (false);

-- ============================================================
-- TRIGGERS
-- ============================================================

CREATE TRIGGER set_inventory_updated_at
  BEFORE UPDATE ON inventory
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER set_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER set_shops_updated_at
  BEFORE UPDATE ON shops
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER audit_inventory
  AFTER INSERT OR UPDATE OR DELETE ON inventory
  FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

CREATE TRIGGER audit_sales_proof
  AFTER INSERT OR UPDATE OR DELETE ON sales_proof
  FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

CREATE TRIGGER audit_users
  AFTER INSERT OR UPDATE OR DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION audit_trigger_function();

-- ============================================================
-- VIEWS
-- ============================================================

CREATE OR REPLACE VIEW manager_audit_view AS
SELECT
  al.id, al.user_id, u.full_name, al.action, al.table_name,
  al.record_id, al.new_values, al.created_at
FROM audit_log al
LEFT JOIN users u ON al.user_id = u.id
WHERE EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.role = 'manager')
ORDER BY al.created_at DESC;

CREATE OR REPLACE VIEW inventory_stats AS
SELECT
  shop_id, type,
  COUNT(*) as item_count,
  SUM(quantity) as total_quantity,
  AVG(quantity) as avg_quantity,
  MIN(quantity) as min_quantity,
  MAX(quantity) as max_quantity
FROM inventory
GROUP BY shop_id, type;

-- ============================================================
-- CONSTRAINTS
-- ============================================================

ALTER TABLE sales_proof
  ADD CONSTRAINT valid_proof_url CHECK (proof_url ~ '^https?://[^\s]+$');

ALTER TABLE inventory
  ADD CONSTRAINT valid_item_name CHECK (item_name ~ '^[a-zA-Z0-9_\s\-\.]+$');

ALTER TABLE inventory
  ADD CONSTRAINT valid_quantity CHECK (quantity >= 0 AND quantity <= 1000000);

-- ============================================================
-- SEED: Default shops
-- ============================================================

INSERT INTO shops (id, name, location) VALUES
  ('a0000000-0000-0000-0000-000000000001', 'Shop 1', 'Main Street'),
  ('a0000000-0000-0000-0000-000000000002', 'Shop 2', 'Market Road')
ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, location = EXCLUDED.location;

-- ============================================================
-- DOCUMENTATION
-- ============================================================

-- ============================================================
-- GRANT PERMISSIONS
-- ============================================================
GRANT EXECUTE ON FUNCTION delete_user_by_id(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION deduct_inventory(UUID, UUID, TEXT, NUMERIC) TO authenticated;

COMMENT ON TABLE audit_log IS 'Tracks all data modifications for security and compliance';
COMMENT ON TABLE rate_limits IS 'Prevents abuse through rate limiting';
COMMENT ON FUNCTION upsert_inventory IS 'Secure upsert with validation and audit logging';
COMMENT ON FUNCTION deduct_inventory IS 'Secure deduct with seller verification and audit';
COMMENT ON FUNCTION check_rate_limit IS 'Rate limiting function for API protection';
COMMENT ON FUNCTION audit_trigger_function IS 'Automatically logs all data changes';
