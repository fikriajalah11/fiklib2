import fs from 'node:fs';
import { getRichCollectionSections, type CollectionSection } from './collectionContent.ts';

function normalizeIndonesianPdfChars(input: string): string {
  return input
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, '-')
    .replace(/•/g, '*')
    .replace(/·/g, '-')
    .replace(/…/g, '...')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ');
}

function escapePdfText(input: string): string {
  return normalizeIndonesianPdfChars(input)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface SamplePdfMetadata {
  id: string;
  title: string;
  authors: string[];
  docType: string;
  year: number;
  publisher: string;
  abstract: string;
  identifier: string;
  keywords?: string;
  shelfLocation?: string;
  classificationNumber?: string;
  sections?: CollectionSection[];
}

interface PdfLineItem {
  text: string;
  font: 'F1' | 'F2';
  size: number;
  leading: number;
  gapBefore?: number;
}

/**
 * Generates a standards-compliant multi-page PDF 1.4 document with full readable
 * metadata, abstract, and chapter content stored reliably on disk.
 */
export function writeSamplePdfFile(destPath: string, meta: SamplePdfMetadata): number {
  const authorsLine = meta.authors.length ? meta.authors.join(', ') : 'Tim Penulis FikLib';
  const sections =
    meta.sections && meta.sections.length > 0
      ? meta.sections
      : getRichCollectionSections({
          id: meta.id,
          title: meta.title,
          docType: meta.docType,
          description: meta.abstract,
          authors: meta.authors,
          keywords: meta.keywords,
        });

  const items: PdfLineItem[] = [
    {
      text: 'FIKLIB - FIKRI LIBRARY INSTITUTIONAL REPOSITORY',
      font: 'F2',
      size: 11,
      leading: 16,
    },
    {
      text: `${meta.docType} | Tahun ${meta.year} | ${meta.identifier}`,
      font: 'F1',
      size: 9,
      leading: 14,
    },
  ];

  for (const line of wrapText(meta.title, 58)) {
    items.push({ text: line, font: 'F2', size: 15, leading: 20, gapBefore: 4 });
  }

  items.push({
    text: `Penulis: ${authorsLine}`,
    font: 'F1',
    size: 10.5,
    leading: 15,
    gapBefore: 10,
  });
  items.push({
    text: `Penerbit: ${meta.publisher}`,
    font: 'F1',
    size: 10.5,
    leading: 15,
  });
  if (meta.classificationNumber) {
    items.push({
      text: `Klasifikasi: ${meta.classificationNumber}${meta.shelfLocation ? ` | Lokasi: ${meta.shelfLocation}` : ''}`,
      font: 'F1',
      size: 9.5,
      leading: 14,
    });
  }
  if (meta.keywords) {
    for (const kwLine of wrapText(`Kata Kunci: ${meta.keywords}`, 76)) {
      items.push({ text: kwLine, font: 'F1', size: 9.5, leading: 14 });
    }
  }

  items.push({
    text: 'ABSTRAK & RINGKASAN KOLEKSI',
    font: 'F2',
    size: 11.5,
    leading: 17,
    gapBefore: 14,
  });
  for (const line of wrapText(meta.abstract, 78)) {
    items.push({ text: line, font: 'F1', size: 10, leading: 15 });
  }

  for (const section of sections) {
    items.push({
      text: section.heading,
      font: 'F2',
      size: 11.5,
      leading: 17,
      gapBefore: 14,
    });
    for (const line of wrapText(section.body, 78)) {
      items.push({ text: line, font: 'F1', size: 10, leading: 15 });
    }
  }

  items.push({
    text: 'Dokumen resmi ini disimpan dalam repositori FikLib dengan standar metadata Dublin Core (ISO 15836).',
    font: 'F1',
    size: 8.5,
    leading: 13,
    gapBefore: 16,
  });

  // Paginate onto A4 (595 x 842)
  const pages: string[] = [];
  let currentY = 780;
  let pageCommands: string[] = [];

  const flushPage = (pageNum: number) => {
    const footer = `BT /F1 8.5 Tf 56 36 Td (FikLib Digital Repository - ${escapePdfText(meta.id)} - Halaman ${pageNum}) Tj ET`;
    pages.push(`${pageCommands.join('\n')}\n${footer}`);
  };

  for (const item of items) {
    const needed = item.leading + (item.gapBefore || 0);
    if (currentY - needed < 66 && pageCommands.length > 0) {
      flushPage(pages.length + 1);
      pageCommands = [];
      currentY = 780;
    } else if (item.gapBefore) {
      currentY -= item.gapBefore;
    }

    pageCommands.push(
      `BT /${item.font} ${item.size} Tf 56 ${currentY} Td (${escapePdfText(item.text)}) Tj ET`
    );
    currentY -= item.leading;
  }

  if (pageCommands.length > 0) {
    flushPage(pages.length + 1);
  }

  // Object layout:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold,
  // 5..: alternating Page obj + Content stream obj
  const objects: string[] = [];
  const pageObjNums: number[] = [];

  let nextObjNum = 5;
  for (let i = 0; i < pages.length; i++) {
    const pageObjNum = nextObjNum++;
    const contentObjNum = nextObjNum++;
    pageObjNums.push(pageObjNum);

    const streamContent = pages[i];
    const streamLength = Buffer.byteLength(streamContent, 'latin1');

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream\nendobj\n`
    );
  }

  const headerObjects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pageObjNums.length} >>\nendobj\n`,
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n',
  ];

  const allObjects = [...headerObjects, ...objects];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of allObjects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${allObjects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= allObjects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${allObjects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const buf = Buffer.from(pdf, 'latin1');
  fs.writeFileSync(destPath, buf);
  return buf.length;
}
