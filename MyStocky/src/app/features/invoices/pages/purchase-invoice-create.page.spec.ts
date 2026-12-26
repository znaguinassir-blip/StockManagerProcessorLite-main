import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of, Subject } from 'rxjs';
import { InvoiceRepository } from '../data/invoice.repository';
import { ToastService } from '../../../core/services/toast.service';
import { ProductRepository } from '../../products/data/product.repository';
import { ProductSummary, ProductUnitHierarchy } from '../../products/models/product.model';
import { PurchaseInvoiceCreatePage } from './purchase-invoice-create.page';

function createPage() {
  const router = jasmine.createSpyObj<Router>('Router', ['navigate']);
  const invoiceRepo = jasmine.createSpyObj<InvoiceRepository>('InvoiceRepository', [
    'create',
    'validate',
    'listByQuery',
    'uploadDocument',
  ]);
  const toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'warning', 'info']);
  invoiceRepo.create.and.returnValue(of({ id: 'invoice-1' } as any));
  invoiceRepo.validate.and.returnValue(of({ id: 'invoice-1', statut: 'VALIDEE' } as any));
  invoiceRepo.uploadDocument.and.returnValue(of({ id: 'invoice-1', hasDocument: true } as any));
  invoiceRepo.listByQuery.and.returnValue(of({ content: [], page: 0, pageSize: 20, totalElements: 0, totalPages: 0 } as any));
  const productRepo = jasmine.createSpyObj<ProductRepository>('ProductRepository', ['getUnitHierarchy']);
  productRepo.getUnitHierarchy.and.returnValue(of(null as any));
  router.navigate.and.returnValue(Promise.resolve(true));

  TestBed.configureTestingModule({
    providers: [
      { provide: Router, useValue: router },
      { provide: InvoiceRepository, useValue: invoiceRepo },
      { provide: ProductRepository, useValue: productRepo },
      { provide: ToastService, useValue: toast },
      { provide: TranslateService, useValue: { instant: (key: string) => key } },
    ],
  });

  const page = TestBed.runInInjectionContext(() => new PurchaseInvoiceCreatePage());
  return { page, router, invoiceRepo, productRepo, toast };
}

function product(id: string, hierarchy: ProductUnitHierarchy): ProductSummary {
  return { id, designation: `Product ${id}`, sku: id, unit: hierarchy.baseUnit, unitHierarchy: hierarchy } as ProductSummary;
}

const cartonHierarchy = (purchasePrices: Record<string, number> = { piece: 2, carton: 48 }): ProductUnitHierarchy => ({
  baseUnit: 'piece',
  rules: [{ fromUnit: 'carton', toUnit: 'piece', factor: 24 }],
  availableUnits: ['piece', 'carton'],
  salePrices: {},
  purchasePrices,
});

describe('PurchaseInvoiceCreatePage workflow', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('requires supplier, supplier invoice number, and issue date before submission', () => {
    const { page, invoiceRepo } = createPage();
    const line = page.getLignesArray().at(0);
    page.onProductSelected(0, product('A', cartonHierarchy()));
    line.patchValue({ quantite: 1 });

    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: '', dateEmission: '2026-10-01' });
    expect(page.isValid()).toBeFalse();
    page.save('draft');
    expect(invoiceRepo.create).not.toHaveBeenCalled();

    page.form.patchValue({ numeroFacture: 'F-2026-0099' });
    expect(page.isValid()).toBeTrue();
  });

  it('validates that due date is not before issue date', () => {
    const { page } = createPage();
    page.form.patchValue({ dateEmission: '2026-10-10', dateEcheance: '2026-10-05' });
    page.form.get('dateEcheance')?.markAsTouched();

    expect(page.form.hasError('dueDateBeforeIssue')).toBeTrue();
    expect(page.dueDateError()).toBe('invoices.purchase.due_date_invalid');
  });

  it('detects duplicate supplier invoice numbers for the same supplier and blocks submit', fakeAsync(() => {
    const { page, invoiceRepo } = createPage();
    invoiceRepo.listByQuery.and.returnValue(of({
      content: [{ id: 'existing-1', numeroFacture: 'ACH-2026-0001', typeFacture: 'ACHAT' }],
      page: 0,
      pageSize: 20,
      totalElements: 1,
      totalPages: 1,
    } as any));

    page.ngOnInit();
    page.onProductSelected(0, product('A', cartonHierarchy()));
    page.getLignesArray().at(0).patchValue({ quantite: 1 });
    page.form.patchValue({ fournisseurId: 'sup-1', numeroFacture: 'ach-2026-0001', dateEmission: '2026-10-01' });

    tick(400);
    expect(invoiceRepo.listByQuery).toHaveBeenCalledWith(jasmine.objectContaining({
      type: 'ACHAT',
      supplierId: 'sup-1',
      search: 'ach-2026-0001',
    }));
    expect(page.duplicateState()).toBe('duplicate');
    expect(page.isValid()).toBeFalse();
    page.save('validate');
    expect(invoiceRepo.create).not.toHaveBeenCalled();
  }));

  it('replaces product-dependent unit, price and quantity and sends the new product tariff', () => {
    const { page, invoiceRepo, router } = createPage();
    const line = page.getLignesArray().at(0);
    page.onProductSelected(0, product('A', cartonHierarchy()));
    page.onUnitSelected(0, 'carton');
    expect(page.conversionHint(0)).toBe('1 CARTON = 24 PIECE');
    line.patchValue({ quantite: 3 });

    const productB = product('B', {
      baseUnit: 'piece', rules: [], availableUnits: ['piece'], salePrices: {}, purchasePrices: { piece: 7 },
    });
    page.onProductSelected(0, productB);
    line.patchValue({ quantite: 2 });
    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: 'F-2026-101', dateEmission: '2026-10-01' });

    expect(line.value).toEqual(jasmine.objectContaining({
      productId: 'B', unit: 'PIECE', prixUnitaire: 7, quantite: 2,
    }));
    expect(page.isValid()).toBeTrue();
    page.submit();

    expect(invoiceRepo.create).toHaveBeenCalledWith(jasmine.objectContaining({
      typeFacture: 'ACHAT',
      numeroFacture: 'F-2026-101',
      lignes: [jasmine.objectContaining({ produitId: 'B', unite: 'PIECE', quantite: 2, prixUnitaire: 7 })],
    }));
    expect(invoiceRepo.validate).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith(['/app/invoices/documents', 'invoice-1']);
  });

  it('supports free non-stock lines with horsStock=true', () => {
    const { page, invoiceRepo } = createPage();
    page.getLignesArray().removeAt(0);
    page.addFreeLine();
    page.getLignesArray().at(0).patchValue({
      nomProduit: 'Frais de transport',
      unit: 'FORFAIT',
      quantite: 1,
      prixUnitaire: 35,
      prixUnitaireExact: '35',
      remisePct: 0,
      tauxTva: 19,
    });
    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: 'F-2026-FREE', dateEmission: '2026-10-01' });

    expect(page.isValid()).toBeTrue();
    page.save('draft');
    expect(invoiceRepo.create).toHaveBeenCalledWith(jasmine.objectContaining({
      lignes: [jasmine.objectContaining({ nomProduit: 'Frais de transport', horsStock: true, unite: 'FORFAIT', prixUnitaire: 35 })],
    }));
  });

  it('calls validate endpoint after create when save("validate") is used', () => {
    const { page, invoiceRepo, router } = createPage();
    page.onProductSelected(0, product('A', cartonHierarchy()));
    page.getLignesArray().at(0).patchValue({ quantite: 1 });
    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: 'F-2026-VAL', dateEmission: '2026-10-01' });

    page.save('validate');
    expect(invoiceRepo.create).toHaveBeenCalled();
    expect(invoiceRepo.validate).toHaveBeenCalledWith('invoice-1');
    expect(router.navigate).toHaveBeenCalledWith(['/app/invoices/documents', 'invoice-1']);
  });

  it('computes exact discount, net HT, VAT, and net payable totals', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    line.patchValue({ quantite: 2, prixUnitaire: 50, prixUnitaireExact: '50', remisePct: 10, tauxTva: 19 });

    expect(page.totalGrossHT()?.toString()).toBe('100');
    expect(page.totalDiscount()?.toFixed(3)).toBe('10.000');
    expect(page.totalHT()?.toFixed(3)).toBe('90.000');
    expect(page.totalVAT()?.toFixed(3)).toBe('17.100');
    expect(page.netToPay()?.toFixed(3)).toBe('107.100');
  });

  it('validates attachment file type and 10 MB size limit', () => {
    const { page } = createPage();
    const badFile = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    page.onFileSelected({ target: { files: [badFile], value: 'notes.txt' } } as unknown as Event);
    expect(page.attachmentFile()).toBeNull();
    expect(page.attachmentError()).toBe('invoices.purchase.upload_invalid_type');

    const bigBytes = new Uint8Array(10 * 1024 * 1024 + 1);
    const bigFile = new File([bigBytes], 'scan.pdf', { type: 'application/pdf' });
    page.onFileSelected({ target: { files: [bigFile], value: 'scan.pdf' } } as unknown as Event);
    expect(page.attachmentFile()).toBeNull();
    expect(page.attachmentError()).toBe('invoices.purchase.upload_too_large');

    const okFile = new File(['%PDF-1.4'], 'facture.pdf', { type: 'application/pdf' });
    page.onFileSelected({ target: { files: [okFile], value: 'facture.pdf' } } as unknown as Event);
    expect(page.attachmentFile()?.name).toBe('facture.pdf');
    expect(page.attachmentError()).toBeNull();
  });

  it('blocks a changed unit with no exact price and never reuses the previous unit price', () => {
    const { page, invoiceRepo } = createPage();
    const line = page.getLignesArray().at(0);
    page.onProductSelected(0, product('A', cartonHierarchy({ piece: 2 })));
    page.onUnitSelected(0, 'carton');
    expect(line.get('prixUnitaire')?.value).toBeNull();

    line.patchValue({ quantite: 1 });
    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: 'F-2026-002', dateEmission: '2026-10-01' });
    expect(page.isValid()).toBeFalse();
    page.submit();
    expect(invoiceRepo.create).not.toHaveBeenCalled();
  });

  it('preserves configured zero as a valid unit tariff in the outgoing payload', () => {
    const { page, invoiceRepo } = createPage();
    const line = page.getLignesArray().at(0);
    page.onProductSelected(0, product('ZERO', {
      baseUnit: 'piece', rules: [], availableUnits: ['piece'], salePrices: {}, purchasePrices: { piece: 0 },
    }));
    line.patchValue({ quantite: 1 });
    page.form.patchValue({ fournisseurId: 'supplier-1', numeroFacture: 'F-2026-000', dateEmission: '2026-10-01' });

    expect(page.isValid()).toBeTrue();
    page.submit();

    expect(invoiceRepo.create).toHaveBeenCalledWith(jasmine.objectContaining({
      lignes: [jasmine.objectContaining({ unite: 'PIECE', prixUnitaire: 0 })],
    }));
  });

  it('keeps an absent or null price unavailable in line and invoice previews', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    line.patchValue({ quantite: 1, prixUnitaire: null, prixUnitaireExact: null });

    expect(page.lineTotal(0)).toBeNull();
    expect(page.totalHT()).toBeNull();

    line.get('prixUnitaire')!.setValue(undefined);
    expect(page.lineTotal(0)).toBeNull();
    expect(page.totalHT()).toBeNull();
  });

  it('shows an explicitly configured zero as a known exact amount', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    line.patchValue({ quantite: 1, prixUnitaire: 0, prixUnitaireExact: '0' });

    expect(page.lineTotal(0)?.toString()).toBe('0');
    expect(page.totalHT()?.toString()).toBe('0');
  });

  it('uses the exact Money v2 unit price for line and invoice previews', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    page.onProductSelected(0, product('EXACT', {
      baseUnit: 'piece', rules: [], availableUnits: ['piece'], salePrices: {},
      purchasePrices: { piece: 10.001 }, purchasePricesExact: { piece: '10.001' },
    }));
    line.get('quantite')!.setValue(3);

    expect(line.get('prixUnitaireExact')?.value).toBe('10.001');
    expect(page.lineTotal(0)?.toString()).toBe('30.003');
    expect(page.totalHT()?.toString()).toBe('30.003');
  });

  it('makes the invoice total unavailable when any line has no price, then includes explicit zero', () => {
    const { page } = createPage();
    const first = page.getLignesArray().at(0);
    first.patchValue({ quantite: 2, prixUnitaire: 1.25, prixUnitaireExact: '1.25', remisePct: 0 });
    page.addLine();
    const second = page.getLignesArray().at(1);
    second.patchValue({ quantite: 1, prixUnitaire: null, prixUnitaireExact: null, remisePct: 0 });

    expect(page.totalHT()).toBeNull();

    second.patchValue({ prixUnitaire: 0, prixUnitaireExact: '0' });
    expect(page.totalHT()?.toString()).toBe('2.50');
  });

  it('preserves the decimal text entered for the preview calculation', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    line.patchValue({ quantite: 3, prixUnitaire: 10.001, remisePct: 0 });
    page.onPriceInput(0, { target: { value: '10.001' } } as unknown as Event);

    expect(page.lineTotal(0)?.toString()).toBe('30.003');
    expect(page.totalHT()?.toString()).toBe('30.003');
  });

  it('ignores a delayed hierarchy response from the previously selected product', () => {
    const { page, productRepo } = createPage();
    const responseA = new Subject<ProductUnitHierarchy>();
    const responseB = new Subject<ProductUnitHierarchy>();
    productRepo.getUnitHierarchy.and.callFake((id: string) => id === 'A' ? responseA : responseB);
    const productA = { id: 'A', designation: 'A', sku: 'A' } as ProductSummary;
    const productB = { id: 'B', designation: 'B', sku: 'B' } as ProductSummary;

    page.onProductSelected(0, productA);
    page.onProductSelected(0, productB);
    responseB.next({ baseUnit: 'piece', rules: [], availableUnits: ['piece'], salePrices: {}, purchasePrices: { piece: 8 } });
    responseA.next({ baseUnit: 'carton', rules: [], availableUnits: ['carton'], salePrices: {}, purchasePrices: { carton: 90 } });

    expect(page.getLignesArray().at(0).value).toEqual(jasmine.objectContaining({ productId: 'B', unit: 'PIECE', prixUnitaire: 8 }));
  });

  it('shows quantity and price validation errors only after interaction', () => {
    const { page } = createPage();
    const line = page.getLignesArray().at(0);
    const quantity = line.get('quantite')!;
    const price = line.get('prixUnitaire')!;

    expect(page.lineFieldError(0, 'quantite')).toBeNull();
    quantity.markAsTouched();
    expect(page.lineFieldError(0, 'quantite')).toBe('form.error.required');

    quantity.setValue(0);
    expect(page.lineFieldError(0, 'quantite')).toBe('form.error.positive_required');
    quantity.setValue(1.5);
    expect(page.lineFieldError(0, 'quantite')).toBe('form.error.integer_required');

    line.get('unit')!.setValue('PIECE');
    price.markAsTouched();
    expect(page.lineFieldError(0, 'prixUnitaire')).toBe('invoices.purchase.unit_price_missing');
    price.setValue(-1);
    expect(page.lineFieldError(0, 'prixUnitaire')).toBe('form.error.non_negative');
  });

  it('provides stable IDs for field error descriptions', () => {
    const { page } = createPage();

    expect(page.dateErrorId).toBe('purchase-invoice-date-error');
    expect(page.lineFieldErrorId(2, 'prixUnitaire')).toBe('purchase-line-2-prixUnitaire-error');
    expect(page.lineUnitErrorId(2)).toBe('purchase-line-2-unit-error');
  });
});
