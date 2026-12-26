import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { CurrencyService } from '../../../core/services/currency.service';
import { ToastService } from '../../../core/services/toast.service';
import { InvoiceRepository } from '../../invoices/data/invoice.repository';
import { ReceivingService } from '../../stock/services/receiving.service';
import { AdminSuppliersPage } from './admin-suppliers.page';

function createSupplierPage() {
  const receivingService = jasmine.createSpyObj<ReceivingService>('ReceivingService', [
    'listSuppliers',
    'getSupplier',
    'listPurchaseOrders',
    'createSupplier',
    'updateSupplier',
    'activateSupplier',
  ]);
  receivingService.listSuppliers.and.returnValue(of({ content: [], totalElements: 0, totalPages: 0, hasNext: false } as any));
  receivingService.listPurchaseOrders.and.returnValue(of({ content: [] } as any));
  receivingService.createSupplier.and.returnValue(of({ id: 'sup-new' } as any));
  receivingService.updateSupplier.and.returnValue(of({ id: 'sup-1' } as any));

  const invoiceRepo = jasmine.createSpyObj<InvoiceRepository>('InvoiceRepository', ['list']);
  invoiceRepo.list.and.returnValue(of({ content: [] } as any));

  const toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'warning', 'info']);

  TestBed.configureTestingModule({
    providers: [
      { provide: ReceivingService, useValue: receivingService },
      { provide: InvoiceRepository, useValue: invoiceRepo },
      { provide: ToastService, useValue: toast },
      { provide: CurrencyService, useValue: { currency: 'TND', format: (v: number) => `${v} TND`, formatInCurrency: (v: number, c?: string) => `${v} ${c || 'TND'}` } },
      { provide: TranslateService, useValue: { instant: (k: string) => k } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
    ],
  });

  const page = TestBed.runInInjectionContext(() => new AdminSuppliersPage());
  return { page, receivingService, invoiceRepo, toast };
}

describe('AdminSuppliersPage', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('requires name, code, and valid tax ID before saving', () => {
    const { page } = createSupplierPage();
    page.startNew();
    const edit = page.editing()!;

    expect(page.canSave(edit)).toBeFalse();
    edit.name = 'DistriNord';
    edit.code = 'FRN-010';
    edit.matriculeFiscal = '12';
    expect(page.canSave(edit)).toBeFalse();

    edit.matriculeFiscal = '1234567a';
    expect(page.canSave(edit)).toBeTrue();
    expect(page.needsNormalization(edit.matriculeFiscal)).toBeTrue();
    expect(page.normalizeTaxId(edit.matriculeFiscal)).toBe('1234567A');
  });

  it('normalizes tax ID on create and opens clean edit state with existing values', () => {
    const { page, receivingService } = createSupplierPage();
    page.startNew();
    page.editing.set({
      name: 'Alpha Supply',
      code: 'FRN-02',
      matriculeFiscal: '1234567b',
      contactEmail: 'alpha@test.local',
      phone: '+21671000000',
      address: 'Zone Industrielle',
      city: 'Tunis',
      paymentTerms: '30 jours',
      active: true,
    });

    page.save();
    expect(receivingService.createSupplier).toHaveBeenCalledWith(jasmine.objectContaining({
      name: 'Alpha Supply',
      code: 'FRN-02',
      matriculeFiscal: '1234567B',
      city: 'Tunis',
    }));
  });

  it('loads real linked orders and purchase invoices when opening supplier detail panel', () => {
    const { page, receivingService, invoiceRepo } = createSupplierPage();
    const supplier = {
      id: 'sup-1',
      name: 'DistriNord',
      code: 'FRN-001',
      matriculeFiscal: '1234567A',
      contactEmail: 'contact@distrinord.local',
      phone: '+21670000000',
      active: true,
    } as any;

    page.openPanel(supplier);
    expect(page.selectedSupplier()?.id).toBe('sup-1');
    expect(receivingService.listPurchaseOrders).toHaveBeenCalledWith({ page: 0, pageSize: 20, supplierId: 'sup-1' });
    expect(invoiceRepo.list).toHaveBeenCalledWith(0, 10, { type: 'ACHAT', supplierId: 'sup-1' });
    expect(page.linkedOrders().length).toBe(0);
    expect(page.linkedInvoices().length).toBe(0);
  });
});
