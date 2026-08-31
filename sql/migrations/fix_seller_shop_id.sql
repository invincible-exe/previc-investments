-- ============================================================
-- Fix existing sellers' shop_id in the database
-- Run this in Supabase SQL Editor
-- ============================================================

-- Update any sellers who have NULL shop_id but have been assigned via AsyncStorage
-- This is a one-time fix for existing users

-- Option 1: Set all sellers without a shop to Shop 1 (if that's your default)
-- UPDATE users SET shop_id = 'a0000000-0000-0000-0000-000000000001'
-- WHERE role = 'seller' AND shop_id IS NULL;

-- Option 2: Check which sellers have NULL shop_id (run this first to see)
SELECT id, full_name, role, shop_id FROM users WHERE role = 'seller';

-- Option 3: Assign a specific seller to Shop 2
-- UPDATE users SET shop_id = 'a0000000-0000-0000-0000-000000000002'
-- WHERE id = 'PASTE_SELLER_UUID_HERE';
