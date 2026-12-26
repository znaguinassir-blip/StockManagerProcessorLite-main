export type ImportEntity = 'products' | 'customers' | 'suppliers';
export type DelimiterOption = 'auto' | ';' | ',' | '\t';
export type ActualDelimiter = ';' | ',' | '\t';

export interface ParsedDelimitedResult {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: ActualDelimiter;
  rawLineCount: number;
  emptyLinesSkipped: number;
  raggedRowLines: number[];
  duplicateHeadersRenamed: string[];
  errorCode: 'EMPTY_FILE' | 'HEADER_ONLY' | null;
}

export const LARGE_FILE_ROW_THRESHOLD = 2000;
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 Mo safety guard

/**
 * Detects the most probable delimiter by scoring quote-aware splits across
 * the first few non-empty lines.
 */
export function detectDelimiter(lines: string[]): ActualDelimiter {
  const sample = lines.slice(0, Math.min(lines.length, 5));
  const candidates: ActualDelimiter[] = ['\t', ';', ','];
  let best: ActualDelimiter = ';';
  let bestScore = -1;

  for (const delim of candidates) {
    const counts = sample.map((line) => splitDelimitedLine(line, delim).length);
    const first = counts[0] ?? 1;
    if (first <= 1) continue;
    const consistent = counts.filter((c) => c === first).length;
    const score = first * 10 + consistent * 5;
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

/**
 * RFC-4180 quote-aware single-line splitter.
 * Preserves delimiters inside double-quoted values and unescapes doubled quotes ("").
 */
export function splitDelimitedLine(line: string, delim: ActualDelimiter): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === delim && !inQuotes) {
      cells.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses CSV/TSV/TXT text strictly in memory (zero network or DB writes).
 */
export function parseDelimitedContent(
  text: string,
  delimiterOption: DelimiterOption = 'auto',
): ParsedDelimitedResult {
  const cleaned = text.replace(/^\uFEFF/, '');
  const allLines = cleaned.split(/\r?\n/);
  const nonEmptyLines = allLines.filter((l) => l.trim().length > 0);
  const emptyLinesSkipped = Math.max(0, allLines.length - nonEmptyLines.length);

  if (nonEmptyLines.length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter: delimiterOption === 'auto' ? ';' : delimiterOption,
      rawLineCount: 0,
      emptyLinesSkipped,
      raggedRowLines: [],
      duplicateHeadersRenamed: [],
      errorCode: 'EMPTY_FILE',
    };
  }

  const delimiter: ActualDelimiter =
    delimiterOption === 'auto' ? detectDelimiter(nonEmptyLines) : delimiterOption;

  const rawHeaders = splitDelimitedLine(nonEmptyLines[0], delimiter);
  const seen = new Map<string, number>();
  const duplicateHeadersRenamed: string[] = [];
  const headers = rawHeaders.map((h, idx) => {
    const base = h.trim() || `COL_${idx + 1}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    if (count > 1) {
      const renamed = `${base}_${count}`;
      duplicateHeadersRenamed.push(`${base} -> ${renamed}`);
      return renamed;
    }
    return base;
  });

  if (nonEmptyLines.length === 1) {
    return {
      headers,
      rows: [],
      delimiter,
      rawLineCount: 1,
      emptyLinesSkipped,
      raggedRowLines: [],
      duplicateHeadersRenamed,
      errorCode: 'HEADER_ONLY',
    };
  }

  const raggedRowLines: number[] = [];
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < nonEmptyLines.length; i++) {
    const cells = splitDelimitedLine(nonEmptyLines[i], delimiter);
    if (cells.length !== headers.length) {
      raggedRowLines.push(i + 1);
    }
    const row: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      row[headers[c]] = cells[c] ?? '';
    }
    rows.push(row);
  }

  return {
    headers,
    rows,
    delimiter,
    rawLineCount: nonEmptyLines.length,
    emptyLinesSkipped,
    raggedRowLines,
    duplicateHeadersRenamed,
    errorCode: null,
  };
}

/**
 * Matches Sage 50 / Sage 100 and standard French/English column names
 * against SMP Lite target fields.
 */
export function autoMapHeaders(headers: string[], entity: ImportEntity): Record<string, string> {
  const next: Record<string, string> = {};
  const normalized = headers.map((raw) => ({
    raw,
    norm: raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, ''),
  }));

  const pick = (...patterns: string[]) =>
    normalized.find((h) => patterns.some((p) => h.norm.includes(p)))?.raw ?? '';

  if (entity === 'products') {
    next['sku'] = pick('ar_ref', 'ref', 'sku', 'code_art', 'codeart');
    next['nom'] = pick('ar_design', 'design', 'nom', 'name', 'libelle', 'intitule');
    next['categorie'] = pick('fa_codefamille', 'famille', 'categ', 'category');
    next['codeBarres'] = pick('ar_codebarre', 'barre', 'ean', 'barcode', 'gtin');
    next['prixAchat'] = pick('ar_prixach', 'prixach', 'achat', 'cost', 'purchase');
    next['prixVente'] = pick('ar_prixven', 'prixven', 'vente', 'sale', 'price');
    next['tauxTva'] = pick('ar_tva', 'tva', 'tax', 'vat');
    next['stock'] = pick('qte_stock', 'qte', 'stock', 'qty', 'quantity');
  } else {
    next['name'] = pick('ct_intitule', 'intitule', 'raison', 'nom', 'name', 'societe');
    next['phone'] = pick('ct_telephone', 'tel', 'phone', 'mobile');
    next['email'] = pick('ct_email', 'email', 'mail');
    if (entity === 'customers') {
      next['address'] = pick('ct_adresse', 'adresse', 'address', 'rue');
    }
  }
  return next;
}

export function formatFileSize(bytes: number): string {
  const val = Number(bytes) || 0;
  if (val <= 0) return '0 o';
  if (val < 1024) return `${val} o`;
  if (val < 1024 * 1024) return `${(val / 1024).toFixed(1)} Ko`;
  return `${(val / (1024 * 1024)).toFixed(2)} Mo`;
}
