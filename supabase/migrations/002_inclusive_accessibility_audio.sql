-- FikLib Inclusive Digital Library Expansion
-- Migration 002: Multi-Theme, Accessibility Preferences, Accessibility Settings & Audio Library

-- 1. USER ACCESSIBILITY & THEME PREFERENCES
CREATE TABLE IF NOT EXISTS public.user_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'default' CHECK (theme IN ('default', 'light', 'dark', 'warm-beige', 'forest-green', 'high-contrast', 'system')),
  color_blind_mode TEXT NOT NULL DEFAULT 'none' CHECK (color_blind_mode IN ('none', 'protanopia', 'deuteranopia', 'tritanopia', 'grayscale', 'high-contrast', 'color-friendly')),
  font_size TEXT NOT NULL DEFAULT 'normal' CHECK (font_size IN ('small', 'normal', 'large', 'extra-large')),
  font_family TEXT NOT NULL DEFAULT 'poppins' CHECK (font_family IN ('poppins', 'inter', 'atkinson', 'arial')),
  line_spacing TEXT NOT NULL DEFAULT 'normal' CHECK (line_spacing IN ('normal', 'relaxed', 'loose')),
  letter_spacing TEXT NOT NULL DEFAULT 'normal' CHECK (letter_spacing IN ('normal', 'wide', 'extra-wide')),
  zoom_level INTEGER NOT NULL DEFAULT 100 CHECK (zoom_level IN (90, 100, 110, 125, 140)),
  contrast_mode TEXT NOT NULL DEFAULT 'normal' CHECK (contrast_mode IN ('normal', 'high')),
  reduce_motion BOOLEAN NOT NULL DEFAULT FALSE,
  reading_mode BOOLEAN NOT NULL DEFAULT FALSE,
  screen_reader_hints BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. GLOBAL ACCESSIBILITY SETTINGS (ADMIN CONTROLLED)
CREATE TABLE IF NOT EXISTS public.accessibility_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  default_theme TEXT NOT NULL DEFAULT 'default' CHECK (default_theme IN ('default', 'light', 'dark', 'warm-beige', 'forest-green', 'high-contrast', 'system')),
  default_font_size TEXT NOT NULL DEFAULT 'normal' CHECK (default_font_size IN ('small', 'normal', 'large', 'extra-large')),
  default_contrast TEXT NOT NULL DEFAULT 'normal' CHECK (default_contrast IN ('normal', 'high')),
  available_features JSONB NOT NULL DEFAULT '{
    "multi_theme": true,
    "color_blind_modes": true,
    "display_customization": true,
    "screen_reader_support": true,
    "read_aloud_tts": true,
    "audio_library": true,
    "keyboard_navigation": true,
    "reading_mode": true
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.accessibility_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- 3. AUDIOBOOKS
CREATE TABLE IF NOT EXISTS public.audiobooks (
  id TEXT PRIMARY KEY,
  collection_id TEXT REFERENCES public.collections(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  author_name TEXT NOT NULL DEFAULT '',
  narrator TEXT NOT NULL DEFAULT 'Tim Narator FikLib',
  category TEXT NOT NULL DEFAULT 'Buku',
  description TEXT NOT NULL DEFAULT '',
  audio_url TEXT NOT NULL DEFAULT '',
  audio_filename TEXT NOT NULL DEFAULT '',
  audio_mime TEXT NOT NULL DEFAULT 'audio/mpeg',
  audio_size INTEGER NOT NULL DEFAULT 0,
  cover_url TEXT DEFAULT '',
  cover_filename TEXT DEFAULT '',
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  publication_status TEXT NOT NULL DEFAULT 'published' CHECK (publication_status IN ('published', 'draft')),
  plays_count INTEGER NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. AUDIOBOOK LISTENING HISTORY (RESUME PLAYBACK POSITION)
CREATE TABLE IF NOT EXISTS public.audiobook_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  audiobook_id TEXT NOT NULL REFERENCES public.audiobooks(id) ON DELETE CASCADE,
  playback_position INTEGER NOT NULL DEFAULT 0 CHECK (playback_position >= 0),
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  last_played_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, audiobook_id)
);

-- 5. AUDIOBOOK FAVORITES
CREATE TABLE IF NOT EXISTS public.audiobook_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  audiobook_id TEXT NOT NULL REFERENCES public.audiobooks(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, audiobook_id)
);

-- ============================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accessibility_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audiobooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audiobook_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audiobook_favorites ENABLE ROW LEVEL SECURITY;

-- User Preferences: users read/insert/update strictly their own row; admin cannot overwrite personal prefs except reading aggregate via RPC/service role
CREATE POLICY "user_preferences_own_all" ON public.user_preferences
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Accessibility Settings: public read, admin write
CREATE POLICY "accessibility_settings_read_all" ON public.accessibility_settings
  FOR SELECT USING (TRUE);
CREATE POLICY "accessibility_settings_admin_write" ON public.accessibility_settings
  FOR ALL USING (public.is_admin());

-- Audiobooks: published readable by all; drafts/write only by admin
CREATE POLICY "audiobooks_select_published_or_admin" ON public.audiobooks
  FOR SELECT USING (publication_status = 'published' OR public.is_admin());
CREATE POLICY "audiobooks_admin_all" ON public.audiobooks
  FOR ALL USING (public.is_admin());

-- Audiobook History & Favorites: strictly scoped to owner
CREATE POLICY "audiobook_history_own_all" ON public.audiobook_history
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "audiobook_favorites_own_all" ON public.audiobook_favorites
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- ============================================================
-- SUPABASE STORAGE BUCKETS (Audio & Covers)
-- ============================================================
INSERT INTO storage.buckets (id, name, public)
VALUES ('audiobooks', 'audiobooks', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('audiobook-covers', 'audiobook-covers', true)
ON CONFLICT (id) DO NOTHING;
