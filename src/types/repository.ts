export type DocumentType =
  | 'Skripsi'
  | 'Tesis'
  | 'Disertasi'
  | 'Jurnal'
  | 'Buku'
  | 'E-book'
  | 'Artikel Ilmiah'
  | 'Laporan Penelitian'
  | 'Dokumen Akademik';

export const DOCUMENT_TYPES: DocumentType[] = [
  'Skripsi',
  'Tesis',
  'Disertasi',
  'Jurnal',
  'Buku',
  'E-book',
  'Artikel Ilmiah',
  'Laporan Penelitian',
  'Dokumen Akademik',
];

export type CollectionMode = 'physical' | 'digital';
export type CollectionStatus = 'pending' | 'published' | 'rejected';

export type LoanStatus =
  | 'Menunggu Persetujuan'
  | 'Disetujui'
  | 'Ditolak'
  | 'Sedang Dipinjam'
  | 'Menunggu Pengembalian'
  | 'Dikembalikan'
  | 'Terlambat'
  | 'Dibatalkan';

export interface User {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  affiliation: string;
  department: string;
  member_number?: string;
  status: 'active' | 'suspended';
  created_at: string;
  download_count?: number;
  favorite_count?: number;
  active_loans_count?: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  default_mode: CollectionMode;
  collection_count?: number;
}

export interface Author {
  id: string;
  name: string;
  email: string;
  affiliation: string;
  orcid: string;
  bio: string;
  collection_count?: number;
}

export interface Subject {
  id: string;
  name: string;
  code: string;
  description: string;
  collection_count?: number;
}

export interface CollectionItem {
  id: string;
  category_id: string;
  collection_mode: CollectionMode;
  dc_title: string;
  dc_description: string;
  dc_type: string;
  dc_date: number;
  dc_date_full: string;
  dc_publisher: string;
  dc_identifier: string;
  dc_language: 'id' | 'en';
  dc_rights: string;
  dc_format: string;
  dc_source: string;
  dc_coverage: string;
  dc_relation: string;
  isbn: string;
  classification_number: string;
  shelf_location: string;
  stock_total: number;
  stock_available: number;
  is_borrowable: boolean;
  allow_download: boolean;
  cover_url: string;
  keywords: string;
  status: CollectionStatus;
  verification_note: string;
  pdf_filename: string;
  pdf_original_name: string;
  pdf_size: number;
  downloads_count: number;
  views_count: number;
  loans_count: number;
  submitted_by: string | null;
  verified_by: string | null;
  created_at: string;
  updated_at: string;
  authors: Author[];
  subjects: Subject[];
  is_favorite: boolean;
  pdf_url: string;
}

export interface RepositoryStats {
  totalCollections: number;
  totalPhysicalBooks: number;
  totalDigitalDocs: number;
  totalAuthors: number;
  totalDownloads: number;
  totalLoans: number;
  activeLoans: number;
  totalSubjects: number;
  byType: { type: string; count: number }[];
  years: number[];
}

export interface LoanPolicy {
  max_books_per_user: number;
  loan_duration_days: number;
  max_extensions: number;
  extension_duration_days: number;
  late_grace_days: number;
  fine_enabled: boolean;
  fine_per_day: number;
  allow_borrow_with_active_loan: boolean;
  allow_overdue_user_borrow: boolean;
  require_admin_approval: boolean;
  updated_at?: string;
}

export interface LoanExtension {
  id: string;
  loan_id: string;
  user_id: string;
  requested_days: number;
  previous_due_date: string;
  new_due_date: string | null;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak';
  reason: string;
  admin_note: string;
  created_at: string;
}

export interface ReturnRecord {
  id: string;
  loan_id: string;
  collection_id: string;
  user_id: string;
  returned_at: string;
  book_condition: 'Baik' | 'Rusak Ringan' | 'Rusak Berat' | 'Hilang';
  late_days: number;
  fine_amount: number;
  condition_note: string;
  borrower_name?: string;
  borrower_email?: string;
  dc_title?: string;
  classification_number?: string;
}

export interface LoanRecord {
  id: string;
  user_id: string;
  collection_id: string;
  request_date: string;
  loan_date: string | null;
  due_date: string | null;
  returned_date: string | null;
  duration_days: number;
  extensions_count: number;
  status: LoanStatus;
  notes: string;
  rejection_reason: string;
  created_at: string;
  updated_at: string;
  dc_title: string;
  dc_type: string;
  classification_number: string;
  shelf_location: string;
  isbn: string;
  cover_url?: string;
  borrower_name?: string;
  borrower_email?: string;
  borrower_affiliation?: string;
  borrower_department?: string;
  borrower_member_number?: string;
  stock_available?: number;
  stock_total?: number;
  extensions: LoanExtension[];
  return_record: ReturnRecord | null;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  loan_id: string | null;
  type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
  user_name?: string;
  user_email?: string;
}

export interface SiteSettings {
  site_name: string;
  site_tagline: string;
  library_address: string;
  library_email: string;
  library_phone: string;
  operating_hours: string;
  about_text: string;
  updated_at?: string;
}

export interface DownloadHistoryItem {
  history_id: string;
  downloaded_at: string;
  id: string;
  dc_title: string;
  dc_type: string;
  dc_date: number;
  dc_identifier: string;
  pdf_original_name: string;
  pdf_size: number;
}

export type AppView =
  | 'home'
  | 'catalog'
  | 'audio'
  | 'detail'
  | 'about'
  | 'services'
  | 'workspace'
  | 'admin';

export type ThemeId =
  | 'default'
  | 'light'
  | 'dark'
  | 'warm-beige'
  | 'forest-green'
  | 'high-contrast'
  | 'system';

export type ColorBlindMode =
  | 'none'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'grayscale'
  | 'high-contrast'
  | 'color-friendly';

export type FontSizeOption = 'small' | 'normal' | 'large' | 'extra-large';
export type FontFamilyOption = 'poppins' | 'inter' | 'atkinson' | 'arial';
export type SpacingOption = 'normal' | 'wide' | 'extra-wide';
export type LineHeightOption = 'normal' | 'relaxed' | 'loose';
export type ZoomLevelOption = 90 | 100 | 110 | 125 | 140;

export interface UserAccessibilityPreferences {
  theme: ThemeId;
  color_blind_mode: ColorBlindMode;
  font_size: FontSizeOption;
  font_family: FontFamilyOption;
  line_spacing: LineHeightOption;
  letter_spacing: SpacingOption;
  zoom_level: ZoomLevelOption;
  contrast_mode: 'normal' | 'high';
  reduce_motion: boolean;
  reading_mode: boolean;
  screen_reader_hints: boolean;
  typing_echo: boolean;
  updated_at?: string;
}

export interface AvailableAccessibilityFeatures {
  multi_theme: boolean;
  color_blind_modes: boolean;
  display_customization: boolean;
  screen_reader_support: boolean;
  read_aloud_tts: boolean;
  audio_library: boolean;
  keyboard_navigation: boolean;
  reading_mode: boolean;
  typing_echo: boolean;
}

export interface GlobalAccessibilitySettings {
  default_theme: ThemeId;
  default_font_size: FontSizeOption;
  default_contrast: 'normal' | 'high';
  available_features: AvailableAccessibilityFeatures;
  updated_at?: string;
}

export interface AudiobookItem {
  id: string;
  collection_id: string | null;
  collection_title: string | null;
  title: string;
  author_name: string;
  narrator: string;
  category: string;
  description: string;
  audio_url: string;
  audio_mime: string;
  audio_size: number;
  cover_url: string;
  duration_seconds: number;
  publication_status: 'published' | 'draft';
  plays_count: number;
  tts_generated?: boolean;
  is_favorite: boolean;
  playback_position: number;
  completed: boolean;
  last_played_at: string | null;
  created_at: string;
  updated_at: string;
}

