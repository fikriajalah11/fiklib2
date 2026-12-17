import dns from 'node:dns/promises';
import net from 'node:net';

export interface YouTubeVideoResult {
  id: string;
  title: string;
  channel: string;
  duration: string;
  views: string;
  thumbnail: string;
  embedUrl: string;
  watchUrl: string;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const cleaned = ip.toLowerCase();
  if (net.isIPv4(cleaned)) {
    const parts = cleaned.split('.').map((p) => Number(p));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
    if (a === 192 && b === 168) return true; // 192.168.0.0/16
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(cleaned)) {
    if (cleaned === '::' || cleaned === '::1') return true;
    if (cleaned.startsWith('::ffff:')) {
      return isPrivateOrReservedIp(cleaned.slice(7));
    }
    if (cleaned.startsWith('fe80:')) return true; // link-local
    if (cleaned.startsWith('fc') || cleaned.startsWith('fd')) return true; // unique local
    if (cleaned.startsWith('ff')) return true; // multicast
    return false;
  }

  return true;
}

export async function validatePublicHttpUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withScheme);

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Hanya protokol HTTP dan HTTPS yang diizinkan.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === '[::1]'
  ) {
    throw new Error('Alamat host internal tidak dapat diakses.');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Alamat IP privat atau lokal tidak diizinkan.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) {
    throw new Error('Domain tidak dapat ditemukan.');
  }
  for (const entry of resolved) {
    if (isPrivateOrReservedIp(entry.address)) {
      throw new Error('Alamat tujuan mengarah ke jaringan privat.');
    }
  }

  return parsed;
}

export async function searchYouTubeVideos(rawQuery: string): Promise<{
  query: string;
  videos: YouTubeVideoResult[];
}> {
  const effectiveQuery = rawQuery.trim() || 'populer terbaru indonesia';
  const target = `https://www.youtube.com/results?search_query=${encodeURIComponent(effectiveQuery)}`;

  const res = await fetch(target, {
    signal: AbortSignal.timeout(9000),
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
    },
  });

  if (!res.ok) {
    throw new Error(`YouTube merespons dengan status ${res.status}`);
  }

  const html = await res.text();
  const match = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!match) {
    return { query: effectiveQuery, videos: [] };
  }

  const data = JSON.parse(match[1]) as {
    contents?: {
      twoColumnSearchResultsRenderer?: {
        primaryContents?: {
          sectionListRenderer?: {
            contents?: Array<{
              itemSectionRenderer?: {
                contents?: Array<{
                  videoRenderer?: {
                    videoId?: string;
                    title?: { runs?: Array<{ text?: string }> };
                    ownerText?: { runs?: Array<{ text?: string }> };
                    longBylineText?: { runs?: Array<{ text?: string }> };
                    lengthText?: { simpleText?: string };
                    shortViewCountText?: { simpleText?: string };
                  };
                }>;
              };
            }>;
          };
        };
      };
    };
  };

  const sections =
    data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents ||
    [];
  const videos: YouTubeVideoResult[] = [];
  const seen = new Set<string>();

  for (const sec of sections) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const item of items) {
      const vr = item?.videoRenderer;
      const vid = vr?.videoId;
      if (!vid || seen.has(vid)) continue;
      seen.add(vid);

      const title =
        vr?.title?.runs?.map((r) => r.text || '').join('').trim() || 'Video YouTube';
      const channel =
        vr?.ownerText?.runs?.[0]?.text ||
        vr?.longBylineText?.runs?.[0]?.text ||
        'YouTube Channel';
      const duration = vr?.lengthText?.simpleText || 'LIVE';
      const views = vr?.shortViewCountText?.simpleText || '';

      videos.push({
        id: vid,
        title,
        channel,
        duration,
        views,
        thumbnail: `https://i.ytimg.com/vi/${encodeURIComponent(vid)}/hqdefault.jpg`,
        embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(vid)}?autoplay=1&playsinline=1&rel=0`,
        watchUrl: `https://www.youtube.com/watch?v=${encodeURIComponent(vid)}`,
      });

      if (videos.length >= 16) break;
    }
    if (videos.length >= 16) break;
  }

  return { query: effectiveQuery, videos };
}

export async function inspectPopupUrl(rawUrl: string): Promise<{
  url: string;
  title: string;
  frameAllowed: boolean;
  blockReason: string;
}> {
  let currentUrl = await validatePublicHttpUrl(rawUrl);

  let response: globalThis.Response | null = null;
  for (let hop = 0; hop < 3; hop++) {
    const res = await fetch(currentUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: AbortSignal.timeout(6500),
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        response = res;
        break;
      }
      const nextRaw = new URL(location, currentUrl).toString();
      currentUrl = await validatePublicHttpUrl(nextRaw);
      continue;
    }

    response = res;
    break;
  }

  if (!response) {
    return {
      url: currentUrl.toString(),
      title: currentUrl.hostname,
      frameAllowed: true,
      blockReason: '',
    };
  }

  const xfo = (response.headers.get('x-frame-options') || '').toLowerCase();
  const csp = (response.headers.get('content-security-policy') || '').toLowerCase();

  let frameAllowed = true;
  let blockReason = '';

  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    frameAllowed = false;
    blockReason = `Situs ${currentUrl.hostname} menetapkan kebijakan keamanan X-Frame-Options (${xfo.toUpperCase()}) sehingga menolak dimuat di dalam frame.`;
  } else if (csp.includes('frame-ancestors')) {
    const directiveMatch = csp.match(/frame-ancestors\s+([^;]+)/);
    const ancestors = directiveMatch?.[1]?.trim() || '';
    if (ancestors && !ancestors.includes('*')) {
      frameAllowed = false;
      blockReason = `Situs ${currentUrl.hostname} membatasi penyematan melalui Content-Security-Policy (frame-ancestors).`;
    }
  }

  let title = currentUrl.hostname;
  try {
    const ct = response.headers.get('content-type') || '';
    if (ct.includes('text/html')) {
      const reader = response.body?.getReader();
      if (reader) {
        let htmlSnippet = '';
        const decoder = new TextDecoder();
        while (htmlSnippet.length < 32768) {
          const chunk = await reader.read();
          if (chunk.done) break;
          htmlSnippet += decoder.decode(chunk.value, { stream: true });
          if (htmlSnippet.toLowerCase().includes('</head>')) break;
        }
        await reader.cancel().catch(() => undefined);
        const titleMatch = htmlSnippet.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        if (titleMatch?.[1]) {
          title = titleMatch[1].replace(/\s+/g, ' ').trim().slice(0, 140) || title;
        }
      }
    }
  } catch {
    // ignore partial html title parse errors
  }

  return {
    url: currentUrl.toString(),
    title,
    frameAllowed,
    blockReason,
  };
}
