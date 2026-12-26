import { DataExchangeHistoryRecord } from '../../../core/services/workspace-hub.service';

export type ExportEntity = 'products' | 'invoices' | 'customers' | 'suppliers';
export type ExportFormat = 'csv' | 'json';
export type ExportDelimiter = ';' | ',' | '\t';
export type ExportEncoding = 'utf-8-bom' | 'utf-8';

export interface ExportColumnDef {
  key: string;
  labelKey: string;
  defaultSelected: boolean;
}

export interface ExportEntityProfile {
  entity: ExportEntity;
  icon: string;
  labelKey: string;
  descKey: string;
  previewEndpoint: string;
  supportsDateFilter: boolean;
  columns: ExportColumnDef[];
}

export interface UnsupportedExportScope {
  id: 'categories' | 'stock_movements';
  icon: string;
  labelKey: string;
  descKey: string;
  reasonKey: string;
}

export interface ExportTemplatePreset {
  id: string;
  name: string;
  entity: ExportEntity;
  format: ExportFormat;
  delimiter: ExportDelimiter;
  encoding: ExportEncoding;
  columnKeys: string[];
  updatedAt: string;
}

export interface ExportValidationResult {
  valid: boolean;
  reasonCode: 'OK' | 'EMPTY' | 'HTTP_501' | 'HTML_RESPONSE' | 'JSON_FALLBACK_FOR_CSV' | 'INVALID_JSON' | 'MOCK_EMPTY_ENVELOPE' | 'MIME_MISMATCH';
  detectedMime: string;
}

export interface HistoryFilters {
  search: string;
  type: string;
  status: string;
  entity: string;
}

export const EXPORT_TEMPLATES_STORAGE_KEY = 'smp.dataExchange.exportTemplates.v1';

export const EXPORT_PROFILES: Record<ExportEntity, ExportEntityProfile> = {
  products: {
    entity: 'products',
    icon: 'package',
    labelKey: 'workspaces.dataExchange.entity_products',
    descKey: 'workspaces.dataExchange.exp_products',
    previewEndpoint: '/produits',
    supportsDateFilter: false,
    columns: [
      { key: 'sku', labelKey: 'workspaces.dataExchange.exportHub.c_sku', defaultSelected: true },
      { key: 'nom', labelKey: 'workspaces.dataExchange.exportHub.c_nom', defaultSelected: true },
      { key: 'categorie', labelKey: 'workspaces.dataExchange.exportHub.c_categorie', defaultSelected: true },
      { key: 'codeBarres', labelKey: 'workspaces.dataExchange.exportHub.c_barcode', defaultSelected: true },
      { key: 'prixAchat', labelKey: 'workspaces.dataExchange.exportHub.c_buy_price', defaultSelected: true },
      { key: 'prixVente', labelKey: 'workspaces.dataExchange.exportHub.c_sell_price', defaultSelected: true },
      { key: 'tauxTva', labelKey: 'workspaces.dataExchange.exportHub.c_vat', defaultSelected: true },
      { key: 'stockTotal', labelKey: 'workspaces.dataExchange.exportHub.c_stock', defaultSelected: true },
      { key: 'statut', labelKey: 'workspaces.dataExchange.exportHub.c_status', defaultSelected: false },
    ],
  },
  invoices: {
    entity: 'invoices',
    icon: 'receipt',
    labelKey: 'workspaces.entreprise.nav.invoices',
    descKey: 'workspaces.dataExchange.exp_invoices',
    previewEndpoint: '/factures',
    supportsDateFilter: true,
    columns: [
      { key: 'numero', labelKey: 'workspaces.dataExchange.exportHub.c_inv_num', defaultSelected: true },
      { key: 'date', labelKey: 'workspaces.dataExchange.exportHub.c_date', defaultSelected: true },
      { key: 'client', labelKey: 'workspaces.dataExchange.exportHub.c_client', defaultSelected: true },
      { key: 'totalHt', labelKey: 'workspaces.dataExchange.exportHub.c_total_ht', defaultSelected: true },
      { key: 'totalTtc', labelKey: 'workspaces.dataExchange.exportHub.c_total_ttc', defaultSelected: true },
      { key: 'statut', labelKey: 'workspaces.dataExchange.exportHub.c_status', defaultSelected: true },
      { key: 'modePaiement', labelKey: 'workspaces.dataExchange.exportHub.c_payment', defaultSelected: false },
    ],
  },
  customers: {
    entity: 'customers',
    icon: 'users',
    labelKey: 'workspaces.dataExchange.entity_customers',
    descKey: 'workspaces.dataExchange.exp_customers',
    previewEndpoint: '/customers',
    supportsDateFilter: false,
    columns: [
      { key: 'name', labelKey: 'workspaces.dataExchange.exportHub.c_name', defaultSelected: true },
      { key: 'phone', labelKey: 'workspaces.dataExchange.exportHub.c_phone', defaultSelected: true },
      { key: 'email', labelKey: 'workspaces.dataExchange.exportHub.c_email', defaultSelected: true },
      { key: 'address', labelKey: 'workspaces.dataExchange.exportHub.c_address', defaultSelected: true },
      { key: 'solde', labelKey: 'workspaces.dataExchange.exportHub.c_balance', defaultSelected: false },
    ],
  },
  suppliers: {
    entity: 'suppliers',
    icon: 'building-2',
    labelKey: 'workspaces.dataExchange.entity_suppliers',
    descKey: 'workspaces.dataExchange.exp_suppliers',
    previewEndpoint: '/admin/procurement/suppliers',
    supportsDateFilter: false,
    columns: [
      { key: 'name', labelKey: 'workspaces.dataExchange.exportHub.c_name', defaultSelected: true },
      { key: 'phone', labelKey: 'workspaces.dataExchange.exportHub.c_phone', defaultSelected: true },
      { key: 'email', labelKey: 'workspaces.dataExchange.exportHub.c_email', defaultSelected: true },
      { key: 'contact', labelKey: 'workspaces.dataExchange.exportHub.c_contact', defaultSelected: false },
    ],
  },
};

export const EXPORT_PROFILE_LIST: ExportEntityProfile[] = [
  EXPORT_PROFILES.products,
  EXPORT_PROFILES.invoices,
  EXPORT_PROFILES.customers,
  EXPORT_PROFILES.suppliers,
];

export const UNSUPPORTED_EXPORT_SCOPE: UnsupportedExportScope[] = [
  {
    id: 'categories',
    icon: 'folder-tree',
    labelKey: 'workspaces.dataExchange.exportHub.scope_cat_title',
    descKey: 'workspaces.dataExchange.exportHub.scope_cat_desc',
    reasonKey: 'workspaces.dataExchange.exportHub.scope_no_endpoint',
  },
  {
    id: 'stock_movements',
    icon: 'warehouse',
    labelKey: 'workspaces.dataExchange.exportHub.scope_stock_title',
    descKey: 'workspaces.dataExchange.exportHub.scope_stock_desc',
    reasonKey: 'workspaces.dataExchange.exportHub.scope_no_endpoint',
  },
];

/**
 * Strictly validates an HTTP export response before allowing any browser download.
 * Prevents saving JSON fallback envelopes, HTML error pages, or empty payloads as CSV/JSON files.
 */
export function validateExportResponse(
  status: number,
  contentType: string,
  body: string,
  expectedFormat: ExportFormat,
): ExportValidationResult {
  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  const trimmed = (body || '').replace(/^\uFEFF/, '').trim();

  if (status === 501) {
    return { valid: false, reasonCode: 'HTTP_501', detectedMime: mime || 'unknown' };
  }
  if (!trimmed) {
    return { valid: false, reasonCode: 'EMPTY', detectedMime: mime || 'unknown' };
  }
  if (mime.includes('text/html') || /^<!doctype html/i.test(trimmed) || /^<html/i.test(trimmed)) {
    return { valid: false, reasonCode: 'HTML_RESPONSE', detectedMime: mime || 'text/html' };
  }

  if (expectedFormat === 'csv') {
    const looksLikeJson =
      mime.includes('application/json') ||
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'));
    if (looksLikeJson) {
      return { valid: false, reasonCode: 'JSON_FALLBACK_FOR_CSV', detectedMime: mime || 'application/json' };
    }
    if (mime && !mime.includes('text/csv') && !mime.includes('text/plain') && !mime.includes('application/octet-stream')) {
      return { valid: false, reasonCode: 'MIME_MISMATCH', detectedMime: mime };
    }
    return { valid: true, reasonCode: 'OK', detectedMime: mime || 'text/csv' };
  }

  // JSON validation
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { valid: false, reasonCode: 'INVALID_JSON', detectedMime: mime || 'unknown' };
  }

  if (isEmptyPaginatedMockEnvelope(parsed)) {
    return { valid: false, reasonCode: 'MOCK_EMPTY_ENVELOPE', detectedMime: mime || 'application/json' };
  }

  return { valid: true, reasonCode: 'OK', detectedMime: mime || 'application/json' };
}

/**
 * Detects the generic paginated empty envelope returned by server.cjs fallback for unmigrated GET routes.
 */
export function isEmptyPaginatedMockEnvelope(value: unknown): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const obj = value as Record<string, unknown>;
  return (
    Array.isArray(obj['content']) &&
    obj['content'].length === 0 &&
    obj['totalElements'] === 0 &&
    typeof obj['pageSize'] === 'number' &&
    typeof obj['hasNext'] === 'boolean' &&
    typeof obj['hasPrevious'] === 'boolean'
  );
}

/**
 * Safely escapes a single cell for RFC-4180 CSV serialization.
 */
export function escapeCsvCell(value: unknown, delimiter: ExportDelimiter): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (str.includes('"') || str.includes(delimiter) || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Builds an RFC-4180 CSV payload using selected column keys in exact user order.
 */
export function buildCsvContent(
  rows: Record<string, unknown>[],
  columnKeys: string[],
  delimiter: ExportDelimiter,
  encoding: ExportEncoding,
): string {
  const header = columnKeys.map((k) => escapeCsvCell(k, delimiter)).join(delimiter);
  const body = rows.map((row) =>
    columnKeys.map((k) => escapeCsvCell(row[k], delimiter)).join(delimiter),
  );
  const joined = [header, ...body].join('\r\n');
  return encoding === 'utf-8-bom' ? `\uFEFF${joined}` : joined;
}

/**
 * Filters real API history records strictly in memory (zero fake records).
 */
export function filterHistoryRecords(
  records: DataExchangeHistoryRecord[],
  filters: HistoryFilters,
): DataExchangeHistoryRecord[] {
  const q = (filters.search || '').trim().toLowerCase();
  const type = (filters.type || 'ALL').toUpperCase();
  const status = (filters.status || 'ALL').toUpperCase();
  const entity = (filters.entity || 'ALL').toLowerCase();

  return records.filter((r) => {
    if (type !== 'ALL' && (r.type || '').toUpperCase() !== type) return false;
    if (status !== 'ALL' && (r.status || '').toUpperCase() !== status) return false;
    if (entity !== 'all' && (r.entity || '').toLowerCase() !== entity) return false;
    if (!q) return true;
    const haystack = [
      r.id,
      r.type,
      r.source,
      r.entity,
      r.status,
      r.summary,
      r.performedBy,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });
}

export function paginateItems<T>(items: T[], page: number, pageSize: number): {
  slice: T[];
  total: number;
  page: number;
  totalPages: number;
} {
  const total = items.length;
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize;
  return {
    slice: items.slice(start, start + safeSize),
    total,
    page: safePage,
    totalPages,
  };
}

export function moveColumn(keys: string[], index: number, direction: -1 | 1): string[] {
  const target = index + direction;
  if (target < 0 || target >= keys.length) return [...keys];
  const copy = [...keys];
  [copy[index], copy[target]] = [copy[target], copy[index]];
  return copy;
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadExportTemplates(): ExportTemplatePreset[] {
  const st = safeStorage();
  if (!st) return [];
  try {
    const raw = st.getItem(EXPORT_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ExportTemplatePreset[]) : [];
  } catch {
    return [];
  }
}

export function saveExportTemplate(
  preset: Omit<ExportTemplatePreset, 'id' | 'updatedAt'>,
): ExportTemplatePreset[] {
  const name = preset.name.trim();
  const current = loadExportTemplates();
  if (!name) return current;

  const id = `${preset.entity}:${preset.format}:${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const entry: ExportTemplatePreset = {
    ...preset,
    id,
    name,
    columnKeys: [...preset.columnKeys],
    updatedAt: new Date().toISOString(),
  };

  const merged = [entry, ...current.filter((p) => p.id !== id)].slice(0, 20);
  const st = safeStorage();
  if (st) {
    try {
      st.setItem(EXPORT_TEMPLATES_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore quota failures cleanly
    }
  }
  return merged;
}

export function deleteExportTemplate(id: string): ExportTemplatePreset[] {
  const filtered = loadExportTemplates().filter((p) => p.id !== id);
  const st = safeStorage();
  if (st) {
    try {
      st.setItem(EXPORT_TEMPLATES_STORAGE_KEY, JSON.stringify(filtered));
    } catch {
      // ignore
    }
  }
  return filtered;
}
