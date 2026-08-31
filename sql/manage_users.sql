-- ============================================================
-- USER MANAGEMENT QUERIES
-- Run these in the Supabase SQL Editor (Dashboard → SQL Editor)
-- ============================================================

-- ============================================================
-- 1. VIEW ALL USERS
-- ============================================================
SELECT
  au.id,
  au.email,
  au.created_at AS auth_created,
  u.full_name,
  u.role,
  u.shop_id,
  s.name AS shop_name
FROM auth.users au
LEFT JOIN public.users u ON u.id = au.id
LEFT JOIN public.shops s ON s.id = u.shop_id
ORDER BY au.created_at;

-- ============================================================
-- 2. DELETE A SINGLE USER (by email)
-- ============================================================
-- Cascades automatically: public.users, sales_proof, audit_log
DELETE FROM auth.users
WHERE email = 'user@example.com';

-- ============================================================
-- 3. DELETE A SINGLE USER (by user ID)
-- ============================================================
-- Replace the UUID below with the actual user ID from query #1
-- DELETE FROM auth.users
-- WHERE id = 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx';

-- ============================================================
-- 4. DELETE ALL SELLERS (keep managers)
-- ============================================================
DELETE FROM auth.users
WHERE id IN (
  SELECT u.id
  FROM public.users u
  WHERE u.role = 'seller'
);

-- ============================================================
-- 5. DELETE USERS FROM A SPECIFIC SHOP
-- ============================================================
-- Replace the UUID below with the actual shop ID
-- DELETE FROM auth.users
-- WHERE id IN (
--   SELECT u.id
--   FROM public.users u
--   WHERE u.shop_id = 'a0000000-0000-0000-0000-000000000001'
--     AND u.role = 'seller'
-- );

-- ============================================================
-- 6. DELETE ALL USERS EXCEPT ADMINS (nuclear option)
-- ============================================================
-- ⚠️ Replace the email below with YOUR admin email
-- DELETE FROM auth.users
-- WHERE email != 'your-admin-email@example.com';

-- ============================================================
-- 7. CHECK FOR ORPHANED AUTH USERS
-- (auth.users entry exists but no public.users profile)
-- ============================================================
SELECT
  au.id,
  au.email,
  au.created_at
FROM auth.users au
LEFT JOIN public.users u ON u.id = au.id
WHERE u.id IS NULL;

-- ============================================================
-- 8. DELETE ORPHANED AUTH USERS
-- ============================================================
DELETE FROM auth.users
WHERE id IN (
  SELECT au.id
  FROM auth.users au
  LEFT JOIN public.users u ON u.id = au.id
  WHERE u.id IS NULL
);

-- ============================================================
-- 10. DELETE USER FROM APP (via RPC function)
-- Run the migration first: sql/migrations/add_user_management_and_manager_sell.sql
-- Then call from the app or SQL editor:
-- SELECT delete_user_by_id('the-user-uuid-here');

-- ============================================================
-- 9. VERIFY DELETION
-- ============================================================
SELECT email, created_at FROM auth.users ORDER BY created_at;
