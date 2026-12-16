import fs from 'node:fs';

function escapePdfText(input: string): string {
  return input
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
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
}

/**
 * Generates a standards-compliant PDF 1.4 document with real readable text streams
 * for initial demonstration works stored in disk storage.
 */
export function writeSamplePdfFile(destPath: string, meta: SamplePdfMetadata): number {
  const titleLines = wrapText(meta.title, 62).slice(0, 4);
  const abstractLines = wrapText(meta.abstract, 78).slice(0, 14);
  const authorsLine = meta.authors.join(', ');

  const commands: string[] = [
    'BT',
    '/F2 11 Tf',
    '56 760 Td',
    `(${escapePdfText('FIKLIB - FIKRI LIBRARY INSTITUTIONAL REPOSITORY')}) Tj`,
    '0 -18 Td',
    '/F1 9 Tf',
    `(${escapePdfText(`${meta.docType} | Tahun ${meta.year} | ${meta.identifier}`)}) Tj`,
    '0 -28 Td',
    '/F2 16 Tf',
  ];

  for (const line of titleLines) {
    commands.push(`(${escapePdfText(line)}) Tj`);
    commands.push('0 -20 Td');
  }

  commands.push('0 -8 Td');
  commands.push('/F1 11 Tf');
  commands.push(`(${escapePdfText('Penulis: ' + authorsLine)}) Tj`);
  commands.push('0 -16 Td');
  commands.push(`(${escapePdfText('Penerbit: ' + meta.publisher)}) Tj`);
  commands.push('0 -28 Td');
  commands.push('/F2 12 Tf');
  commands.push('(ABSTRAK / ABSTRACT) Tj');
  commands.push('0 -18 Td');
  commands.push('/F1 10 Tf');

  for (const line of abstractLines) {
    commands.push(`(${escapePdfText(line)}) Tj`);
    commands.push('0 -15 Td');
  }

  commands.push('0 -24 Td');
  commands.push('/F1 9 Tf');
  commands.push(
    `(${escapePdfText('Dokumen arsip digital ini disimpan dan didistribusikan melalui FikLib Repository.')}) Tj`
  );
  commands.push('0 -14 Td');
  commands.push(
    `(${escapePdfText('Metadata mengikuti standar Dublin Core (ISO 15836) untuk sitasi dan preservasi jangka panjang.')}) Tj`
  );
  commands.push('ET');

  const streamContent = commands.join('\n');
  const streamLength = Buffer.byteLength(streamContent, 'utf8');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n',
    `6 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamContent}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const buf = Buffer.from(pdf, 'utf8');
  fs.writeFileSync(destPath, buf);
  return buf.length;
}
