-- FikLib Digital Institutional Repository & Library Management System
-- Supabase PostgreSQL Schema & Row Level Security (RLS) Policies

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. PROFILES (Extends auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  affiliation TEXT DEFAULT 'Universitas FikLib',
  department TEXT DEFAULT '',
  member_number TEXT UNIQUE,
  membership_status TEXT NOT NULL DEFAULT 'active' CHECK (membership_status IN ('active', 'suspended')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. CATEGORIES
CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  default_mode TEXT NOT NULL DEFAULT 'digital' CHECK (default_mode IN ('physical', 'digital')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. AUTHORS & SUBJECTS
CREATE TABLE IF NOT EXISTS public.authors (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT DEFAULT '',
  affiliation TEXT NOT NULL DEFAULT 'Universitas FikLib',
  orcid TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.subjects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  code TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. COLLECTIONS (Physical Books & Digital Repository Documents)
CREATE TABLE IF NOT EXISTS public.collections (
  id TEXT PRIMARY KEY,
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  collection_mode TEXT NOT NULL DEFAULT 'digital' CHECK (collection_mode IN ('physical', 'digital')),
  dc_title TEXT NOT NULL,
  dc_description TEXT NOT NULL,
  dc_type TEXT NOT NULL,
  dc_date INTEGER NOT NULL,
  dc_date_full TEXT NOT NULL,
  dc_publisher TEXT NOT NULL DEFAULT 'Fikri Library Press',
  dc_identifier TEXT NOT NULL,
  dc_language TEXT NOT NULL DEFAULT 'id',
  dc_rights TEXT NOT NULL DEFAULT 'Open Access (CC BY-NC-SA 4.0)',
  dc_format TEXT NOT NULL DEFAULT 'application/pdf',
  dc_source TEXT DEFAULT '',
  dc_coverage TEXT DEFAULT 'Indonesia',
  dc_relation TEXT DEFAULT '',
  isbn TEXT DEFAULT '',
  classification_number TEXT DEFAULT '',
  shelf_location TEXT DEFAULT '',
  stock_total INTEGER NOT NULL DEFAULT 0 CHECK (stock_total >= 0),
  stock_available INTEGER NOT NULL DEFAULT 0 CHECK (stock_available >= 0 AND stock_available <= stock_total),
  is_borrowable BOOLEAN NOT NULL DEFAULT FALSE,
  allow_download BOOLEAN NOT NULL DEFAULT TRUE,
  cover_url TEXT DEFAULT '',
  keywords TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'rejected')),
  verification_note TEXT DEFAULT '',
  pdf_filename TEXT DEFAULT '',
  pdf_original_name TEXT DEFAULT '',
  pdf_size INTEGER NOT NULL DEFAULT 0,
  downloads_count INTEGER NOT NULL DEFAULT 0,
  views_count INTEGER NOT NULL DEFAULT 0,
  loans_count INTEGER NOT NULL DEFAULT 0,
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.collection_authors (
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES public.authors(id) ON DELETE CASCADE,
  author_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, author_id)
);

CREATE TABLE IF NOT EXISTS public.collection_subjects (
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  PRIMARY KEY (collection_id, subject_id)
);

-- 5. LOAN SETTINGS (Dynamic Policy Table)
CREATE TABLE IF NOT EXISTS public.loan_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  max_books_per_user INTEGER NOT NULL DEFAULT 3 CHECK (max_books_per_user >= 1),
  loan_duration_days INTEGER NOT NULL DEFAULT 7 CHECK (loan_duration_days >= 1),
  max_extensions INTEGER NOT NULL DEFAULT 2 CHECK (max_extensions >= 0),
  extension_duration_days INTEGER NOT NULL DEFAULT 5 CHECK (extension_duration_days >= 1),
  late_grace_days INTEGER NOT NULL DEFAULT 1 CHECK (late_grace_days >= 0),
  fine_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  fine_per_day NUMERIC(12, 2) NOT NULL DEFAULT 2000,
  allow_borrow_with_active_loan BOOLEAN NOT NULL DEFAULT TRUE,
  allow_overdue_user_borrow BOOLEAN NOT NULL DEFAULT FALSE,
  require_admin_approval BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. LOANS & LOAN ITEMS
CREATE TABLE IF NOT EXISTS public.loans (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE RESTRICT,
  request_date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  loan_date TIMESTAMPTZ,
  due_date TIMESTAMPTZ,
  returned_date TIMESTAMPTZ,
  duration_days INTEGER NOT NULL DEFAULT 7,
  extensions_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Menunggu Persetujuan' CHECK (status IN (
    'Menunggu Persetujuan',
    'Disetujui',
    'Ditolak',
    'Sedang Dipinjam',
    'Menunggu Pengembalian',
    'Dikembalikan',
    'Terlambat',
    'Dibatalkan'
  )),
  notes TEXT DEFAULT '',
  rejection_reason TEXT DEFAULT '',
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.loan_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id TEXT NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE RESTRICT,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity = 1),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. LOAN EXTENSIONS
CREATE TABLE IF NOT EXISTS public.loan_extensions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id TEXT NOT NULL REFERENCES public.loans(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  requested_days INTEGER NOT NULL,
  previous_due_date TIMESTAMPTZ NOT NULL,
  new_due_date TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'Menunggu' CHECK (status IN ('Menunggu', 'Disetujui', 'Ditolak')),
  reason TEXT DEFAULT '',
  admin_note TEXT DEFAULT '',
  reviewed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. RETURNS
CREATE TABLE IF NOT EXISTS public.returns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  loan_id TEXT NOT NULL UNIQUE REFERENCES public.loans(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE RESTRICT,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  returned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  book_condition TEXT NOT NULL DEFAULT 'Baik' CHECK (book_condition IN ('Baik', 'Rusak Ringan', 'Rusak Berat', 'Hilang')),
  late_days INTEGER NOT NULL DEFAULT 0,
  fine_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  condition_note TEXT DEFAULT '',
  processed_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 9. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  loan_id TEXT REFERENCES public.loans(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. FAVORITES & DOWNLOAD HISTORY
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, collection_id)
);

CREATE TABLE IF NOT EXISTS public.download_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  collection_id TEXT NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  downloaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. SITE SETTINGS
CREATE TABLE IF NOT EXISTS public.site_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  site_name TEXT NOT NULL DEFAULT 'FikLib',
  site_tagline TEXT NOT NULL DEFAULT 'Digital Institutional Repository & Library System',
  library_address TEXT NOT NULL DEFAULT 'Gedung Perpustakaan Pusat Lt. 2, Jl. Akademika Raya No. 14, Bandung',
  library_email TEXT NOT NULL DEFAULT 'perpustakaan@fiklib.ac.id',
  library_phone TEXT NOT NULL DEFAULT '(022) 8841-2900',
  operating_hours TEXT NOT NULL DEFAULT 'Senin - Jumat, 08.00 - 16.30 WIB',
  about_text TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_authors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loan_extensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.download_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin' AND membership_status = 'active'
  );
$$;

-- Profiles: users read/update own non-privileged fields; admin manages all
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT USING (auth.uid() = id OR public.is_admin());
CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()));
CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL USING (public.is_admin());

-- Public catalog taxonomy & settings readable by everyone, writable by admin
CREATE POLICY "categories_read_all" ON public.categories FOR SELECT USING (TRUE);
CREATE POLICY "categories_admin_write" ON public.categories FOR ALL USING (public.is_admin());

CREATE POLICY "authors_read_all" ON public.authors FOR SELECT USING (TRUE);
CREATE POLICY "authors_admin_write" ON public.authors FOR ALL USING (public.is_admin());

CREATE POLICY "subjects_read_all" ON public.subjects FOR SELECT USING (TRUE);
CREATE POLICY "subjects_admin_write" ON public.subjects FOR ALL USING (public.is_admin());

CREATE POLICY "loan_settings_read_all" ON public.loan_settings FOR SELECT USING (TRUE);
CREATE POLICY "loan_settings_admin_write" ON public.loan_settings FOR ALL USING (public.is_admin());

CREATE POLICY "site_settings_read_all" ON public.site_settings FOR SELECT USING (TRUE);
CREATE POLICY "site_settings_admin_write" ON public.site_settings FOR ALL USING (public.is_admin());

-- Collections: published readable by all; pending/rejected only by submitter or admin
CREATE POLICY "collections_select_public_or_owner" ON public.collections
  FOR SELECT USING (status = 'published' OR submitted_by = auth.uid() OR public.is_admin());
CREATE POLICY "collections_insert_user" ON public.collections
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL AND submitted_by = auth.uid() AND status = 'pending');
CREATE POLICY "collections_admin_all" ON public.collections
  FOR ALL USING (public.is_admin());

-- Loans: users only see & create their own pending loans; users CANNOT self-approve or alter returns
CREATE POLICY "loans_select_own_or_admin" ON public.loans
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "loans_insert_own_pending" ON public.loans
  FOR INSERT WITH CHECK (
    user_id = auth.uid() AND status = 'Menunggu Persetujuan'
  );
CREATE POLICY "loans_user_cancel_or_request_return" ON public.loans
  FOR UPDATE USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND status IN ('Dibatalkan', 'Menunggu Pengembalian')
  );
CREATE POLICY "loans_admin_all" ON public.loans
  FOR ALL USING (public.is_admin());

-- Loan Items & Extensions
CREATE POLICY "loan_items_select_own_or_admin" ON public.loan_items
  FOR SELECT USING (
    public.is_admin() OR EXISTS (SELECT 1 FROM public.loans l WHERE l.id = loan_id AND l.user_id = auth.uid())
  );
CREATE POLICY "loan_items_admin_all" ON public.loan_items FOR ALL USING (public.is_admin());

CREATE POLICY "extensions_select_own_or_admin" ON public.loan_extensions
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "extensions_insert_own" ON public.loan_extensions
  FOR INSERT WITH CHECK (user_id = auth.uid() AND status = 'Menunggu');
CREATE POLICY "extensions_admin_all" ON public.loan_extensions
  FOR ALL USING (public.is_admin());

-- Returns: strictly admin-processed, user read-only for own returns
CREATE POLICY "returns_select_own_or_admin" ON public.returns
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "returns_admin_all" ON public.returns
  FOR ALL USING (public.is_admin());

-- Notifications, Favorites, Download History: strictly scoped to owner or admin
CREATE POLICY "notifications_own_select_update" ON public.notifications
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "notifications_own_mark_read" ON public.notifications
  FOR UPDATE USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "notifications_admin_all" ON public.notifications
  FOR ALL USING (public.is_admin());

CREATE POLICY "favorites_own_all" ON public.favorites
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "download_history_own_select" ON public.download_history
  FOR SELECT USING (user_id = auth.uid() OR public.is_admin());
CREATE POLICY "download_history_insert_own" ON public.download_history
  FOR INSERT WITH CHECK (user_id = auth.uid() OR user_id IS NULL);
