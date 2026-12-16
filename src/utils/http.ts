export interface ParsedApiResponse<T = Record<string, unknown>> {
  data: T | null;
  rawText: string;
}

export async function safeParseJson<T = Record<string, unknown>>(
  res: Response
): Promise<ParsedApiResponse<T>> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return { data: null, rawText: '' };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    return { data: null, rawText };
  }

  try {
    return { data: JSON.parse(trimmed) as T, rawText };
  } catch {
    return { data: null, rawText };
  }
}

export function extractApiError(
  res: Response,
  data: Record<string, unknown> | null,
  rawText: string,
  fallbackMessage: string
): string {
  if (data && typeof data.error === 'string' && data.error.trim()) {
    return data.error.trim();
  }

  const normalized = rawText.trim();
  if (
    res.redirected ||
    normalized.includes('__cookie_check') ||
    normalized.includes('accounts.google.com')
  ) {
    return 'Koneksi ke server teralihkan oleh verifikasi peramban. Pastikan cookie diizinkan lalu muat ulang halaman dan coba masuk kembali.';
  }

  if (
    res.status === 404 ||
    /page cannot be found|page could not be|not found/i.test(normalized)
  ) {
    return 'Server backend FikLib tidak aktif di tautan ini (404). Jika membuka dari perangkat lain, gunakan tautan hasil Publish (bukan tautan pratinjau statis/Share) agar login dan database dapat berfungsi.';
  }

  if (res.status >= 500 || /bad gateway|service unavailable|gateway timeout/i.test(normalized)) {
    return 'Server sedang memulai ulang atau sementara tidak tersedia. Tunggu beberapa detik lalu coba masuk kembali.';
  }

  return fallbackMessage;
}
