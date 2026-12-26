import { HttpClient } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { ApiUrlService } from '../../../core/services/api-url.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ToastService } from '../../../core/services/toast.service';
import { InvoiceRepository } from '../../invoices/data/invoice.repository';
import { CustomerFacadeService } from '../services/customer-facade.service';
import { CustomerIntentFactory } from '../services/customer-intent.factory';
import { CustomerRepository } from '../services/customer.repository';
import { AdminCustomersPage } from './admin-customers.page';

function createCustomerPage() {
  const facade = {
    customers: signal([]),
    loading: signal(false),
    error: signal(null),
    page: signal(0),
    totalPages: signal(0),
    totalElements: signal(0),
    summary: signal(null),
    updateQuery: jasmine.createSpy('updateQuery'),
    reload: jasmine.createSpy('reload'),
  };
  const repo = jasmine.createSpyObj<CustomerRepository>('CustomerRepository', ['getById', 'create', 'update', 'delete', 'getInsights']);
  repo.create.and.returnValue(of({ id: 10, code: '1234567A', fullName: 'Client Test', active: true } as any));
  repo.update.and.returnValue(of({ id: 1, code: '1234567A', fullName: 'Client Test', active: true } as any));
  repo.getInsights.and.returnValue(of(null as any));

  const invoiceRepo = jasmine.createSpyObj<InvoiceRepository>('InvoiceRepository', ['list']);
  invoiceRepo.list.and.returnValue(of({ content: [] } as any));

  const intentFactory = jasmine.createSpyObj<CustomerIntentFactory>('CustomerIntentFactory', ['create', 'update', 'delete']);
  const toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error', 'warning', 'info']);
  const http = jasmine.createSpyObj<HttpClient>('HttpClient', ['get']);
  http.get.and.returnValue(of({ dbStatus: 'OK' }));

  TestBed.configureTestingModule({
    providers: [
      { provide: CustomerFacadeService, useValue: facade },
      { provide: CustomerRepository, useValue: repo },
      { provide: InvoiceRepository, useValue: invoiceRepo },
      { provide: CustomerIntentFactory, useValue: intentFactory },
      { provide: ToastService, useValue: toast },
      { provide: HttpClient, useValue: http },
      { provide: ApiUrlService, useValue: { url: (p: string) => `/api${p}` } },
      { provide: CurrencyService, useValue: { currency: 'TND', format: (v: number) => `${v} TND`, formatInCurrency: (v: number, c?: string) => `${v} ${c || 'TND'}` } },
      { provide: TranslateService, useValue: { instant: (k: string) => k } },
      { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: { get: () => null } } } },
    ],
  });

  const page = TestBed.runInInjectionContext(() => new AdminCustomersPage());
  return { page, repo, invoiceRepo, intentFactory, facade };
}

describe('AdminCustomersPage', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('requires fullName and valid tax ID code before saving', () => {
    const { page } = createCustomerPage();
    page.startNew();
    const edit = page.editing()!;

    expect(page.canSave(edit)).toBeFalse();
    edit.fullName = 'Société Carthage';
    edit.code = '12';
    expect(page.canSave(edit)).toBeFalse();

    edit.code = '1234567c';
    expect(page.canSave(edit)).toBeTrue();
    expect(page.normalizeTaxId(edit.code)).toBe('1234567C');
  });

  it('normalizes tax ID and preserves existing customer fields on save', () => {
    const { page, repo } = createCustomerPage();
    page.editCustomer({ id: 7, fullName: 'Client Beta', code: '1234567d', phone: '+21622000000', email: 'beta@test.local', segment: 'VIP', loyaltyLevel: 'LOYALTY_GOLD', active: true });
    page.save();

    expect(repo.update).toHaveBeenCalledWith(7, jasmine.objectContaining({
      code: '1234567D',
      fullName: 'Client Beta',
      segment: 'VIP',
      loyaltyLevel: 'LOYALTY_GOLD',
    }));
  });

  it('loads real sales invoices and insights when opening customer detail panel without fake history', () => {
    const { page, repo, invoiceRepo } = createCustomerPage();
    page.openPanel({ id: 5, fullName: 'Client Gamma', code: '7654321Z', active: true });

    expect(page.selectedCustomer()?.id).toBe(5);
    expect(repo.getInsights).toHaveBeenCalledWith(5);
    expect(invoiceRepo.list).toHaveBeenCalledWith(0, 50, { type: 'VENTE', customerId: 5 });
    expect(page.panelInvoices().length).toBe(0);
    expect(page.activityTimeline().length).toBe(0);
  });
});
