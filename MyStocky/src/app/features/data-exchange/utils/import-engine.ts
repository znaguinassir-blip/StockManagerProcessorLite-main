import { ImportEntity, autoMapHeaders } from './sage-csv-parser';

export type ImportMode = 'sage' | 'file';
export type RowDisposition = 'ACCEPTED' | 'IGNORED' | 'REJECTED';
export type IssueSeverity = 'ERROR' | 'DUPLICATE' | 'WARNING';
export type ValidationFilter = 'ALL' | 'ERROR' | 'DUPLICATE' | 'WARNING' | 'ACCEPTED';
export type DuplicatePolicy = 'IGNORE' | 'CONFLICT';
export type FieldType = 'text' | 'number' | 'percent' | 'email' | 'positive_number';

export interface TargetField {
  key: string;
  labelKey: string;
  required?: boolean;
  type: FieldType;
  preserveNote?: boolean;
  sageHeader: string;
  genericHeader: string;
}

export interface EntityProfile {
  entity: ImportEntity;
  icon: string;
  labelKey: string;
  descKey: string;
  supported: true;
  fields: TargetField[];
}

export interface UnsupportedScopeItem {
  id: 'categories' | 'initial_stock';
  icon: string;
  labelKey: string;
  descKey: string;
  reasonKey: string;
}

export interface FormatCapability {
  ext: string;
  label: string;
  supported: boolean;
  noteKey: string;
}

export interface MappingPreset {
  id: string;
  name: string;
  entity: ImportEntity;
  mode: ImportMode;
  mapping: Record<string, string>;
  updatedAt: string;
}

export interface MappingDiagnostics {
  missingRequired: TargetField[];
  duplicateAssignments: Array<{ sourceColumn: string; targetKeys: string[] }>;
  unmappedSourceColumns: string[];
  mappedCount: number;
  totalTargetFields: number;
}

export interface ValidationIssue {
  line: number;
  column: string;
  reason: string;
  severity: IssueSeverity;
}

export interface AnalyzedRow {
  line: number;
  raw: Record<string, string>;
  mapped: Record<string, string>;
  disposition: RowDisposition;
  reason: string;
  issues: ValidationIssue[];
  hasWarning: boolean;
}

export type TranslateFn = (key: string, params?: Record<string, string | number>) => string;

export const SUPPORTED_EXTENSIONS = ['csv', 'tsv', 'txt'] as const;
export const DETECTED_UNSUPPORTED_EXTENSIONS = ['xlsx', 'xls', 'ods', 'xml', 'json'] as const;
export const MAPPING_PRESETS_STORAGE_KEY = 'smp.dataExchange.mappingPresets.v1';

export const FORMAT_CAPABILITIES: FormatCapability[] = [
  { ext: '.csv', label: 'CSV', supported: true, noteKey: 'workspaces.dataExchange.importHub.fmt_csv' },
  { ext: '.tsv', label: 'TSV', supported: true, noteKey: 'workspaces.dataExchange.importHub.fmt_tsv' },
  { ext: '.txt', label: 'TXT', supported: true, noteKey: 'workspaces.dataExchange.importHub.fmt_txt' },
  { ext: '.xlsx', label: 'XLSX / XLS', supported: false, noteKey: 'workspaces.dataExchange.importHub.fmt_excel' },
  { ext: '.ods', label: 'ODS', supported: false, noteKey: 'workspaces.dataExchange.importHub.fmt_ods' },
  { ext: '.xml', label: 'XML / JSON', supported: false, noteKey: 'workspaces.dataExchange.importHub.fmt_xml_json' },
];

export const ENTITY_PROFILES: Record<ImportEntity, EntityProfile> = {
  products: {
    entity: 'products',
    icon: 'package',
    labelKey: 'workspaces.dataExchange.entity_products',
    descKey: 'workspaces.dataExchange.importHub.prof_products_desc',
    supported: true,
    fields: [
      { key: 'sku', labelKey: 'workspaces.dataExchange.sageWizard.f_sku', type: 'text', preserveNote: true, sageHeader: 'AR_Ref', genericHeader: 'sku' },
      { key: 'nom', labelKey: 'workspaces.dataExchange.sageWizard.f_nom', required: true, type: 'text', sageHeader: 'AR_Design', genericHeader: 'nom' },
      { key: 'categorie', labelKey: 'workspaces.dataExchange.sageWizard.f_categorie', type: 'text', preserveNote: true, sageHeader: 'FA_CodeFamille', genericHeader: 'categorie' },
      { key: 'codeBarres', labelKey: 'workspaces.dataExchange.sageWizard.f_barcode', type: 'text', preserveNote: true, sageHeader: 'AR_CodeBarre', genericHeader: 'code_barres' },
      { key: 'unite', labelKey: 'workspaces.dataExchange.importHub.f_unit', type: 'text', preserveNote: true, sageHeader: 'AR_UniteVen', genericHeader: 'unite' },
      { key: 'conditionnement', labelKey: 'workspaces.dataExchange.importHub.f_packaging', type: 'text', preserveNote: true, sageHeader: 'AR_Cond', genericHeader: 'conditionnement' },
      { key: 'facteurConversion', labelKey: 'workspaces.dataExchange.importHub.f_conversion', type: 'positive_number', preserveNote: true, sageHeader: 'EC_Quantite', genericHeader: 'facteur_conversion' },
      { key: 'prixAchat', labelKey: 'workspaces.dataExchange.sageWizard.f_buy_price', type: 'number', sageHeader: 'AR_PrixAch', genericHeader: 'prix_achat' },
      { key: 'prixVente', labelKey: 'workspaces.dataExchange.sageWizard.f_sell_price', type: 'number', sageHeader: 'AR_PrixVen', genericHeader: 'prix_vente' },
      { key: 'tauxTva', labelKey: 'workspaces.dataExchange.sageWizard.f_vat', type: 'percent', sageHeader: 'AR_TVA', genericHeader: 'taux_tva' },
      { key: 'stock', labelKey: 'workspaces.dataExchange.sageWizard.f_stock', type: 'number', sageHeader: 'Qte_Stock', genericHeader: 'stock' },
    ],
  },
  customers: {
    entity: 'customers',
    icon: 'users',
    labelKey: 'workspaces.dataExchange.entity_customers',
    descKey: 'workspaces.dataExchange.importHub.prof_customers_desc',
    supported: true,
    fields: [
      { key: 'name', labelKey: 'workspaces.dataExchange.sageWizard.f_name_customer', required: true, type: 'text', sageHeader: 'CT_Intitule', genericHeader: 'nom' },
      { key: 'phone', labelKey: 'workspaces.dataExchange.sageWizard.f_phone', type: 'text', sageHeader: 'CT_Telephone', genericHeader: 'telephone' },
      { key: 'email', labelKey: 'workspaces.dataExchange.sageWizard.f_email', type: 'email', sageHeader: 'CT_EMail', genericHeader: 'email' },
      { key: 'address', labelKey: 'workspaces.dataExchange.sageWizard.f_address', type: 'text', sageHeader: 'CT_Adresse', genericHeader: 'adresse' },
    ],
  },
  suppliers: {
    entity: 'suppliers',
    icon: 'building-2',
    labelKey: 'workspaces.dataExchange.entity_suppliers',
    descKey: 'workspaces.dataExchange.importHub.prof_suppliers_desc',
    supported: true,
    fields: [
      { key: 'name', labelKey: 'workspaces.dataExchange.sageWizard.f_name_supplier', required: true, type: 'text', sageHeader: 'CT_Intitule', genericHeader: 'nom' },
      { key: 'phone', labelKey: 'workspaces.dataExchange.sageWizard.f_phone', type: 'text', sageHeader: 'CT_Telephone', genericHeader: 'telephone' },
      { key: 'email', labelKey: 'workspaces.dataExchange.sageWizard.f_email', type: 'email', sageHeader: 'CT_EMail', genericHeader: 'email' },
    ],
  },
};

export const UNSUPPORTED_SCOPE_ITEMS: UnsupportedScopeItem[] = [
  {
    id: 'categories',
    icon: 'folder-tree',
    labelKey: 'workspaces.dataExchange.importHub.scope_categories_title',
    descKey: 'workspaces.dataExchange.importHub.scope_categories_desc',
    reasonKey: 'workspaces.dataExchange.importHub.scope_api_missing',
  },
  {
    id: 'initial_stock',
    icon: 'warehouse',
    labelKey: 'workspaces.dataExchange.importHub.scope_stock_title',
    descKey: 'workspaces.dataExchange.importHub.scope_stock_desc',
    reasonKey: 'workspaces.dataExchange.importHub.scope_api_missing',
  },
];

export const ENTITY_PROFILE_LIST: EntityProfile[] = [
  ENTITY_PROFILES.products,
  ENTITY_PROFILES.customers,
  ENTITY_PROFILES.suppliers,
];

function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Shared auto-mapper extending the Sage 50/100 mapper with generic business aliases
 * and unit/packaging/conversion-factor preservation.
 */
export function autoMapForMode(
  headers: string[],
  entity: ImportEntity,
  mode: ImportMode,
): Record<string, string> {
  const base = autoMapHeaders(headers, entity);
  const normalized = headers.map((raw) => ({ raw, norm: normalizeHeader(raw) }));
  const used = new Set(Object.values(base).filter(Boolean));

  const pick = (...patterns: string[]) => {
    const match = normalized.find(
      (h) => !used.has(h.raw) && patterns.some((p) => h.norm.includes(p)),
    );
    if (match) {
      used.add(match.raw);
      return match.raw;
    }
    return '';
  };

  if (entity === 'products') {
    if (!base['sku']) {
      base['sku'] = pick('reference', 'article_code', 'code_article', 'product_code', 'code_produit');
    }
    if (!base['nom']) {
      base['nom'] = pick('designation', 'title', 'label', 'produit', 'product', 'description');
    }
    if (!base['categorie']) {
      base['categorie'] = pick('cat', 'group', 'groupe', 'rayon', 'sous_famille');
    }
    if (!base['codeBarres']) {
      base['codeBarres'] = pick('code_barres', 'codebarre', 'upc', 'isbn', 'ean13');
    }
    if (!base['unite']) {
      base['unite'] = mode === 'sage'
        ? pick('ar_uniteven', 'ar_unite', 'unite', 'unit', 'uom')
        : pick('unite', 'unit', 'uom', 'mesure', 'ar_uniteven');
    }
    if (!base['conditionnement']) {
      base['conditionnement'] = mode === 'sage'
        ? pick('ar_cond', 'ec_enumere', 'conditionnement', 'packaging', 'colis', 'pack')
        : pick('conditionnement', 'packaging', 'pack', 'colis', 'lot', 'ar_cond');
    }
    if (!base['facteurConversion']) {
      base['facteurConversion'] = mode === 'sage'
        ? pick('ec_quantite', 'facteur_conversion', 'facteur', 'conversion', 'ratio', 'colisage')
        : pick('facteur_conversion', 'conversion', 'factor', 'facteur', 'ratio', 'colisage', 'ec_quantite');
    }
    if (!base['prixAchat']) {
      base['prixAchat'] = pick('prix_achat', 'pa_ht', 'buy', 'cout', 'unit_cost');
    }
    if (!base['prixVente']) {
      base['prixVente'] = pick('prix_vente', 'pv_ttc', 'pv_ht', 'tarif', 'unit_price', 'prix');
    }
    if (!base['tauxTva']) {
      base['tauxTva'] = pick('taux_tva', 'tax_rate', 'vat_rate');
    }
    if (!base['stock']) {
      base['stock'] = pick('stock_initial', 'quantite', 'qte_dispo', 'on_hand');
    }
  } else {
    if (!base['name']) {
      base['name'] = pick('client', 'fournisseur', 'supplier', 'customer', 'company', 'tiers', 'libelle');
    }
    if (!base['phone']) {
      base['phone'] = pick('gsm', 'fax', 'contact_tel', 'num_tel');
    }
    if (!base['email']) {
      base['email'] = pick('courriel', 'e_mail', 'e-mail');
    }
    if (entity === 'customers' && !base['address']) {
      base['address'] = pick('ville', 'city', 'location', 'localisation', 'cp_ville');
    }
  }

  return base;
}

/**
 * Inspects the current mapping to flag missing required fields, duplicate assignments
 * (same source column mapped to two target fields), and unknown/unmapped source columns.
 */
export function analyzeMapping(
  headers: string[],
  mapping: Record<string, string>,
  entity: ImportEntity,
): MappingDiagnostics {
  const fields = ENTITY_PROFILES[entity].fields;
  const missingRequired = fields.filter((f) => f.required && !mapping[f.key]);

  const bySource = new Map<string, string[]>();
  const usedSources = new Set<string>();
  let mappedCount = 0;

  for (const f of fields) {
    const src = (mapping[f.key] || '').trim();
    if (!src) continue;
    mappedCount++;
    usedSources.add(src);
    const list = bySource.get(src) ?? [];
    list.push(f.key);
    bySource.set(src, list);
  }

  const duplicateAssignments = Array.from(bySource.entries())
    .filter(([, keys]) => keys.length > 1)
    .map(([sourceColumn, targetKeys]) => ({ sourceColumn, targetKeys }));

  const unmappedSourceColumns = headers.filter((h) => !usedSources.has(h));

  return {
    missingRequired,
    duplicateAssignments,
    unmappedSourceColumns,
    mappedCount,
    totalTargetFields: fields.length,
  };
}

/**
 * Pure row-level validation & duplicate analysis shared by both Import Sage and Generic Import.
 */
export function analyzeImportRows(
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  entity: ImportEntity,
  skipDuplicates: boolean,
  t: TranslateFn,
): AnalyzedRow[] {
  const fields = ENTITY_PROFILES[entity].fields;
  const seenKeys = new Set<string>();
  const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  return rows.map((raw, idx) => {
    const line = idx + 2;
    const mapped: Record<string, string> = {};
    const issues: ValidationIssue[] = [];

    for (const f of fields) {
      const src = mapping[f.key];
      const value = src ? (raw[src] ?? '').trim() : '';
      mapped[f.key] = value;
      const colLabel = t(f.labelKey);

      if (f.required && !value) {
        issues.push({
          line,
          column: colLabel,
          reason: t('workspaces.dataExchange.sageWizard.err_required'),
          severity: 'ERROR',
        });
        continue;
      }
      if (!value) continue;

      if (f.type === 'number') {
        const num = Number(value.replace(',', '.'));
        if (Number.isNaN(num) || num < 0) {
          issues.push({
            line,
            column: colLabel,
            reason: t('workspaces.dataExchange.sageWizard.err_number', { val: value }),
            severity: 'ERROR',
          });
        }
      } else if (f.type === 'positive_number') {
        const num = Number(value.replace(',', '.'));
        if (Number.isNaN(num) || num <= 0) {
          issues.push({
            line,
            column: colLabel,
            reason: t('workspaces.dataExchange.importHub.err_positive_number', { val: value }),
            severity: 'ERROR',
          });
        }
      } else if (f.type === 'percent') {
        const num = Number(value.replace(',', '.'));
        if (Number.isNaN(num) || num < 0 || num > 100) {
          issues.push({
            line,
            column: colLabel,
            reason: t('workspaces.dataExchange.sageWizard.err_percent', { val: value }),
            severity: 'ERROR',
          });
        }
      } else if (f.type === 'email' && !emailRe.test(value)) {
        issues.push({
          line,
          column: colLabel,
          reason: t('workspaces.dataExchange.sageWizard.err_email', { val: value }),
          severity: 'ERROR',
        });
      }
    }

    // Non-blocking business warnings
    if (entity === 'products') {
      const buy = Number((mapped['prixAchat'] || '').replace(',', '.'));
      const sell = Number((mapped['prixVente'] || '').replace(',', '.'));
      if (!mapped['sku'] && mapped['nom']) {
        issues.push({
          line,
          column: t('workspaces.dataExchange.sageWizard.f_sku'),
          reason: t('workspaces.dataExchange.sageWizard.warn_missing_sku'),
          severity: 'WARNING',
        });
      }
      if (!Number.isNaN(buy) && !Number.isNaN(sell) && sell > 0 && buy > sell) {
        issues.push({
          line,
          column: t('workspaces.dataExchange.sageWizard.f_sell_price'),
          reason: t('workspaces.dataExchange.sageWizard.warn_margin'),
          severity: 'WARNING',
        });
      }
      if (mapped['facteurConversion'] && !mapped['unite'] && !mapped['conditionnement']) {
        issues.push({
          line,
          column: t('workspaces.dataExchange.importHub.f_conversion'),
          reason: t('workspaces.dataExchange.importHub.warn_conv_without_unit'),
          severity: 'WARNING',
        });
      }
    }

    const hardErrors = issues.filter((i) => i.severity === 'ERROR');
    const hasWarning = issues.some((i) => i.severity === 'WARNING');

    if (hardErrors.length > 0) {
      return {
        line,
        raw,
        mapped,
        disposition: 'REJECTED',
        reason: hardErrors[0].reason,
        issues,
        hasWarning,
      };
    }

    const dupKey = (
      entity === 'products' ? (mapped['sku'] || mapped['nom']) : mapped['name']
    ).toLowerCase();

    if (dupKey && seenKeys.has(dupKey)) {
      const dupReason = t(
        skipDuplicates
          ? 'workspaces.dataExchange.sageWizard.dup_ignored'
          : 'workspaces.dataExchange.sageWizard.dup_rejected',
        { key: dupKey },
      );
      issues.push({
        line,
        column: entity === 'products' ? 'SKU / Nom' : 'Nom',
        reason: dupReason,
        severity: 'DUPLICATE',
      });
      return {
        line,
        raw,
        mapped,
        disposition: skipDuplicates ? 'IGNORED' : 'REJECTED',
        reason: dupReason,
        issues,
        hasWarning,
      };
    }
    if (dupKey) seenKeys.add(dupKey);

    const okReason = hasWarning
      ? issues.find((i) => i.severity === 'WARNING')!.reason
      : t('workspaces.dataExchange.sageWizard.row_ready');

    return {
      line,
      raw,
      mapped,
      disposition: 'ACCEPTED',
      reason: okReason,
      issues,
      hasWarning,
    };
  });
}

/**
 * Generates a UTF-8 BOM semicolon-delimited CSV template with one illustrative row.
 */
export function buildTemplateCsv(entity: ImportEntity, mode: ImportMode): string {
  const fields = ENTITY_PROFILES[entity].fields;
  const headerLine = fields
    .map((f) => (mode === 'sage' ? f.sageHeader : f.genericHeader))
    .join(';');

  let sampleRow = '';
  if (entity === 'products') {
    sampleRow = 'SKU-001;"Article exemple; 250g";Boissons;6191000001001;pcs;Carton;12;5.200;7.800;19;60';
  } else if (entity === 'customers') {
    sampleRow = 'Boutique Exemple;+216 20 000 000;contact@exemple.tn;Tunis';
  } else {
    sampleRow = 'Fournisseur Exemple;+216 71 000 000;ventes@fournisseur.tn';
  }

  return `\uFEFF${headerLine}\r\n${sampleRow}\r\n`;
}

/**
 * Applies a saved preset to the current file headers without throwing on renamed/missing columns.
 */
export function applyMappingPreset(
  preset: MappingPreset,
  headers: string[],
  entity: ImportEntity,
): { mapping: Record<string, string>; matchedCount: number; missingCount: number } {
  const headerSet = new Set(headers);
  const fields = ENTITY_PROFILES[entity].fields;
  const mapping: Record<string, string> = {};
  let matchedCount = 0;
  let missingCount = 0;

  for (const f of fields) {
    const targetSrc = preset.mapping[f.key] ?? '';
    if (!targetSrc) continue;
    if (headerSet.has(targetSrc)) {
      mapping[f.key] = targetSrc;
      matchedCount++;
    } else {
      missingCount++;
    }
  }

  return { mapping, matchedCount, missingCount };
}

function getSafeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadMappingPresets(): MappingPreset[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(MAPPING_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MappingPreset[]) : [];
  } catch {
    return [];
  }
}

export function saveMappingPreset(
  name: string,
  entity: ImportEntity,
  mode: ImportMode,
  mapping: Record<string, string>,
): MappingPreset[] {
  const trimmed = name.trim();
  const existing = loadMappingPresets();
  if (!trimmed) return existing;

  const id = `${mode}:${entity}:${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  const next: MappingPreset = {
    id,
    name: trimmed,
    entity,
    mode,
    mapping: { ...mapping },
    updatedAt: new Date().toISOString(),
  };

  const merged = [next, ...existing.filter((p) => p.id !== id)].slice(0, 20);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(MAPPING_PRESETS_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return merged;
}

export function deleteMappingPreset(id: string): MappingPreset[] {
  const filtered = loadMappingPresets().filter((p) => p.id !== id);
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(MAPPING_PRESETS_STORAGE_KEY, JSON.stringify(filtered));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
  return filtered;
}
