import {
  DETECTED_UNSUPPORTED_EXTENSIONS,
  ENTITY_PROFILES,
  SUPPORTED_EXTENSIONS,
  UNSUPPORTED_SCOPE_ITEMS,
  analyzeImportRows,
  analyzeMapping,
  applyMappingPreset,
  autoMapForMode,
  buildTemplateCsv,
  MappingPreset,
} from './import-engine';
import { parseDelimitedContent } from './sage-csv-parser';

const mockTranslate = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}:${JSON.stringify(params)}` : key;

describe('import-engine', () => {
  it('separates supported tabular formats from detected-only formats', () => {
    expect(SUPPORTED_EXTENSIONS).toEqual(['csv', 'tsv', 'txt']);
    expect(DETECTED_UNSUPPORTED_EXTENSIONS).toContain('xlsx');
    expect(DETECTED_UNSUPPORTED_EXTENSIONS).toContain('json');
    expect(UNSUPPORTED_SCOPE_ITEMS.map((i) => i.id)).toEqual(['categories', 'initial_stock']);
  });

  it('auto-maps generic product headers including units, packaging, and conversion factor', () => {
    const headers = [
      'sku',
      'nom',
      'categorie',
      'code_barres',
      'unite',
      'conditionnement',
      'facteur_conversion',
      'prix_achat',
      'prix_vente',
      'taux_tva',
      'stock',
      'colonne_inconnue',
    ];
    const map = autoMapForMode(headers, 'products', 'file');
    expect(map['sku']).toBe('sku');
    expect(map['nom']).toBe('nom');
    expect(map['unite']).toBe('unite');
    expect(map['conditionnement']).toBe('conditionnement');
    expect(map['facteurConversion']).toBe('facteur_conversion');
    expect(map['prixAchat']).toBe('prix_achat');
    expect(map['prixVente']).toBe('prix_vente');

    const diag = analyzeMapping(headers, map, 'products');
    expect(diag.missingRequired.length).toBe(0);
    expect(diag.duplicateAssignments.length).toBe(0);
    expect(diag.unmappedSourceColumns).toEqual(['colonne_inconnue']);
  });

  it('auto-maps Sage 50/100 columns including AR_UniteVen, AR_Cond and EC_Quantite', () => {
    const headers = [
      'AR_Ref',
      'AR_Design',
      'FA_CodeFamille',
      'AR_CodeBarre',
      'AR_UniteVen',
      'AR_Cond',
      'EC_Quantite',
      'AR_PrixAch',
      'AR_PrixVen',
      'AR_TVA',
      'Qte_Stock',
    ];
    const map = autoMapForMode(headers, 'products', 'sage');
    expect(map['sku']).toBe('AR_Ref');
    expect(map['nom']).toBe('AR_Design');
    expect(map['unite']).toBe('AR_UniteVen');
    expect(map['conditionnement']).toBe('AR_Cond');
    expect(map['facteurConversion']).toBe('EC_Quantite');
  });

  it('detects missing required fields and duplicate source assignments in mapping diagnostics', () => {
    const diag = analyzeMapping(['col_a', 'col_b'], { sku: 'col_a', nom: 'col_a' }, 'products');
    expect(diag.missingRequired.length).toBe(0);
    expect(diag.duplicateAssignments.length).toBe(1);
    expect(diag.duplicateAssignments[0].sourceColumn).toBe('col_a');
    expect(diag.unmappedSourceColumns).toEqual(['col_b']);

    const missing = analyzeMapping(['col_a'], { sku: 'col_a' }, 'products');
    expect(missing.missingRequired.map((f) => f.key)).toEqual(['nom']);
  });

  it('validates products with conversion factors, negative prices, margin warnings, and duplicates', () => {
    const csv = [
      'sku;nom;unite;conditionnement;facteur_conversion;prix_achat;prix_vente;taux_tva;stock',
      'P1;Eau;bouteille;Pack;6;0.5;0.8;19;100',
      'P2;;pcs;Carton;10;1;2;19;10',
      'P3;BadConv;pcs;Carton;-2;1;2;19;10',
      'P4;ConvNoUnit;;;5;1;2;19;10',
      'P5;LowMargin;pcs;Lot;2;10;8;19;5',
      'P1;Eau dup;bouteille;Pack;6;0.5;0.8;19;10',
    ].join('\n');

    const parsed = parseDelimitedContent(csv, 'auto');
    const map = autoMapForMode(parsed.headers, 'products', 'file');

    const ignoredMode = analyzeImportRows(parsed.rows, map, 'products', true, mockTranslate);
    expect(ignoredMode[0].disposition).toBe('ACCEPTED');
    expect(ignoredMode[1].disposition).toBe('REJECTED'); // missing nom
    expect(ignoredMode[2].disposition).toBe('REJECTED'); // conversion factor <= 0
    expect(ignoredMode[3].disposition).toBe('ACCEPTED');
    expect(ignoredMode[3].hasWarning).toBe(true); // conversion without unit/packaging
    expect(ignoredMode[4].disposition).toBe('ACCEPTED');
    expect(ignoredMode[4].hasWarning).toBe(true); // buy > sell
    expect(ignoredMode[5].disposition).toBe('IGNORED'); // duplicate ignored

    const conflictMode = analyzeImportRows(parsed.rows, map, 'products', false, mockTranslate);
    expect(conflictMode[5].disposition).toBe('REJECTED'); // duplicate flagged as conflict
  });

  it('validates customers and suppliers email and required name rules', () => {
    const custMap = autoMapForMode(['nom', 'telephone', 'email', 'adresse'], 'customers', 'file');
    const custRows = [
      { nom: 'Alpha', telephone: '20111222', email: 'a@b.tn', adresse: 'Tunis' },
      { nom: 'Beta', telephone: '20333444', email: 'bad-mail', adresse: 'Sfax' },
      { nom: 'Alpha', telephone: '20111222', email: 'a@b.tn', adresse: 'Tunis' },
    ];
    const custAnalyzed = analyzeImportRows(custRows, custMap, 'customers', false, mockTranslate);
    expect(custAnalyzed[0].disposition).toBe('ACCEPTED');
    expect(custAnalyzed[1].disposition).toBe('REJECTED');
    expect(custAnalyzed[2].disposition).toBe('REJECTED');

    const supMap = autoMapForMode(['fournisseur', 'gsm', 'courriel'], 'suppliers', 'file');
    expect(supMap).toEqual({ name: 'fournisseur', phone: 'gsm', email: 'courriel' });
    const supAnalyzed = analyzeImportRows(
      [{ fournisseur: 'Global TN', gsm: '71000000', courriel: 'sales@global.tn' }],
      supMap,
      'suppliers',
      true,
      mockTranslate,
    );
    expect(supAnalyzed[0].disposition).toBe('ACCEPTED');
  });

  it('generates valid UTF-8 BOM CSV templates for both modes', () => {
    const tplProd = buildTemplateCsv('products', 'file');
    expect(tplProd.startsWith('\uFEFF')).toBe(true);
    const parsed = parseDelimitedContent(tplProd, 'auto');
    expect(parsed.errorCode).toBeNull();
    expect(parsed.headers.length).toBe(ENTITY_PROFILES.products.fields.length);
    expect(parsed.rows.length).toBe(1);

    const tplSage = buildTemplateCsv('products', 'sage');
    expect(tplSage).toContain('AR_UniteVen');
    expect(tplSage).toContain('EC_Quantite');
  });

  it('applies mapping presets safely across matching and missing headers', () => {
    const preset: MappingPreset = {
      id: 'file:products:erp',
      name: 'ERP Standard',
      entity: 'products',
      mode: 'file',
      mapping: { sku: 'code_art', nom: 'libelle', unite: 'uom', categorie: 'missing_col' },
      updatedAt: '2026-12-26T00:00:00.000Z',
    };
    const res = applyMappingPreset(preset, ['code_art', 'libelle', 'uom'], 'products');
    expect(res.matchedCount).toBe(3);
    expect(res.missingCount).toBe(1);
    expect(res.mapping).toEqual({ sku: 'code_art', nom: 'libelle', unite: 'uom' });
  });
});
