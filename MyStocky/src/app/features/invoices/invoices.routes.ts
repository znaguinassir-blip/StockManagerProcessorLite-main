import { Routes } from '@angular/router';
import { roleGuard } from '../../core/guards/pack.guard';

export const INVOICE_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/invoices-shell.page').then((m) => m.InvoicesShellPage),
    children: [
      { path: 'quick-sale', loadComponent: () => import('./pages/quick-sale.page').then((m) => m.QuickSalePage) },
      { path: 'drafts', loadComponent: () => import('./pages/invoice-drafts.page').then((m) => m.InvoiceDraftsPage) },
      { path: 'sale/cart', loadComponent: () => import('./pages/sales-invoice.page').then((m) => m.SalesInvoicePage) },
      { path: 'sale/:invoiceId', loadComponent: () => import('./pages/sales-invoice-detail.page').then((m) => m.SalesInvoiceDetailPage) },
      { path: 'purchase/create', loadComponent: () => import('./pages/purchase-invoice-create.page').then((m) => m.PurchaseInvoiceCreatePage) },
      { path: 'sale', loadComponent: () => import('./pages/sales-product-catalog.page').then((m) => m.SalesProductCatalogPage) },
      { path: 'history', loadComponent: () => import('./pages/invoice-history.page').then((m) => m.InvoiceHistoryPage) },
      { path: 'documents/:invoiceId', canActivate: [roleGuard(['ADMIN', 'AGENT'])], loadComponent: () => import('./pages/documents-receipts.page').then((m) => m.DocumentsReceiptsPage) },
      { path: 'documents', canActivate: [roleGuard(['ADMIN', 'AGENT'])], loadComponent: () => import('./pages/documents-receipts.page').then((m) => m.DocumentsReceiptsPage) },
      { path: 'receipts', pathMatch: 'full', redirectTo: 'documents' },
      { path: 'returns', loadComponent: () => import('./pages/invoice-return.page').then((m) => m.InvoiceReturnPage) },
      { path: 'returns/:invoiceId', loadComponent: () => import('./pages/invoice-return.page').then((m) => m.InvoiceReturnPage) },
      { path: 'print/:invoiceId', pathMatch: 'full', redirectTo: 'documents/:invoiceId' },
      { path: 'print', pathMatch: 'full', redirectTo: 'documents' },
      { path: '', pathMatch: 'full', redirectTo: 'sale' },
    ],
  },
];
