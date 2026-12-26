import { DataExchangeHistoryRecord } from '../../../core/services/workspace-hub.service';
import {
  EXPORT_PROFILES,
  UNSUPPORTED_EXPORT_SCOPE,
  buildCsvContent,
  escapeCsvCell,
  filterHistoryRecords,
  isEmptyPaginatedMockEnvelope,
  moveColumn,
  paginateItems,
  validateExportResponse,
} from './export-engine';

describe('export-engine', () => {
  it('exposes contract-aligned export profiles and separates unsupported scopes', () => {
    expect(Object.keys(EXPORT_PROFILES)).toEqual(['products', 'invoices', 'customers', 'suppliers']);
    expect(UNSUPPORTED_EXPORT_SCOPE.map((s) => s.id)).toEqual(['categories', 'stock_movements']);
  });

  it('blocks mock JSON fallback envelope returned for CSV export requests', () => {
    const mockFallback = JSON.stringify({
      content: [],
      page: 0,
      number: 0,
      pageSize: 20,
      size: 20,
      totalElements: 0,
      totalPages: 1,
      hasNext: false,
      hasPrevious: false,
    });

    const csvRes = validateExportResponse(200, 'application/json; charset=utf-8', mockFallback, 'csv');
    expect(csvRes.valid).toBe(false);
    expect(csvRes.reasonCode).toBe('JSON_FALLBACK_FOR_CSV');

    const jsonRes = validateExportResponse(200, 'application/json; charset=utf-8', mockFallback, 'json');
    expect(jsonRes.valid).toBe(false);
    expect(jsonRes.reasonCode).toBe('MOCK_EMPTY_ENVELOPE');
    expect(isEmptyPaginatedMockEnvelope(JSON.parse(mockFallback))).toBe(true);
  });

  it('blocks HTTP 501, HTML error pages, empty bodies, invalid JSON, and MIME mismatches', () => {
    expect(validateExportResponse(501, 'application/json', '{}', 'json').reasonCode).toBe('HTTP_501');
    expect(validateExportResponse(200, 'text/html', '<!DOCTYPE html><html></html>', 'csv').reasonCode).toBe('HTML_RESPONSE');
    expect(validateExportResponse(200, 'text/csv', '   ', 'csv').reasonCode).toBe('EMPTY');
    expect(validateExportResponse(200, 'application/json', '{bad', 'json').reasonCode).toBe('INVALID_JSON');
    expect(validateExportResponse(200, 'application/pdf', '%PDF-1.7', 'csv').reasonCode).toBe('MIME_MISMATCH');
  });

  it('accepts genuine valid CSV and JSON export responses', () => {
    const csvOk = validateExportResponse(200, 'text/csv; charset=utf-8', 'sku;nom\r\nA1;Vis\r\n', 'csv');
    expect(csvOk.valid).toBe(true);
    expect(csvOk.reasonCode).toBe('OK');

    const jsonOk = validateExportResponse(200, 'application/json', '[{"sku":"A1","nom":"Vis"}]', 'json');
    expect(jsonOk.valid).toBe(true);
    expect(jsonOk.reasonCode).toBe('OK');
  });

  it('serializes RFC-4180 CSV with UTF-8 BOM, escaping, and exact column ordering', () => {
    expect(escapeCsvCell('Vis "inox"; 4x40', ';')).toBe('"Vis ""inox""; 4x40"');
    const csv = buildCsvContent(
      [{ sku: 'A1', nom: 'Vis; M8', prixVente: 12.5 }],
      ['nom', 'sku', 'prixVente'],
      ';',
      'utf-8-bom',
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toBe('\uFEFFnom;sku;prixVente\r\n"Vis; M8";A1;12.5');

    const noBom = buildCsvContent([{ sku: 'A1' }], ['sku'], ',', 'utf-8');
    expect(noBom.startsWith('\uFEFF')).toBe(false);
    expect(noBom).toBe('sku\r\nA1');
  });

  it('reorders columns cleanly without mutating the original array', () => {
    const src = ['sku', 'nom', 'prix'];
    expect(moveColumn(src, 0, 1)).toEqual(['nom', 'sku', 'prix']);
    expect(moveColumn(src, 0, -1)).toEqual(['sku', 'nom', 'prix']);
    expect(src).toEqual(['sku', 'nom', 'prix']);
  });

  it('filters and paginates real history records cleanly', () => {
    const sample: DataExchangeHistoryRecord[] = [
      { id: '1', type: 'IMPORT_SAGE', source: 'SAGE', entity: 'products', status: 'SUCCESS', summary: 'OK', importedCount: 10, skippedCount: 0, errorCount: 0, performedBy: 'admin', createdAt: '2026-12-20T10:00:00Z' },
      { id: '2', type: 'EXPORT', source: 'UI', entity: 'invoices', status: 'FAILED', summary: 'Timeout', importedCount: 0, skippedCount: 0, errorCount: 1, performedBy: 'admin2', createdAt: '2026-12-21T10:00:00Z' },
      { id: '3', type: 'IMPORT_FILE', source: 'FILE', entity: 'customers', status: 'PARTIAL', summary: '2 skipped', importedCount: 5, skippedCount: 2, errorCount: 0, performedBy: 'admin', createdAt: '2026-12-22T10:00:00Z' },
    ];

    expect(filterHistoryRecords(sample, { search: 'timeout', type: 'ALL', status: 'ALL', entity: 'ALL' }).map((r) => r.id)).toEqual(['2']);
    expect(filterHistoryRecords(sample, { search: '', type: 'IMPORT_SAGE', status: 'SUCCESS', entity: 'products' }).map((r) => r.id)).toEqual(['1']);
    expect(filterHistoryRecords(sample, { search: '', type: 'ALL', status: 'PARTIAL', entity: 'ALL' }).map((r) => r.id)).toEqual(['3']);

    const p1 = paginateItems(sample, 1, 2);
    expect(p1.slice.length).toBe(2);
    expect(p1.totalPages).toBe(2);
    const p2 = paginateItems(sample, 2, 2);
    expect(p2.slice.map((r) => r.id)).toEqual(['3']);
  });
});
