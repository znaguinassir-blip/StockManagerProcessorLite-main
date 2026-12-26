import { ADMIN_NAV, AGENT_NAV } from '../../core/navigation/navigation.config';
import { INVOICE_ROUTES } from './invoices.routes';

describe('invoice receipt and document routes', () => {
  const invoiceChildren = INVOICE_ROUTES[0].children ?? [];

  it('separates product catalogue, cart and persisted invoice detail routes', async () => {
    const catalogue = invoiceChildren.find((route) => route.path === 'sale');
    const cart = invoiceChildren.find((route) => route.path === 'sale/cart');
    const detail = invoiceChildren.find((route) => route.path === 'sale/:invoiceId');
    const { SalesProductCatalogPage } = await import('./pages/sales-product-catalog.page');
    const { SalesInvoicePage } = await import('./pages/sales-invoice.page');
    const { SalesInvoiceDetailPage } = await import('./pages/sales-invoice-detail.page');

    expect(await catalogue?.loadComponent?.()).toBe(SalesProductCatalogPage);
    expect(await cart?.loadComponent?.()).toBe(SalesInvoicePage);
    expect(await detail?.loadComponent?.()).toBe(SalesInvoiceDetailPage);
  });

  it('routes documents and documents/:invoiceId to DocumentsReceiptsPage with legacy redirects', async () => {
    const documents = invoiceChildren.find((route) => route.path === 'documents');
    const documentsDetail = invoiceChildren.find((route) => route.path === 'documents/:invoiceId');
    const legacyReceipts = invoiceChildren.find((route) => route.path === 'receipts');
    const legacyPrint = invoiceChildren.find((route) => route.path === 'print');
    const legacyPrintDetail = invoiceChildren.find((route) => route.path === 'print/:invoiceId');
    const { DocumentsReceiptsPage } = await import('./pages/documents-receipts.page');

    expect(documents?.canActivate?.length).toBeGreaterThan(0);
    expect(documentsDetail?.canActivate?.length).toBeGreaterThan(0);
    expect(await documents?.loadComponent?.()).toBe(DocumentsReceiptsPage);
    expect(await documentsDetail?.loadComponent?.()).toBe(DocumentsReceiptsPage);
    expect(legacyReceipts?.redirectTo).toBe('documents');
    expect(legacyPrint?.redirectTo).toBe('documents');
    expect(legacyPrintDetail?.redirectTo).toBe('documents/:invoiceId');
  });

  it('exposes a single Documents & reçus sidebar entry to Admin and Agent without a standalone Print item', () => {
    const childrenFor = (items: typeof ADMIN_NAV) => items.find((item) => item.id === 'entreprise')?.children ?? [];
    const agentItems = childrenFor(AGENT_NAV);
    const adminItems = childrenFor(ADMIN_NAV);

    expect(agentItems.find((item) => item.route === '/app/invoices/documents')?.roles).toEqual(['ADMIN', 'AGENT']);
    expect(adminItems.find((item) => item.route === '/app/invoices/documents')?.roles).toEqual(['ADMIN', 'AGENT']);
    expect(agentItems.find((item) => item.route === '/app/invoices/print')).toBeUndefined();
    expect(adminItems.find((item) => item.route === '/app/invoices/print')).toBeUndefined();
    expect(agentItems.find((item) => item.route === '/app/invoices/receipts')).toBeUndefined();
    expect(adminItems.find((item) => item.route === '/app/invoices/receipts')).toBeUndefined();
  });
});
