import {
  LARGE_FILE_ROW_THRESHOLD,
  MAX_FILE_SIZE_BYTES,
  autoMapHeaders,
  detectDelimiter,
  formatFileSize,
  parseDelimitedContent,
  splitDelimitedLine,
} from './sage-csv-parser';

describe('sage-csv-parser', () => {
  it('detects semicolon, comma, and tab delimiters reliably', () => {
    expect(detectDelimiter(['AR_Ref;AR_Design;AR_PrixVen', 'A1;Vis;12.5'])).toBe(';');
    expect(detectDelimiter(['AR_Ref,AR_Design,AR_PrixVen', 'A1,Vis,12.5'])).toBe(',');
    expect(detectDelimiter(['AR_Ref\tAR_Design\tAR_PrixVen', 'A1\tVis\t12.5'])).toBe('\t');
  });

  it('splits RFC-4180 quoted fields containing delimiters and escaped quotes', () => {
    const line = '"AR-01";"Vis ""inox"" 4x40; lot A";12,50';
    expect(splitDelimitedLine(line, ';')).toEqual([
      'AR-01',
      'Vis "inox" 4x40; lot A',
      '12,50',
    ]);
  });

  it('strips UTF-8 BOM and parses valid delimited rows', () => {
    const content =
      '\uFEFFAR_Ref;AR_Design;AR_PrixVen\r\n' +
      'P-001;"Boulon; M8";15.00\r\n' +
      '\r\n' +
      'P-002;Écrou M8;4.50\r\n';

    const result = parseDelimitedContent(content, 'auto');
    expect(result.errorCode).toBeNull();
    expect(result.delimiter).toBe(';');
    expect(result.headers).toEqual(['AR_Ref', 'AR_Design', 'AR_PrixVen']);
    expect(result.rows.length).toBe(2);
    expect(result.emptyLinesSkipped).toBeGreaterThanOrEqual(1);
    expect(result.rows[0]['AR_Design']).toBe('Boulon; M8');
    expect(result.raggedRowLines).toEqual([]);
  });

  it('returns EMPTY_FILE for blank content', () => {
    const result = parseDelimitedContent('   \r\n  \n');
    expect(result.errorCode).toBe('EMPTY_FILE');
    expect(result.headers).toEqual([]);
    expect(result.rows).toEqual([]);
  });

  it('returns HEADER_ONLY when only headers exist', () => {
    const result = parseDelimitedContent('AR_Ref;AR_Design;AR_PrixVen\n');
    expect(result.errorCode).toBe('HEADER_ONLY');
    expect(result.headers).toEqual(['AR_Ref', 'AR_Design', 'AR_PrixVen']);
    expect(result.rows).toEqual([]);
  });

  it('renames duplicate and empty headers and tracks ragged rows', () => {
    const content = [
      'AR_Ref;;AR_Ref;Note',
      'A1;x;A1-bis;ok',
      'A2;y',
    ].join('\n');

    const result = parseDelimitedContent(content, ';');
    expect(result.errorCode).toBeNull();
    expect(result.headers).toEqual(['AR_Ref', 'COL_2', 'AR_Ref_2', 'Note']);
    expect(result.duplicateHeadersRenamed).toEqual(['AR_Ref -> AR_Ref_2']);
    expect(result.raggedRowLines).toEqual([3]);
    expect(result.rows[1]['Note']).toBe('');
  });

  it('honors manual delimiter override', () => {
    const content = 'A,B,C\n1,2,3\n';
    const result = parseDelimitedContent(content, ';');
    expect(result.delimiter).toBe(';');
    expect(result.headers).toEqual(['A,B,C']);
  });

  it('handles large 10,000-row CSV files cleanly', () => {
    const lines = ['AR_Ref;AR_Design;AR_PrixVen;Qte_Stock'];
    for (let i = 1; i <= 10000; i++) {
      lines.push(`REF-${i};"Article ${i}; serie A";${(i % 100) + 1}.50;${i % 50}`);
    }
    const result = parseDelimitedContent(lines.join('\n'), 'auto');
    expect(result.errorCode).toBeNull();
    expect(result.rows.length).toBe(10000);
    expect(result.rows.length).toBeGreaterThan(LARGE_FILE_ROW_THRESHOLD);
    expect(result.raggedRowLines.length).toBe(0);
    expect(result.rows[9999]['AR_Ref']).toBe('REF-10000');
  });

  it('auto-maps Sage 50/100 columns for products, customers, and suppliers', () => {
    const productMap = autoMapHeaders(
      [
        'AR_Ref',
        'AR_Design',
        'FA_CodeFamille',
        'AR_CodeBarre',
        'AR_PrixAch',
        'AR_PrixVen',
        'AR_TVA',
        'Qte_Stock',
      ],
      'products',
    );
    expect(productMap).toEqual({
      sku: 'AR_Ref',
      nom: 'AR_Design',
      categorie: 'FA_CodeFamille',
      codeBarres: 'AR_CodeBarre',
      prixAchat: 'AR_PrixAch',
      prixVente: 'AR_PrixVen',
      tauxTva: 'AR_TVA',
      stock: 'Qte_Stock',
    });

    const customerMap = autoMapHeaders(
      ['CT_Intitule', 'CT_Telephone', 'CT_EMail', 'CT_Adresse'],
      'customers',
    );
    expect(customerMap).toEqual({
      name: 'CT_Intitule',
      phone: 'CT_Telephone',
      email: 'CT_EMail',
      address: 'CT_Adresse',
    });

    const supplierMap = autoMapHeaders(
      ['CT_Intitule', 'CT_Telephone', 'CT_EMail', 'CT_Adresse'],
      'suppliers',
    );
    expect(supplierMap).toEqual({
      name: 'CT_Intitule',
      phone: 'CT_Telephone',
      email: 'CT_EMail',
    });
  });

  it('formats file sizes cleanly and keeps 15 MB safety guard', () => {
    expect(MAX_FILE_SIZE_BYTES).toBe(15 * 1024 * 1024);
    expect(formatFileSize(0)).toBe('0 o');
    expect(formatFileSize(512)).toBe('512 o');
    expect(formatFileSize(2048)).toBe('2.0 Ko');
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.00 Mo');
  });
});
