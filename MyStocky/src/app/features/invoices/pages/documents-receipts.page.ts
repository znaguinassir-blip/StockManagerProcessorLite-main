import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { SafeResourceUrl } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EMPTY, catchError, finalize, from, switchMap } from 'rxjs';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { ThermalPrinterConfigService } from '../../../core/services/thermal-printer/thermal-printer-config.service';
import { ThermalPrinterService } from '../../../core/services/thermal-printer/thermal-printer.service';
import { DEFAULT_THERMAL_PRINTER_CONFIG } from '../../../core/services/thermal-printer/thermal-printer.model';
import { SmpFilterBarComponent } from '../../../design-system';
import { SmpEnumPipe } from '../../../shared/pipes/smp-enum.pipe';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpDocumentActionBarComponent } from '../../../shared/ui/smp-document-action-bar.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { SmpPaginationComponent } from '../../../shared/ui/smp-pagination.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import { InvoicePdfPreviewComponent } from '../components/invoice-pdf-preview.component';
import { InvoiceRepository } from '../data/invoice.repository';
import { InvoiceListQuery } from '../models/invoice-list-query.model';
import { InvoiceDetailResponse, InvoiceLine, InvoiceSummary } from '../models/invoice.model';
import { InvoiceDocumentStore } from '../stores/invoice-document.store';
import { isFinalPaidSale } from '../utils/receipt-eligibility.util';
import { canReturnInvoiceByRawStatus } from '../utils/return-eligibility.util';

export type DocumentCategoryTab = 'sales' | 'purchases';
export type SalesScopeFilter = 'paid' | 'all';
export type DocumentPrintFormat = 'a4' | 'thermal';

@Component({
  selector: 'app-documents-receipts-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'smp-page-host' },
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    SmpEnumPipe,
    PageHeaderComponent,
    SmpFilterBarComponent,
    SmpButtonComponent,
    SmpIconComponent,
    SmpDocumentActionBarComponent,
    SmpPaginationComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SkeletonListComponent,
    InvoicePdfPreviewComponent,
  ],
  template: `
    <div class="doc-hub">
      <app-page-header
        class="no-print"
        [eyebrow]="'documents_center.eyebrow' | translate"
        [title]="'documents_center.title' | translate"
        [description]="'documents_center.description' | translate"
      >
        <a smpButton variant="secondary" size="sm" routerLink="/app/invoices/history">
          <smp-icon name="history" size="xs" />
          {{ 'documents_center.history_btn' | translate }}
        </a>
        <a smpButton variant="outline" size="sm" *ngIf="isAdmin()" routerLink="/app/settings/printers">
          <smp-icon name="printer" size="xs" />
          {{ 'documents_center.printer_settings_btn' | translate }}
        </a>
      </app-page-header>

      <!-- CATEGORY TABS -->
      <nav class="doc-tabs no-print" role="tablist" [attr.aria-label]="'documents_center.tabs_aria' | translate">
        <button
          type="button"
          role="tab"
          class="doc-tab"
          [class.active]="activeTab() === 'sales'"
          [attr.aria-selected]="activeTab() === 'sales'"
          (click)="switchTab('sales')"
        >
          <smp-icon name="receipt" size="xs" />
          <span>{{ 'documents_center.tab_sales' | translate }}</span>
          <span class="tab-count tabular">{{ salesTotalElements() }}</span>
        </button>

        <button
          *ngIf="isAdmin()"
          type="button"
          role="tab"
          class="doc-tab"
          [class.active]="activeTab() === 'purchases'"
          [attr.aria-selected]="activeTab() === 'purchases'"
          (click)="switchTab('purchases')"
        >
          <smp-icon name="building-2" size="xs" />
          <span>{{ 'documents_center.tab_purchases' | translate }}</span>
          <span class="tab-count tabular">{{ purchasesTotalElements() }}</span>
        </button>
      </nav>

      <!-- FILTER BAR -->
      <section class="no-print">
        <app-smp-filter-bar
          *ngIf="activeTab() === 'sales'"
          [search]="salesSearch()"
          [placeholder]="'documents_center.sales_search_placeholder' | translate"
          [ariaLabel]="'documents_center.tab_sales' | translate"
          [options]="formatFilterOptions()"
          [activeValue]="printFormat()"
          (searchChange)="onSalesSearch($event)"
          (activeValueChange)="setFormatFromBar($event)"
        >
          <ng-container filterBarActions>
            <div class="scope-switch" *ngIf="isAdmin()" role="group" [attr.aria-label]="'documents_center.sales_scope_aria' | translate">
              <button
                type="button"
                class="scope-pill"
                [class.active]="salesScope() === 'paid'"
                [attr.aria-pressed]="salesScope() === 'paid'"
                (click)="setSalesScope('paid')"
              >
                {{ 'documents_center.scope_paid' | translate }}
              </button>
              <button
                type="button"
                class="scope-pill"
                [class.active]="salesScope() === 'all'"
                [attr.aria-pressed]="salesScope() === 'all'"
                (click)="setSalesScope('all')"
              >
                {{ 'documents_center.scope_all_sales' | translate }}
              </button>
            </div>

            <label class="paper-width-inline" *ngIf="printFormat() === 'thermal'">
              <span>{{ 'invoices.print_page.paper_width' | translate }}</span>
              <select
                [ngModel]="paperWidthMm()"
                name="paperWidthMm"
                (ngModelChange)="setPaperWidth($event)"
              >
                <option [ngValue]="58">58 mm</option>
                <option [ngValue]="80">80 mm</option>
              </select>
            </label>

            <button
              smpButton
              variant="ghost"
              size="sm"
              type="button"
              [disabled]="salesLoading()"
              (click)="loadSalesPage(salesPage())"
            >
              <smp-icon name="refresh-cw" size="xs" />
              {{ 'invoices.print_page.refresh_btn' | translate }}
            </button>
          </ng-container>
        </app-smp-filter-bar>

        <app-smp-filter-bar
          *ngIf="activeTab() === 'purchases' && isAdmin()"
          [search]="purchasesSearch()"
          [placeholder]="'documents_center.purchases_search_placeholder' | translate"
          [ariaLabel]="'documents_center.tab_purchases' | translate"
          (searchChange)="onPurchasesSearch($event)"
        >
          <ng-container filterBarActions>
            <a smpButton variant="ghost" size="sm" routerLink="/app/stock/receiving">
              {{ 'commercial.nav.purchases' | translate }}
            </a>
            <a smpButton variant="secondary" size="sm" routerLink="/app/invoices/purchase/create">
              <smp-icon name="plus" size="xs" />
              {{ 'commercial.purchases.new_invoice_btn' | translate }}
            </a>
            <button
              smpButton
              variant="ghost"
              size="sm"
              type="button"
              [disabled]="purchasesLoading()"
              (click)="loadPurchasesPage(purchasesPage())"
            >
              <smp-icon name="refresh-cw" size="xs" />
              {{ 'invoices.print_page.refresh_btn' | translate }}
            </button>
          </ng-container>
        </app-smp-filter-bar>
      </section>

      <!-- ════════════════════ SALES RECEIPTS & INVOICES TAB ════════════════════ -->
      <div class="doc-workspace" *ngIf="activeTab() === 'sales'">
        <aside class="smp-card doc-list-panel no-print" aria-labelledby="sales-docs-title">
          <header class="list-head">
            <div>
              <h3 id="sales-docs-title">{{ 'documents_center.sales_list_title' | translate }}</h3>
              <small>
                {{ (salesScope() === 'paid' ? 'documents_center.sales_scope_paid_hint' : 'documents_center.sales_scope_all_hint') | translate }}
              </small>
            </div>
            <span class="count-badge tabular">{{ salesTotalElements() }}</span>
          </header>

          <app-skeleton-list *ngIf="salesLoading()" [rows]="5" />

          <div class="doc-list" *ngIf="!salesLoading() && salesInvoices().length; else emptySales">
            <article
              class="doc-row"
              *ngFor="let item of salesInvoices(); trackBy: trackBySummary"
              [class.active]="selectedSale()?.id === item.id"
            >
              <button
                class="doc-select"
                type="button"
                [attr.aria-pressed]="selectedSale()?.id === item.id"
                [attr.aria-label]="'invoices.receipts_page.select_receipt' | translate:{ number: item.numeroFacture || item.id }"
                [disabled]="loadingDetail()"
                (click)="selectSale(item)"
              >
                <div class="doc-select-main">
                  <strong class="doc-ref">{{ item.numeroFacture || item.id }}</strong>
                  <span class="doc-partner">{{ item.clientOrSupplier || ('invoices.receipts_page.walk_in' | translate) }}</span>
                  <span class="doc-date">{{ item.dateFacture | date: 'medium' }}</span>
                </div>
                <div class="doc-select-side">
                  <app-status-badge [label]="item.rawStatus | smpEnum:'invoice_status'" [tone]="statusTone(item.rawStatus)" />
                  <strong class="doc-amount tabular">
                    {{ (item.netAEncaisser ?? item.totalTtc) != null ? money(item.netAEncaisser ?? item.totalTtc) : ('financial_breakdown.amount_unavailable' | translate) }}
                  </strong>
                </div>
              </button>

              <div class="doc-row-actions">
                <button
                  smpButton
                  variant="ghost"
                  size="sm"
                  type="button"
                  [attr.aria-expanded]="expandedSaleId() === item.id"
                  [attr.aria-controls]="'sale-lines-' + item.id"
                  (click)="toggleSaleLines(item)"
                >
                  {{ (expandedSaleId() === item.id ? 'invoices.receipts_page.hide_lines' : 'invoices.receipts_page.show_lines') | translate }}
                </button>
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  (click)="openSaleDetail(item)"
                >
                  {{ 'invoices.receipts_page.open_invoice' | translate }}
                </button>
              </div>

              <div class="inline-lines" *ngIf="expandedSaleId() === item.id" [id]="'sale-lines-' + item.id">
                <p class="inline-muted" role="status" *ngIf="loadingExpandedId() === item.id">
                  {{ 'invoices.receipts_page.loading_lines' | translate }}
                </p>
                <ul *ngIf="expandedSaleDetail()?.id === item.id">
                  <li *ngFor="let line of expandedSaleDetail()?.lignes ?? []; trackBy: trackByIndex">
                    <span>{{ lineLabel(line) }} <span class="inline-muted">× {{ number(line.quantite) }} {{ line.unite }}</span></span>
                    <strong class="tabular">{{ lineTotalTtc(line) != null ? money(lineTotalTtc(line)!) : ('financial_breakdown.amount_unavailable' | translate) }}</strong>
                  </li>
                  <li *ngIf="!expandedSaleDetail()?.lignes?.length" class="inline-muted">
                    {{ 'invoices.receipts_page.no_lines' | translate }}
                  </li>
                </ul>
              </div>
            </article>
          </div>

          <app-error-state
            *ngIf="salesError()"
            [title]="'invoices.receipts_page.load_error_title' | translate"
            [description]="salesError() || ''"
            [retryLabel]="'error.retry_btn' | translate"
            (retry)="loadSalesPage(salesPage())"
          />

          <ng-template #emptySales>
            <app-empty-state
              *ngIf="!salesLoading() && !salesError()"
              icon="PDF"
              [title]="'invoices.receipts_page.empty_title' | translate"
              [description]="'invoices.receipts_page.empty_desc' | translate"
            />
          </ng-template>

          <app-smp-pagination
            *ngIf="!salesLoading() && !salesError()"
            [page]="salesPage()"
            [totalPages]="salesTotalPages()"
            [totalElements]="salesTotalElements()"
            [pageSize]="pageSize"
            [loading]="salesLoading()"
            (pageChange)="loadSalesPage($event)"
          />
        </aside>

        <main class="doc-preview-panel" aria-live="polite">
          <div class="smp-card preview-loading no-print" *ngIf="loadingDetail()">
            <app-skeleton-list [rows]="5" />
          </div>

          <section class="smp-card doc-stage" *ngIf="selectedSale() as invoice">
            <app-smp-document-action-bar
              class="no-print"
              [label]="(canDownloadReceipt(invoice) ? 'invoices.receipts_page.receipt_title' : 'documents_center.sale_invoice_label') | translate"
              [reference]="invoice.numeroFacture || invoice.id"
              [statusLabel]="invoice.statut | smpEnum:'invoice_status'"
              [statusTone]="statusTone(invoice.statut)"
              [hint]="receiptActionHint(invoice)"
            >
              <a smpButton variant="ghost" size="sm" [routerLink]="['/app/invoices/sale', invoice.id]">
                {{ 'invoices.receipts_page.open_invoice' | translate }}
              </a>
              <a smpButton variant="outline" size="sm" *ngIf="canReturn(invoice)" [routerLink]="['/app/invoices/returns', invoice.id]">
                <smp-icon name="rotate-ccw" size="xs" />
                {{ 'invoices.print_page.dock_return' | translate }}
              </a>

              <ng-container *ngIf="printFormat() === 'a4'">
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [loading]="loadingDocumentPreview()"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="previewDocument(invoice, 'a4')"
                >
                  <smp-icon name="eye" size="xs" />
                  {{ 'invoices.print_page.preview_a4' | translate }}
                </button>
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [loading]="printing()"
                  [disabled]="documentBusy()"
                  (click)="printSaleA4(invoice)"
                >
                  <smp-icon name="printer" size="xs" />
                  {{ 'documents_center.print_duplicate_btn' | translate }}
                </button>
                <button
                  smpButton
                  variant="primary"
                  size="sm"
                  type="button"
                  [loading]="downloading()"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="downloadA4Pdf(invoice)"
                >
                  <smp-icon name="download" size="xs" />
                  {{ downloading() ? ('invoices.receipts_page.downloading' | translate) : ('invoices.receipts_page.download_pdf' | translate) }}
                </button>
              </ng-container>

              <ng-container *ngIf="printFormat() === 'thermal'">
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [loading]="loadingDocumentPreview()"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="previewDocument(invoice, 'thermal')"
                >
                  <smp-icon name="eye" size="xs" />
                  {{ 'invoices.print_page.preview_thermal' | translate }}
                </button>
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="downloadThermalPdf(invoice)"
                >
                  <smp-icon name="download" size="xs" />
                  {{ 'invoices.print_page.download_thermal_pdf' | translate }}
                </button>
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="downloadEscPos(invoice)"
                >
                  {{ 'invoices.print_page.download_escpos' | translate }}
                </button>
                <button
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [disabled]="documentBusy() || !canDownloadReceipt(invoice)"
                  (click)="printThermalPdf(invoice)"
                >
                  <smp-icon name="printer" size="xs" />
                  {{ 'invoices.print_page.print_browser' | translate }}
                </button>
                <button
                  *ngIf="isAdmin()"
                  smpButton
                  variant="primary"
                  size="sm"
                  type="button"
                  [loading]="printing()"
                  [disabled]="documentBusy() || !canDirectPrint() || !canDownloadReceipt(invoice)"
                  [attr.title]="canDirectPrint() ? null : ('invoices.print_page.direct_print_unavailable' | translate)"
                  (click)="printThermalTicket(invoice)"
                >
                  <smp-icon name="printer" size="xs" />
                  {{ printing() ? ('invoices.print_page.printing' | translate) : ('invoices.print_page.send_to_printer' | translate) }}
                </button>
              </ng-container>
            </app-smp-document-action-bar>

            <!-- METADATA SUMMARY -->
            <section class="doc-meta-strip no-print">
              <dl>
                <div><dt>{{ 'invoices.print_page.meta_date' | translate }}</dt><dd>{{ invoice.dateEmission || invoice.dateCreation | date: 'mediumDate' }}</dd></div>
                <div><dt>{{ 'invoices.print_page.meta_client' | translate }}</dt><dd>{{ invoice.acheteur?.nom || ('invoices.receipts_page.walk_in' | translate) }}</dd></div>
                <div><dt>{{ 'invoices.print_page.total_gross_ttc' | translate }}</dt><dd class="tabular">{{ money(invoice.montantTTC) }}</dd></div>
                <div *ngIf="(invoice.remiseGlobale ?? 0) > 0"><dt>{{ 'invoices.print_page.discount' | translate }}</dt><dd class="tabular">-{{ money(invoice.remiseGlobale) }}</dd></div>
                <div><dt>{{ 'invoices.print_page.amount_to_collect' | translate }}</dt><dd class="tabular">{{ invoice.netAEncaisser != null ? money(invoice.netAEncaisser) : ('financial_breakdown.amount_unavailable' | translate) }}</dd></div>
                <div><dt>{{ 'invoices.print_page.amount_paid' | translate }}</dt><dd class="tabular">{{ money(invoice.montantPaye) }}</dd></div>
                <div><dt>{{ 'invoices.print_page.remaining' | translate }}</dt><dd class="tabular">{{ money(invoice.resteAPayer) }}</dd></div>
                <div *ngIf="invoice.sessionId"><dt>{{ 'invoices.receipts_page.linked_session' | translate }}</dt><dd><a class="inline-link" [routerLink]="['/app/sessions', invoice.sessionId]">{{ invoice.sessionId }}</a></dd></div>
              </dl>
            </section>

            <p class="info-note warning no-print" role="status" *ngIf="!canDownloadReceipt(invoice)">
              <smp-icon name="info" size="xs" />
              {{ 'invoices.print_page.receipt_paid_only' | translate }}
            </p>

            <p class="info-note no-print" *ngIf="printFormat() === 'thermal' && canDownloadReceipt(invoice)">
              <smp-icon name="info" size="xs" />
              {{ 'invoices.print_page.thermal_hint' | translate }}
              <ng-container *ngIf="isAdmin() && !canDirectPrint()"> · {{ 'invoices.print_page.direct_print_unavailable' | translate }}</ng-container>
            </p>

            <!-- PDF PREVIEW FRAME -->
            <section class="pdf-preview-wrap" *ngIf="pdfPreviewResource() as preview">
              <div class="preview-toolbar no-print">
                <span class="preview-kind-label">
                  {{ (previewKind() === 'thermal' ? 'invoices.print_page.preview_thermal_title' : 'invoices.receipts_page.preview_title') | translate }}
                </span>
                <button smpButton variant="ghost" size="sm" type="button" (click)="clearPdfPreview()">
                  {{ 'commercial.common.back_to_list' | translate }}
                </button>
              </div>
              <app-invoice-pdf-preview
                [resourceUrl]="preview"
                [title]="(previewKind() === 'thermal' ? 'invoices.print_page.preview_thermal_title' : 'invoices.receipts_page.preview_title') | translate"
              />
            </section>

            <!-- PRINTABLE HTML RECEIPT / INVOICE COPY -->
            <article class="doc-sheet" *ngIf="!pdfPreviewResource()">
              <header class="sheet-header">
                <span class="sheet-brand">{{ invoice.vendeur?.nom || ('invoices.receipts_page.store_name' | translate) }}</span>
                <h2>{{ (canDownloadReceipt(invoice) ? 'invoices.receipts_page.receipt_title' : 'documents_center.sale_invoice_label') | translate }}</h2>
                <p *ngIf="invoice.vendeur?.adresse">{{ invoice.vendeur?.adresse }}</p>
                <p *ngIf="invoice.vendeur?.telephone">{{ invoice.vendeur?.telephone }}</p>
              </header>

              <dl class="sheet-identifiers">
                <div>
                  <dt>{{ 'invoices.receipts_page.invoice_number' | translate }}</dt>
                  <dd class="tabular">{{ invoice.numeroFacture || invoice.id }}</dd>
                </div>
                <div>
                  <dt>{{ 'invoices.receipts_page.date' | translate }}</dt>
                  <dd>{{ invoice.dateEmission || invoice.dateCreation | date: 'medium' }}</dd>
                </div>
                <div>
                  <dt>{{ 'invoices.receipts_page.customer' | translate }}</dt>
                  <dd>{{ invoice.acheteur?.nom || ('invoices.receipts_page.walk_in' | translate) }}</dd>
                </div>
                <div *ngIf="invoice.agentName">
                  <dt>{{ 'invoices.receipts_page.agent' | translate }}</dt>
                  <dd>{{ invoice.agentName }}</dd>
                </div>
              </dl>

              <div class="sheet-lines">
                <div class="sheet-line sheet-line-head">
                  <span>{{ 'invoices.receipts_page.item' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.quantity' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.unit_price' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.line_total' | translate }}</span>
                </div>
                <div class="sheet-line" *ngFor="let line of invoice.lignes; trackBy: trackByIndex">
                  <strong>{{ lineLabel(line) }}</strong>
                  <span>{{ number(line.quantite) }} {{ line.unite }}</span>
                  <span>
                    {{ line.prixUnitaire != null ? money(line.prixUnitaire) : ('financial_breakdown.amount_unavailable' | translate) }}
                    <small>{{ linePriceBasis(line) | translate }}</small>
                  </span>
                  <span class="tabular">{{ lineTotalTtc(line) != null ? money(lineTotalTtc(line)!) : ('financial_breakdown.amount_unavailable' | translate) }}</span>
                </div>
                <p class="sheet-empty-lines" *ngIf="!invoice.lignes?.length">
                  {{ 'invoices.receipts_page.no_lines' | translate }}
                </p>
              </div>

              <div class="sheet-totals">
                <div>
                  <span>{{ 'invoices.receipts_page.subtotal' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.montantTTC) }}</strong>
                </div>
                <div *ngIf="(invoice.remiseGlobale ?? 0) > 0">
                  <span>{{ 'invoices.receipts_page.discount' | translate }}</span>
                  <strong class="tabular">-{{ money(invoice.remiseGlobale) }}</strong>
                </div>
                <div class="sheet-total">
                  <span>{{ 'invoices.receipts_page.net_total' | translate }}</span>
                  <strong class="tabular">{{ invoice.netAEncaisser != null ? money(invoice.netAEncaisser) : ('financial_breakdown.amount_unavailable' | translate) }}</strong>
                </div>
                <div>
                  <span>{{ 'invoices.receipts_page.payment_method' | translate }}</span>
                  <strong>{{ invoice.modePaiement | smpEnum:'payment_mode' }}</strong>
                </div>
                <div>
                  <span>{{ 'invoices.receipts_page.paid' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.montantPaye) }}</strong>
                </div>
                <div>
                  <span>{{ 'invoices.receipts_page.remaining' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.resteAPayer) }}</strong>
                </div>
              </div>

              <footer class="sheet-footer">{{ 'invoices.receipts_page.thank_you' | translate }}</footer>
            </article>
          </section>

          <div class="smp-card empty-stage no-print" *ngIf="!selectedSale() && !loadingDetail()">
            <app-empty-state
              icon="PDF"
              [title]="'invoices.receipts_page.preview_empty_title' | translate"
              [description]="'invoices.receipts_page.preview_empty_desc' | translate"
            />
          </div>

          <p class="smp-error-banner no-print" *ngIf="error()">{{ error() }}</p>
          <p class="status-feedback success no-print" role="status" *ngIf="message()">{{ message() }}</p>
        </main>
      </div>

      <!-- ════════════════════ SUPPLIER PURCHASE INVOICES TAB ════════════════════ -->
      <div class="doc-workspace" *ngIf="activeTab() === 'purchases' && isAdmin()">
        <aside class="smp-card doc-list-panel no-print" aria-labelledby="purchase-docs-title">
          <header class="list-head">
            <div>
              <h3 id="purchase-docs-title">{{ 'documents_center.purchases_list_title' | translate }}</h3>
              <small>{{ 'documents_center.purchases_scope_hint' | translate }}</small>
            </div>
            <span class="count-badge purchase tabular">{{ purchasesTotalElements() }}</span>
          </header>

          <app-skeleton-list *ngIf="purchasesLoading()" [rows]="5" />

          <div class="doc-list" *ngIf="!purchasesLoading() && purchaseInvoices().length; else emptyPurchases">
            <article
              class="doc-row purchase-row"
              *ngFor="let item of purchaseInvoices(); trackBy: trackBySummary"
              [class.active]="selectedPurchase()?.id === item.id"
            >
              <button
                class="doc-select"
                type="button"
                [attr.aria-pressed]="selectedPurchase()?.id === item.id"
                [disabled]="loadingDetail()"
                (click)="selectPurchase(item)"
              >
                <div class="doc-select-main">
                  <strong class="doc-ref">{{ item.numeroFacture || item.id }}</strong>
                  <span class="doc-partner">{{ item.clientOrSupplier || ('documents_center.unknown_supplier' | translate) }}</span>
                  <span class="doc-date">{{ item.dateFacture | date: 'mediumDate' }}</span>
                </div>
                <div class="doc-select-side">
                  <app-status-badge [label]="item.rawStatus | smpEnum:'invoice_status'" [tone]="statusTone(item.rawStatus)" />
                  <strong class="doc-amount tabular">{{ money(item.totalTtc) }}</strong>
                </div>
              </button>
            </article>
          </div>

          <app-error-state
            *ngIf="purchasesError()"
            [title]="'documents_center.purchases_load_error' | translate"
            [description]="purchasesError() || ''"
            [retryLabel]="'error.retry_btn' | translate"
            (retry)="loadPurchasesPage(purchasesPage())"
          />

          <ng-template #emptyPurchases>
            <app-empty-state
              *ngIf="!purchasesLoading() && !purchasesError()"
              icon="WH"
              [title]="'documents_center.purchases_empty_title' | translate"
              [description]="'documents_center.purchases_empty_desc' | translate"
            />
          </ng-template>

          <app-smp-pagination
            *ngIf="!purchasesLoading() && !purchasesError()"
            [page]="purchasesPage()"
            [totalPages]="purchasesTotalPages()"
            [totalElements]="purchasesTotalElements()"
            [pageSize]="pageSize"
            [loading]="purchasesLoading()"
            (pageChange)="loadPurchasesPage($event)"
          />
        </aside>

        <main class="doc-preview-panel" aria-live="polite">
          <div class="smp-card preview-loading no-print" *ngIf="loadingDetail()">
            <app-skeleton-list [rows]="5" />
          </div>

          <section class="smp-card doc-stage" *ngIf="selectedPurchase() as invoice">
            <app-smp-document-action-bar
              class="no-print"
              [label]="'documents_center.purchase_invoice_label' | translate"
              [reference]="invoice.numeroFacture || invoice.id"
              [statusLabel]="invoice.statut | smpEnum:'invoice_status'"
              [statusTone]="statusTone(invoice.statut)"
              [hint]="'documents_center.purchase_pdf_not_supported_hint' | translate"
            >
              <a smpButton variant="ghost" size="sm" routerLink="/app/stock/receiving">
                {{ 'commercial.nav.purchases' | translate }}
              </a>
              <button smpButton variant="primary" size="sm" type="button" (click)="printBrowserSheet()">
                <smp-icon name="printer" size="xs" />
                {{ 'documents_center.print_purchase_sheet_btn' | translate }}
              </button>
            </app-smp-document-action-bar>

            <p class="info-note no-print">
              <smp-icon name="info" size="xs" />
              {{ 'documents_center.purchase_integrity_note' | translate }}
            </p>

            <!-- PRINTABLE SUPPLIER PURCHASE INVOICE SHEET -->
            <article class="doc-sheet purchase-sheet">
              <header class="sheet-header">
                <span class="sheet-kicker">{{ 'documents_center.purchase_kicker' | translate }}</span>
                <h2>{{ 'documents_center.purchase_invoice_label' | translate }}</h2>
                <p class="sheet-ref-big tabular">{{ invoice.numeroFacture || invoice.id }}</p>
              </header>

              <dl class="sheet-identifiers">
                <div>
                  <dt>{{ 'documents_center.supplier_label' | translate }}</dt>
                  <dd>{{ invoice.fournisseur || ('documents_center.unknown_supplier' | translate) }}</dd>
                </div>
                <div>
                  <dt>{{ 'invoices.receipts_page.date' | translate }}</dt>
                  <dd>{{ invoice.dateEmission || invoice.dateCreation | date: 'mediumDate' }}</dd>
                </div>
                <div>
                  <dt>{{ 'invoices.receipts_page.payment_method' | translate }}</dt>
                  <dd>{{ invoice.modePaiement | smpEnum:'payment_mode' }}</dd>
                </div>
                <div>
                  <dt>{{ 'documents_center.status_label' | translate }}</dt>
                  <dd>{{ invoice.statut | smpEnum:'invoice_status' }}</dd>
                </div>
              </dl>

              <div class="sheet-lines">
                <div class="sheet-line sheet-line-head">
                  <span>{{ 'invoices.receipts_page.item' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.quantity' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.unit_price' | translate }}</span>
                  <span>{{ 'invoices.receipts_page.line_total' | translate }}</span>
                </div>
                <div class="sheet-line" *ngFor="let line of invoice.lignes; trackBy: trackByIndex">
                  <strong>{{ lineLabel(line) }}</strong>
                  <span>{{ number(line.quantite) }} {{ line.unite }}</span>
                  <span class="tabular">{{ line.prixUnitaire != null ? money(line.prixUnitaire) : '—' }}</span>
                  <span class="tabular">{{ lineTotalTtc(line) != null ? money(lineTotalTtc(line)!) : '—' }}</span>
                </div>
                <p class="sheet-empty-lines" *ngIf="!invoice.lignes?.length">
                  {{ 'documents_center.purchase_no_lines' | translate }}
                </p>
              </div>

              <div class="sheet-totals">
                <div *ngIf="invoice.montantHT != null">
                  <span>{{ 'documents_center.subtotal_ht' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.montantHT) }}</strong>
                </div>
                <div *ngIf="invoice.tva != null">
                  <span>{{ 'documents_center.vat_label' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.tva) }}</strong>
                </div>
                <div class="sheet-total">
                  <span>{{ 'documents_center.total_ttc' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.montantTTC) }}</strong>
                </div>
                <div>
                  <span>{{ 'invoices.receipts_page.paid' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.montantPaye) }}</strong>
                </div>
                <div>
                  <span>{{ 'invoices.receipts_page.remaining' | translate }}</span>
                  <strong class="tabular">{{ money(invoice.resteAPayer) }}</strong>
                </div>
              </div>
            </article>
          </section>

          <div class="smp-card empty-stage no-print" *ngIf="!selectedPurchase() && !loadingDetail()">
            <app-empty-state
              icon="WH"
              [title]="'documents_center.purchases_preview_empty_title' | translate"
              [description]="'documents_center.purchases_preview_empty_desc' | translate"
            />
          </div>

          <p class="smp-error-banner no-print" *ngIf="error()">{{ error() }}</p>
        </main>
      </div>
    </div>
  `,
  styles: [`
    .doc-hub { display: grid; gap: 12px; min-width: 0; }

    /* Category Tabs */
    .doc-tabs {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 4px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md, 10px);
      background: var(--smp-surface);
      width: fit-content;
      max-width: 100%;
      overflow-x: auto;
    }
    .doc-tab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-height: 36px;
      padding-inline: 14px;
      border: 1px solid transparent;
      border-radius: var(--smp-radius-sm, 8px);
      background: transparent;
      color: var(--smp-muted);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, color 140ms ease, border-color 140ms ease;
    }
    .doc-tab:hover:not(.active) {
      background: var(--smp-surface-soft);
      color: var(--smp-text);
    }
    .doc-tab.active {
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      border-color: color-mix(in srgb, var(--smp-primary) 26%, transparent);
    }
    .doc-tab:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }
    .tab-count {
      display: inline-grid;
      place-items: center;
      min-width: 22px;
      height: 20px;
      padding-inline: 6px;
      border-radius: 999px;
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      font-size: 0.72rem;
      font-weight: 800;
    }
    .doc-tab.active .tab-count {
      background: var(--smp-surface);
      color: var(--smp-primary);
    }

    /* Filter Bar Extras */
    .scope-switch {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      background: var(--smp-surface-soft);
    }
    .scope-pill {
      min-height: 28px;
      padding-inline: 10px;
      border: 0;
      border-radius: 6px;
      background: transparent;
      color: var(--smp-muted);
      font: inherit;
      font-size: 0.76rem;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, color 140ms ease;
    }
    .scope-pill.active {
      background: var(--smp-surface);
      color: var(--smp-text);
      box-shadow: 0 1px 2px rgba(15, 23, 42, 0.08);
    }
    .paper-width-inline {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.76rem;
      font-weight: 600;
      color: var(--smp-muted);
    }
    .paper-width-inline select {
      min-height: 32px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-xs, 6px);
      padding-inline: 8px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font: inherit;
    }

    /* Master-Detail Workspace */
    .doc-workspace {
      display: grid;
      grid-template-columns: minmax(340px, 0.88fr) minmax(0, 1.52fr);
      gap: 16px;
      align-items: start;
      min-width: 0;
    }
    .doc-list-panel {
      padding: 14px;
      display: grid;
      gap: 12px;
      min-width: 0;
      position: sticky;
      top: 12px;
    }
    .list-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 10px;
    }
    .list-head h3 {
      margin: 0;
      font-size: 0.94rem;
      font-weight: 800;
      color: var(--smp-text);
    }
    .list-head small {
      color: var(--smp-muted);
      font-size: 0.75rem;
    }
    .count-badge {
      display: inline-grid;
      place-items: center;
      min-width: 28px;
      height: 24px;
      padding-inline: 8px;
      border-radius: 999px;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.76rem;
      font-weight: 800;
    }
    .count-badge.purchase {
      background: var(--smp-warning-soft);
      color: var(--smp-warning-deep, var(--smp-warning));
    }

    .doc-list {
      display: grid;
      gap: 8px;
      max-height: 60vh;
      overflow: auto;
      padding-inline-end: 2px;
    }
    .doc-row {
      display: grid;
      gap: 8px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      padding: 10px;
      background: var(--smp-surface);
      transition: border-color 140ms ease, background 140ms ease;
    }
    .doc-row:hover {
      border-color: var(--smp-border-strong);
      background: var(--smp-surface-soft);
    }
    .doc-row.active {
      border-color: var(--smp-primary);
      border-inline-start: 3px solid var(--smp-primary);
      background: var(--smp-primary-soft);
    }
    .doc-row.purchase-row.active {
      border-color: var(--smp-warning);
      border-inline-start-color: var(--smp-warning);
      background: var(--smp-warning-soft);
    }
    .doc-select {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      align-items: flex-start;
      border: 0;
      padding: 0;
      background: transparent;
      color: var(--smp-text);
      text-align: start;
      cursor: pointer;
      width: 100%;
    }
    .doc-select:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
      border-radius: 4px;
    }
    .doc-select-main { display: grid; gap: 2px; min-width: 0; }
    .doc-ref { font-size: 0.86rem; font-weight: 800; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
    .doc-partner { font-size: 0.8rem; color: var(--smp-text-secondary); overflow-wrap: anywhere; }
    .doc-date { font-size: 0.72rem; color: var(--smp-muted); }
    .doc-select-side { display: grid; justify-items: end; gap: 5px; flex: 0 0 auto; }
    .doc-amount { font-size: 0.86rem; font-weight: 800; white-space: nowrap; }
    .doc-row-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      flex-wrap: wrap;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
      padding-top: 8px;
    }

    .inline-lines { border-top: 1px dashed var(--smp-border); padding-top: 8px; }
    .inline-lines ul { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; }
    .inline-lines li { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; font-size: 0.8rem; }
    .inline-muted { color: var(--smp-muted); font-size: 0.76rem; margin: 0; }

    /* Right Preview Panel */
    .doc-preview-panel { display: grid; gap: 12px; min-width: 0; }
    .doc-stage { padding: 14px; display: grid; gap: 14px; min-width: 0; }
    .preview-loading, .empty-stage { padding: 24px; }
    .doc-meta-strip {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm, 8px);
      background: var(--smp-surface-soft);
      padding: 12px 14px;
    }
    .doc-meta-strip dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 148px), 1fr));
      gap: 10px 14px;
      margin: 0;
    }
    .doc-meta-strip dl > div { display: grid; gap: 2px; min-width: 0; }
    .doc-meta-strip dt { color: var(--smp-muted); font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.04em; font-weight: 700; }
    .doc-meta-strip dd { margin: 0; font-weight: 700; font-size: 0.84rem; color: var(--smp-text); overflow-wrap: anywhere; }
    .inline-link { color: var(--smp-primary); text-decoration: none; }
    .inline-link:hover { text-decoration: underline; }

    .info-note {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--smp-radius-sm, 8px);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      font-size: 0.8rem;
    }
    .info-note.warning {
      background: var(--smp-warning-soft);
      border-color: color-mix(in srgb, var(--smp-warning) 35%, transparent);
      color: var(--smp-warning-deep, var(--smp-warning));
      font-weight: 600;
    }

    .preview-toolbar { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 8px; }
    .preview-kind-label { font-size: 0.76rem; font-weight: 700; color: var(--smp-muted); text-transform: uppercase; letter-spacing: 0.04em; }

    /* Printable Paper Sheet */
    .doc-sheet {
      max-width: 760px;
      width: 100%;
      margin-inline: auto;
      padding: 26px;
      background: #ffffff;
      color: #17212b;
      border: 1px solid #d8dde3;
      border-radius: var(--smp-radius-sm, 8px);
      box-shadow: var(--smp-shadow-soft);
    }
    .doc-sheet.purchase-sheet {
      border-top: 4px solid #d97706;
    }
    .sheet-header {
      text-align: center;
      padding-bottom: 16px;
      border-bottom: 1px dashed #9aa5b1;
    }
    .sheet-brand { font-size: 1.12rem; font-weight: 800; }
    .sheet-kicker {
      display: inline-block;
      margin-bottom: 4px;
      font-size: 0.7rem;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #92400e;
    }
    .sheet-header h2 { margin: 4px 0; font-size: 1.22rem; }
    .sheet-header p { margin: 2px 0; color: #586574; font-size: 0.85rem; }
    .sheet-ref-big { font-size: 0.96rem; font-weight: 800; color: #17212b; }

    .sheet-identifiers {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 18px;
      padding: 14px 0;
      margin: 0;
      border-bottom: 1px dashed #9aa5b1;
    }
    .sheet-identifiers dt { font-size: 0.72rem; color: #586574; text-transform: uppercase; letter-spacing: 0.04em; }
    .sheet-identifiers dd { margin: 2px 0 0; font-weight: 700; overflow-wrap: anywhere; }

    .sheet-lines { display: grid; margin-top: 12px; }
    .sheet-line {
      display: grid;
      grid-template-columns: minmax(0, 1.6fr) minmax(80px, 0.6fr) minmax(96px, 0.7fr) minmax(96px, 0.75fr);
      gap: 10px;
      padding: 8px 0;
      border-bottom: 1px solid #e2e7ec;
      align-items: start;
      font-size: 0.86rem;
    }
    .sheet-line > :not(:first-child) { text-align: end; }
    .sheet-line small { display: block; color: #586574; font-size: 0.72rem; }
    .sheet-line-head {
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      color: #586574;
      border-bottom: 1px solid #98a3ad;
    }
    .sheet-empty-lines { margin: 12px 0 4px; color: #64748b; font-size: 0.82rem; font-style: italic; }

    .sheet-totals {
      display: grid;
      gap: 7px;
      max-width: 340px;
      margin-top: 16px;
      margin-inline-start: auto;
      font-size: 0.9rem;
    }
    .sheet-totals > div { display: flex; justify-content: space-between; gap: 14px; }
    .sheet-total { padding-top: 8px; border-top: 1px solid #17212b; font-size: 1.02rem; }
    .sheet-footer {
      margin-top: 22px;
      padding-top: 12px;
      border-top: 1px dashed #9aa5b1;
      text-align: center;
      font-weight: 700;
      font-size: 0.85rem;
    }

    .status-feedback {
      margin: 0;
      padding: 10px 12px;
      border-radius: var(--smp-radius-sm, 8px);
      font-weight: 700;
      font-size: 0.82rem;
    }
    .status-feedback.success {
      background: var(--smp-success-soft);
      border: 1px solid var(--smp-success);
      color: var(--smp-success-deep, var(--smp-success));
    }
    .tabular { font-variant-numeric: tabular-nums; }

    :host-context(html[dir="rtl"]) .doc-select-side { justify-items: start; }

    @media (max-width: 1180px) {
      .doc-workspace { grid-template-columns: 1fr; }
      .doc-list-panel { position: static; }
      .doc-sheet { max-width: none; }
    }
    @media (max-width: 640px) {
      .doc-tabs { width: 100%; }
      .doc-tab { flex: 1 1 auto; justify-content: center; }
      .doc-sheet { padding: 16px 12px; }
      .sheet-identifiers { grid-template-columns: 1fr; }
      .sheet-line { grid-template-columns: minmax(0, 1fr) auto; gap: 4px 10px; }
      .doc-select { flex-direction: column; }
      .doc-select-side { justify-items: start; }
    }
    @media print {
      .no-print { display: none !important; }
      .doc-workspace { display: block; }
      .doc-stage { border: 0; box-shadow: none; padding: 0; }
      .doc-sheet { box-shadow: none; border: 0; max-width: none; padding: 0; }
    }
  `],
})
export class DocumentsReceiptsPage implements OnInit {
  private readonly authSession = inject(AuthSessionService);
  private readonly repository = inject(InvoiceRepository);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly currency = inject(CurrencyService);
  private readonly printerService = inject(ThermalPrinterService);
  private readonly printerConfig = inject(ThermalPrinterConfigService);
  private readonly documents = inject(InvoiceDocumentStore);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly pageSize = 10;
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  readonly activeTab = signal<DocumentCategoryTab>('sales');
  readonly salesScope = signal<SalesScopeFilter>('paid');
  readonly printFormat = signal<DocumentPrintFormat>('a4');
  readonly paperWidthMm = signal<58 | 80>(80);

  // Sales list state
  readonly salesInvoices = signal<InvoiceSummary[]>([]);
  readonly salesPage = signal(0);
  readonly salesTotalPages = signal(0);
  readonly salesTotalElements = signal(0);
  readonly salesLoading = signal(false);
  readonly salesError = signal<string | null>(null);
  readonly salesSearch = signal('');

  // Purchases list state
  readonly purchaseInvoices = signal<InvoiceSummary[]>([]);
  readonly purchasesPage = signal(0);
  readonly purchasesTotalPages = signal(0);
  readonly purchasesTotalElements = signal(0);
  readonly purchasesLoading = signal(false);
  readonly purchasesError = signal<string | null>(null);
  readonly purchasesSearch = signal('');

  // Selection & inline disclosure
  readonly selectedSale = signal<InvoiceDetailResponse | null>(null);
  readonly selectedPurchase = signal<InvoiceDetailResponse | null>(null);
  readonly expandedSaleId = signal<string | null>(null);
  readonly expandedSaleDetail = signal<InvoiceDetailResponse | null>(null);
  readonly loadingExpandedId = signal<string | null>(null);

  // Preview & action flags
  readonly loadingDetail = signal(false);
  readonly loadingDocumentPreview = signal(false);
  readonly printing = signal(false);
  readonly downloading = signal(false);
  readonly previewKind = signal<'a4' | 'thermal' | null>(null);
  readonly pdfPreviewResource = signal<SafeResourceUrl | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  private pdfPreviewObjectUrl: string | null = null;
  private salesSearchTimer?: ReturnType<typeof setTimeout>;
  private purchasesSearchTimer?: ReturnType<typeof setTimeout>;

  readonly trackByIndex = (i: number) => i;
  readonly trackBySummary = (_: number, item: InvoiceSummary) => item.id;

  readonly formatFilterOptions = computed(() => [
    { value: 'a4', label: this.translate.instant('documents_center.format_a4') },
    { value: 'thermal', label: this.translate.instant('documents_center.format_thermal') },
  ]);

  constructor() {
    this.translate.onLangChange.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.cdr.markForCheck());
  }

  ngOnInit(): void {
    this.paperWidthMm.set(this.printerConfig.getConfig().paperWidthMm === 58 ? 58 : 80);
    const initialTab = this.route.snapshot.queryParamMap.get('tab');
    if (initialTab === 'purchases' && this.isAdmin()) {
      this.activeTab.set('purchases');
    }

    this.loadSalesPage(0);
    if (this.isAdmin()) {
      this.loadPurchasesPage(0);
    }

    const invoiceId = this.route.snapshot.paramMap.get('invoiceId');
    if (invoiceId) {
      this.loadInvoiceById(invoiceId);
    }

    this.destroyRef.onDestroy(() => {
      if (this.salesSearchTimer) clearTimeout(this.salesSearchTimer);
      if (this.purchasesSearchTimer) clearTimeout(this.purchasesSearchTimer);
      this.clearPdfPreview();
    });
  }

  switchTab(tab: DocumentCategoryTab): void {
    if (tab === 'purchases' && !this.isAdmin()) return;
    if (this.activeTab() === tab) return;
    this.activeTab.set(tab);
    this.error.set(null);
    this.message.set(null);
    this.clearPdfPreview();
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  setSalesScope(scope: SalesScopeFilter): void {
    if (!this.isAdmin() && scope === 'all') return;
    if (this.salesScope() === scope) return;
    this.salesScope.set(scope);
    this.loadSalesPage(0);
  }

  setFormatFromBar(value: string): void {
    const next: DocumentPrintFormat = value === 'thermal' ? 'thermal' : 'a4';
    if (this.printFormat() === next) return;
    this.printFormat.set(next);
    this.clearPdfPreview();
  }

  setPaperWidth(value: number): void {
    this.paperWidthMm.set(Number(value) === 58 ? 58 : 80);
    if (this.previewKind() === 'thermal') this.clearPdfPreview();
  }

  onSalesSearch(term: string): void {
    this.salesSearch.set(term);
    if (this.salesSearchTimer) clearTimeout(this.salesSearchTimer);
    this.salesSearchTimer = setTimeout(() => this.loadSalesPage(0), 250);
  }

  onPurchasesSearch(term: string): void {
    this.purchasesSearch.set(term);
    if (this.purchasesSearchTimer) clearTimeout(this.purchasesSearchTimer);
    this.purchasesSearchTimer = setTimeout(() => this.loadPurchasesPage(0), 250);
  }

  loadSalesPage(page: number): void {
    this.salesLoading.set(true);
    this.salesError.set(null);
    this.expandedSaleId.set(null);
    this.expandedSaleDetail.set(null);
    this.loadingExpandedId.set(null);
    this.clearPdfPreview();

    const bounded = Math.max(0, page);
    const effectiveScope: SalesScopeFilter = this.isAdmin() ? this.salesScope() : 'paid';
    const query: InvoiceListQuery = {
      page: bounded,
      pageSize: this.pageSize,
      type: 'VENTE',
      ...(effectiveScope === 'paid' ? { status: 'PAYEE' } : {}),
      search: this.salesSearch().trim() || undefined,
      sort: 'dateCreation',
      direction: 'DESC',
    };

    this.repository.listByQuery(query).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.salesLoading.set(false)),
    ).subscribe({
      next: (result) => {
        this.salesPage.set(result.page ?? bounded);
        this.salesTotalPages.set(result.totalPages ?? 0);
        this.salesTotalElements.set(result.totalElements ?? 0);
        this.salesInvoices.set(result.content ?? []);
      },
      error: () => this.salesError.set(this.translate.instant('invoices.receipts_page.load_error_title')),
    });
  }

  loadPurchasesPage(page: number): void {
    if (!this.isAdmin()) return;
    this.purchasesLoading.set(true);
    this.purchasesError.set(null);

    const bounded = Math.max(0, page);
    const query: InvoiceListQuery = {
      page: bounded,
      pageSize: this.pageSize,
      type: 'ACHAT',
      search: this.purchasesSearch().trim() || undefined,
      sort: 'dateCreation',
      direction: 'DESC',
    };

    this.repository.listByQuery(query).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.purchasesLoading.set(false)),
    ).subscribe({
      next: (result) => {
        this.purchasesPage.set(result.page ?? bounded);
        this.purchasesTotalPages.set(result.totalPages ?? 0);
        this.purchasesTotalElements.set(result.totalElements ?? 0);
        this.purchaseInvoices.set(result.content ?? []);
      },
      error: () => this.purchasesError.set(this.translate.instant('documents_center.purchases_load_error')),
    });
  }

  selectSale(summary: InvoiceSummary): void {
    if (this.salesScope() === 'paid' && !isFinalPaidSale(summary.typeFacture, summary.rawStatus)) {
      this.error.set(this.translate.instant('invoices.receipts_page.not_eligible'));
      return;
    }
    this.loadInvoiceById(summary.id);
  }

  selectPurchase(summary: InvoiceSummary): void {
    if (!this.isAdmin() || summary.typeFacture !== 'ACHAT') return;
    this.loadingDetail.set(true);
    this.error.set(null);
    this.message.set(null);
    this.selectedPurchase.set(null);
    this.repository.getById(summary.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingDetail.set(false)),
    ).subscribe({
      next: (invoice) => {
        if (invoice.type !== 'ACHAT') {
          this.error.set(this.translate.instant('documents_center.purchases_load_error'));
          return;
        }
        this.selectedPurchase.set(invoice);
      },
      error: () => this.error.set(this.translate.instant('documents_center.purchases_load_error')),
    });
  }

  private loadInvoiceById(invoiceId: string): void {
    this.loadingDetail.set(true);
    this.error.set(null);
    this.message.set(null);
    this.clearPdfPreview();
    this.selectedSale.set(null);
    this.repository.getById(invoiceId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingDetail.set(false)),
    ).subscribe({
      next: (invoice) => {
        if (invoice.type === 'ACHAT' && this.isAdmin()) {
          this.activeTab.set('purchases');
          this.selectedPurchase.set(invoice);
          return;
        }
        if (!this.isAdmin() && !isFinalPaidSale(invoice.type, invoice.statut)) {
          this.error.set(this.translate.instant('invoices.receipts_page.not_eligible'));
          return;
        }
        this.activeTab.set('sales');
        this.selectedSale.set(invoice);
      },
      error: () => this.error.set(this.translate.instant('invoices.print_page.err_load_detail_failed')),
    });
  }

  toggleSaleLines(summary: InvoiceSummary): void {
    if (this.expandedSaleId() === summary.id) {
      this.expandedSaleId.set(null);
      this.expandedSaleDetail.set(null);
      this.loadingExpandedId.set(null);
      return;
    }
    this.expandedSaleId.set(summary.id);
    this.expandedSaleDetail.set(null);
    this.loadingExpandedId.set(summary.id);
    this.repository.getById(summary.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (invoice) => {
        if (this.expandedSaleId() !== summary.id) return;
        this.loadingExpandedId.set(null);
        this.expandedSaleDetail.set(invoice);
      },
      error: () => {
        if (this.expandedSaleId() !== summary.id) return;
        this.loadingExpandedId.set(null);
        this.error.set(this.translate.instant('invoices.receipts_page.preview_error'));
      },
    });
  }

  openSaleDetail(summary: InvoiceSummary): void {
    void this.router.navigate(['/app/invoices/sale', summary.id]);
  }

  canDownloadReceipt(invoice: InvoiceDetailResponse): boolean {
    return isFinalPaidSale(invoice.type, invoice.statut);
  }

  canReturn(invoice: InvoiceDetailResponse): boolean {
    return invoice.type === 'VENTE' && canReturnInvoiceByRawStatus(invoice.statut);
  }

  canDirectPrint(): boolean {
    return !!window.electronAPI?.printEscPosTicket && !!this.printerConfig.getConfig().host.trim();
  }

  documentBusy(): boolean {
    return this.loadingDocumentPreview() || this.downloading() || this.printing();
  }

  receiptActionHint(invoice: InvoiceDetailResponse): string {
    if (!this.canDownloadReceipt(invoice)) {
      return this.translate.instant('invoices.print_page.receipt_paid_only');
    }
    if (this.printFormat() === 'thermal') {
      return this.translate.instant('invoices.receipts_page.thermal_no_printer');
    }
    return this.translate.instant('invoices.print_page.receipt_available');
  }

  previewDocument(invoice: InvoiceDetailResponse, kind: 'a4' | 'thermal'): void {
    if (!this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    this.loadingDocumentPreview.set(true);
    this.error.set(null);
    this.message.set(null);
    const request = kind === 'thermal'
      ? this.documents.exportThermalPdf(invoice.id, this.paperWidthMm())
      : this.documents.exportA4(invoice.id, this.translate.instant('invoices.print_page.pdf_desc'));
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingDocumentPreview.set(false)),
    ).subscribe({
      next: (blob) => this.setPdfPreview(blob, kind),
      error: () => this.error.set(this.translate.instant(kind === 'thermal' ? 'invoices.print_page.err_thermal_pdf' : 'invoices.receipts_page.preview_error')),
    });
  }

  downloadA4Pdf(invoice: InvoiceDetailResponse): void {
    if (!this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    this.downloading.set(true);
    this.error.set(null);
    this.message.set(null);
    this.documents.exportA4(invoice.id, this.translate.instant('invoices.print_page.pdf_desc')).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      next: (blob) => this.documents.download(blob, `recu-${this.fileReference(invoice)}.pdf`),
      error: () => this.error.set(this.translate.instant('invoices.receipts_page.download_error')),
    });
  }

  printSaleA4(invoice: InvoiceDetailResponse): void {
    if (this.documentBusy()) return;
    if (!this.canDownloadReceipt(invoice)) {
      this.printBrowserSheet();
      return;
    }
    this.printing.set(true);
    this.error.set(null);
    this.message.set(null);
    this.documents.exportA4(invoice.id, this.translate.instant('invoices.print_page.pdf_desc')).pipe(
      switchMap((blob) => from(this.documents.printPdf(blob)).pipe(
        catchError(() => {
          this.error.set(this.translate.instant('invoices.print_page.err_browser_print'));
          return EMPTY;
        }),
      )),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.printing.set(false)),
    ).subscribe({
      next: () => this.message.set(this.translate.instant('invoices.receipts_page.print_opened')),
      error: () => this.error.set(this.translate.instant('invoices.receipts_page.print_error')),
    });
  }

  downloadThermalPdf(invoice: InvoiceDetailResponse): void {
    if (!this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    this.downloading.set(true);
    this.error.set(null);
    this.message.set(null);
    this.documents.exportThermalPdf(invoice.id, this.paperWidthMm()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      next: (blob) => this.documents.download(blob, `recu-${this.fileReference(invoice)}-${this.paperWidthMm()}mm.pdf`),
      error: () => this.error.set(this.translate.instant('invoices.print_page.err_thermal_pdf')),
    });
  }

  downloadEscPos(invoice: InvoiceDetailResponse): void {
    if (!this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    this.downloading.set(true);
    this.error.set(null);
    this.message.set(null);
    this.documents.exportEscPos(invoice.id, this.paperWidthMm()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      next: (blob) => this.documents.download(blob, `recu-${this.fileReference(invoice)}-${this.paperWidthMm()}mm.escpos`),
      error: (err) => {
        if (err?.error instanceof Blob) {
          void err.error.text().then((txt: string) => {
            try {
              const parsed = JSON.parse(txt);
              this.error.set(parsed?.message || this.translate.instant('invoices.print_page.err_escpos_generation'));
            } catch {
              this.error.set(this.translate.instant('invoices.print_page.err_escpos_generation'));
            }
          });
        } else {
          this.error.set(err?.error?.message || this.translate.instant('invoices.print_page.err_escpos_generation'));
        }
      },
    });
  }

  printThermalPdf(invoice: InvoiceDetailResponse): void {
    if (!this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    this.printing.set(true);
    this.error.set(null);
    this.message.set(null);
    this.documents.exportThermalPdf(invoice.id, this.paperWidthMm()).pipe(
      switchMap((blob) => from(this.documents.printPdf(blob)).pipe(
        catchError(() => {
          this.error.set(this.translate.instant('invoices.print_page.err_browser_print'));
          return EMPTY;
        }),
      )),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.printing.set(false)),
    ).subscribe({
      next: () => this.message.set(this.translate.instant('invoices.print_page.browser_print_opened')),
      error: () => this.error.set(this.translate.instant('invoices.print_page.err_thermal_pdf')),
    });
  }

  printThermalTicket(invoice: InvoiceDetailResponse): void {
    if (!this.isAdmin() || !this.canDownloadReceipt(invoice) || this.documentBusy()) return;
    if (!this.canDirectPrint()) {
      this.error.set(this.translate.instant('invoices.print_page.direct_print_unavailable'));
      return;
    }
    const config = {
      ...DEFAULT_THERMAL_PRINTER_CONFIG,
      ...this.printerConfig.getConfig(),
      paperWidthMm: this.paperWidthMm(),
    };
    this.printing.set(true);
    this.error.set(null);
    this.message.set(null);
    this.printerService.printTicket(invoice.id, config).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.printing.set(false)),
    ).subscribe({
      next: (result) => {
        if (result.success) this.message.set(this.translate.instant('invoices.print_page.print_sent'));
        else this.error.set(result.error || this.translate.instant('invoices.print_page.err_print_failed'));
      },
      error: () => this.error.set(this.translate.instant('invoices.print_page.err_print_failed')),
    });
  }

  printBrowserSheet(): void {
    window.print();
  }

  statusTone(raw?: string | null): StatusTone {
    if (raw === 'PAYEE' || raw === 'VALIDEE') return 'success';
    if (raw === 'ANNULEE') return 'danger';
    if (raw === 'PARTIELLEMENT_PAYEE' || raw === 'PARTIELLE') return 'warning';
    return 'secondary';
  }

  lineLabel(line: InvoiceLine): string {
    return line.nomProduit || line.designation || line.produitId || this.translate.instant('invoices.receipts_page.unknown_item');
  }

  lineTotalTtc(line: InvoiceLine): number | null {
    return line.totalTTC ?? null;
  }

  linePriceBasis(line: InvoiceLine): string {
    if (line.prixTtcSaisi === true || line.taxIncludedInPrice === true) return 'invoices.receipts_page.price_basis_ttc';
    if (line.prixTtcSaisi === false || line.taxIncludedInPrice === false) return 'invoices.receipts_page.price_basis_ht';
    return 'invoices.receipts_page.price_basis_unknown';
  }

  money(value?: number | null): string {
    return this.currency.format(value ?? 0);
  }

  number(value?: number): string {
    return new Intl.NumberFormat(this.currency.locale(), { maximumFractionDigits: 3 }).format(Number(value ?? 0));
  }

  clearPdfPreview(): void {
    this.documents.releasePdfPreview(this.pdfPreviewObjectUrl);
    this.pdfPreviewObjectUrl = null;
    this.pdfPreviewResource.set(null);
    this.previewKind.set(null);
  }

  private setPdfPreview(blob: Blob, kind: 'a4' | 'thermal'): void {
    this.clearPdfPreview();
    const preview = this.documents.createPdfPreview(blob);
    this.pdfPreviewObjectUrl = preview.objectUrl;
    this.pdfPreviewResource.set(preview.resourceUrl);
    this.previewKind.set(kind);
  }

  private fileReference(invoice: InvoiceDetailResponse): string {
    return (invoice.numeroFacture || invoice.id).replace(/[^\w.-]+/g, '_');
  }
}
