import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { NEVER, of } from 'rxjs';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ThermalPrinterConfigService } from '../../../core/services/thermal-printer/thermal-printer-config.service';
import { DEFAULT_THERMAL_PRINTER_CONFIG } from '../../../core/services/thermal-printer/thermal-printer.model';
import { ThermalPrinterService } from '../../../core/services/thermal-printer/thermal-printer.service';
import { TranslationService } from '../../../core/services/translation.service';
import { InvoiceRepository } from '../data/invoice.repository';
import { InvoiceDetailResponse, InvoiceSummary } from '../models/invoice.model';
import { InvoiceDocumentStore } from '../stores/invoice-document.store';
import { DocumentsReceiptsPage } from './documents-receipts.page';

const PAID_SALE: InvoiceDetailResponse = {
  id: 'sale-1',
  type: 'VENTE',
  numeroFacture: 'FAC-2026-0001',
  statut: 'PAYEE',
  montantTTC: 120,
  remiseGlobale: 10,
  netAEncaisser: 110,
  montantPaye: 110,
  resteAPayer: 0,
  lignes: [],
};

const PURCHASE_DOC: InvoiceDetailResponse = {
  id: 'pur-1',
  type: 'ACHAT',
  numeroFacture: 'ACH-2026-0001',
  fournisseur: 'DistriNord Tunisie',
  statut: 'VALIDEE',
  montantHT: 740,
  tva: 140.6,
  montantTTC: 880.6,
  montantPaye: 880.6,
  resteAPayer: 0,
  lignes: [],
};

describe('DocumentsReceiptsPage', () => {
  let repository: Record<string, jasmine.Spy>;
  let documents: Record<string, jasmine.Spy>;
  let printer: { printTicket: jasmine.Spy };
  let roleSignal: ReturnType<typeof signal<'ADMIN' | 'AGENT'>>;

  function createPage(role: 'ADMIN' | 'AGENT' = 'ADMIN', tab?: string): DocumentsReceiptsPage {
    roleSignal = signal<'ADMIN' | 'AGENT'>(role);
    repository = {
      listByQuery: jasmine.createSpy('listByQuery').and.callFake((query) => {
        if (query.type === 'ACHAT') {
          return of({
            content: [{ id: PURCHASE_DOC.id, numeroFacture: PURCHASE_DOC.numeroFacture, typeFacture: 'ACHAT', rawStatus: 'VALIDEE', totalTtc: 880.6, clientOrSupplier: 'DistriNord Tunisie' } as InvoiceSummary],
            page: 0, pageSize: 10, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false,
          });
        }
        return of({
          content: [{ id: PAID_SALE.id, numeroFacture: PAID_SALE.numeroFacture, typeFacture: 'VENTE', rawStatus: 'PAYEE', netAEncaisser: 110, clientOrSupplier: 'Client Demo' } as InvoiceSummary],
          page: 0, pageSize: 10, totalElements: 1, totalPages: 1, hasNext: false, hasPrevious: false,
        });
      }),
      getById: jasmine.createSpy('getById').and.callFake((id: string) => of(id === 'pur-1' ? PURCHASE_DOC : PAID_SALE)),
    };
    documents = {
      exportA4: jasmine.createSpy('exportA4').and.returnValue(of(new Blob(['pdf']))),
      exportThermalPdf: jasmine.createSpy('exportThermalPdf').and.returnValue(of(new Blob(['thermal']))),
      exportEscPos: jasmine.createSpy('exportEscPos').and.returnValue(of(new Blob(['escpos']))),
      createPdfPreview: jasmine.createSpy('createPdfPreview').and.returnValue({ objectUrl: 'blob:1', resourceUrl: 'safe-1' }),
      releasePdfPreview: jasmine.createSpy('releasePdfPreview'),
      download: jasmine.createSpy('download'),
      printPdf: jasmine.createSpy('printPdf').and.returnValue(Promise.resolve()),
    };
    printer = { printTicket: jasmine.createSpy('printTicket').and.returnValue(NEVER) };

    TestBed.configureTestingModule({
      imports: [DocumentsReceiptsPage],
      providers: [
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({}),
              queryParamMap: convertToParamMap(tab ? { tab } : {}),
            },
          },
        },
        { provide: AuthSessionService, useValue: { role: roleSignal } },
        { provide: InvoiceRepository, useValue: repository },
        { provide: InvoiceDocumentStore, useValue: documents },
        { provide: ThermalPrinterService, useValue: printer },
        { provide: ThermalPrinterConfigService, useValue: { getConfig: () => ({ ...DEFAULT_THERMAL_PRINTER_CONFIG, host: '' }) } },
        { provide: TranslationService, useValue: { getCurrentLanguage: () => 'fr' } },
        { provide: CurrencyService, useValue: { format: (v?: number | null) => String(v ?? 0), locale: () => 'fr-TN' } },
        {
          provide: TranslateService,
          useValue: {
            currentLang: 'fr',
            onLangChange: of(null),
            onTranslationChange: of(null),
            onFallbackLangChange: of(null),
            get: (key: string) => of(key),
            instant: (key: string) => key,
          },
        },
      ],
    });

    const fixture = TestBed.createComponent(DocumentsReceiptsPage);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => TestBed.resetTestingModule());

  it('loads both paid sales receipts and supplier purchase invoices for ADMIN', () => {
    const page = createPage('ADMIN');

    expect(page.activeTab()).toBe('sales');
    expect(page.salesTotalElements()).toBe(1);
    expect(page.purchasesTotalElements()).toBe(1);
    expect(repository['listByQuery']).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'VENTE', status: 'PAYEE' }));
    expect(repository['listByQuery']).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'ACHAT' }));
  });

  it('restricts AGENT to paid sales receipts only and blocks purchase invoices tab', () => {
    const page = createPage('AGENT', 'purchases');

    expect(page.activeTab()).toBe('sales');
    expect(repository['listByQuery']).toHaveBeenCalledWith(jasmine.objectContaining({ type: 'VENTE', status: 'PAYEE' }));
    expect(repository['listByQuery']).not.toHaveBeenCalledWith(jasmine.objectContaining({ type: 'ACHAT' }));

    page.switchTab('purchases');
    expect(page.activeTab()).toBe('sales');
    page.setSalesScope('all');
    expect(page.salesScope()).toBe('paid');
  });

  it('keeps sales receipt PDF/thermal exports separate from supplier purchase invoices', () => {
    const page = createPage('ADMIN');
    page.selectedSale.set(PAID_SALE);
    page.downloadA4Pdf(PAID_SALE);
    page.downloadThermalPdf(PAID_SALE);
    page.downloadEscPos(PAID_SALE);

    expect(documents['exportA4']).toHaveBeenCalledWith(PAID_SALE.id, jasmine.any(String));
    expect(documents['exportThermalPdf']).toHaveBeenCalledWith(PAID_SALE.id, 80);
    expect(documents['exportEscPos']).toHaveBeenCalledWith(PAID_SALE.id, 80);

    // Non-paid sales invoice cannot trigger official receipt generation
    const partial = { ...PAID_SALE, id: 'sale-partial', statut: 'PARTIELLEMENT_PAYEE' };
    page.downloadA4Pdf(partial);
    expect(documents['exportA4']).toHaveBeenCalledTimes(1);

    // Selecting a purchase invoice keeps it cleanly under purchases tab
    page.selectPurchase({ id: PURCHASE_DOC.id, typeFacture: 'ACHAT', rawStatus: 'VALIDEE' });
    expect(page.selectedPurchase()?.numeroFacture).toBe('ACH-2026-0001');
  });
});
