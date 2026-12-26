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
import { SmpEnumPipe } from '../../../shared/pipes/smp-enum.pipe';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { SmpPaginationComponent } from '../../../shared/ui/smp-pagination.component';
import { StatusBadgeComponent, StatusTone } from '../../../shared/ui/status-badge.component';
import { InvoicePdfPreviewComponent } from '../components/invoice-pdf-preview.component';
import { InvoiceRepository } from '../data/invoice.repository';
import { InvoiceListQuery } from '../models/invoice-list-query.model';
import { InvoiceDetailResponse, InvoiceLine, InvoiceSummary } from '../models/invoice.model';
import { InvoiceDocumentStore } from '../stores/invoice-document.store';
import { isFinalPaidSale } from '../utils/receipt-eligibility.util';

export type DocumentCategoryTab = 'sales' | 'purchases';
export type DocumentPrintFormat = 'a4' | 'thermal80' | 'thermal58';
export type DocumentPeriodFilter = 'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM';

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
    SmpButtonComponent,
    SmpIconComponent,
    SmpPaginationComponent,
    StatusBadgeComponent,
    EmptyStateComponent,
    ErrorStateComponent,
    SkeletonListComponent,
    InvoicePdfPreviewComponent,
  ],
  template: `
    <div class="doc-hub">
      <!-- Compact Header -->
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
        <a smpButton variant="secondary" size="sm" *ngIf="isAdmin()" routerLink="/app/settings/printers">
          <smp-icon name="printer" size="xs" />
          {{ 'documents_center.printer_settings_btn' | translate }}
        </a>
        <button
          smpButton
          variant="secondary"
          size="sm"
          type="button"
          [loading]="activeLoading()"
          (click)="refreshActive()"
        >
          {{ 'invoices.print_page.refresh_btn' | translate }}
        </button>
      </app-page-header>

      <!-- Category Tabs (separate business models) -->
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
          <div class="tab-copy">
            <strong>{{ 'documents_center.tab_sales' | translate }}</strong>
            <small>{{ 'documents_center.tab_sales_sub' | translate }}</small>
          </div>
          <span class="tab-count tabular">{{ salesTotalElements() }}</span>
        </button>

        <button
          *ngIf="isAdmin()"
          type="button"
          role="tab"
          class="doc-tab purchase-tab"
          [class.active]="activeTab() === 'purchases'"
          [attr.aria-selected]="activeTab() === 'purchases'"
          (click)="switchTab('purchases')"
        >
          <smp-icon name="building-2" size="xs" />
          <div class="tab-copy">
            <strong>{{ 'documents_center.tab_purchases' | translate }}</strong>
            <small>{{ 'documents_center.tab_purchases_sub' | translate }}</small>
          </div>
          <span class="tab-count tabular">{{ purchasesTotalElements() }}</span>
        </button>
      </nav>

      <!-- Unified Compact Filter Bar -->
      <section class="smp-card filter-bar no-print" [attr.aria-label]="'pos_management.session_audit.filter_pill' | translate">
        <div class="filter-row">
          <div class="search-wrap">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
              <circle cx="11" cy="11" r="7"></circle>
              <path d="M20 20l-3.5-3.5"></path>
            </svg>
            <input
              type="search"
              [ngModel]="activeTab() === 'sales' ? salesSearch() : purchasesSearch()"
              (ngModelChange)="activeTab() === 'sales' ? onSalesSearch($event) : onPurchasesSearch($event)"
              [placeholder]="(activeTab() === 'sales' ? 'documents_center.sales_search_placeholder' : 'documents_center.purchases_search_placeholder') | translate"
              [attr.aria-label]="'documents_center.search_aria' | translate"
            />
          </div>

          <select
            class="ctrl"
            [ngModel]="periodFilter()"
            (ngModelChange)="onPeriodChange($event)"
            [attr.aria-label]="'documents_center.filter_period' | translate"
          >
            <option value="ALL">{{ 'pos_management.session_audit.period_all_dates' | translate }}</option>
            <option value="TODAY">{{ 'pos_management.session_audit.period_today' | translate }}</option>
            <option value="WEEK">{{ 'pos_management.session_audit.period_week' | translate }}</option>
            <option value="MONTH">{{ 'pos_management.session_audit.period_month' | translate }}</option>
            <option value="CUSTOM">{{ 'pos_management.session_audit.period_custom' | translate }}</option>
          </select>

          <select
            *ngIf="isAdmin()"
            class="ctrl"
            [ngModel]="activeTab() === 'sales' ? salesStatus() : purchasesStatus()"
            (ngModelChange)="activeTab() === 'sales' ? onSalesStatusChange($event) : onPurchasesStatusChange($event)"
            [attr.aria-label]="'documents_center.filter_status' | translate"
          >
            <option value="">{{ 'documents_center.status_all' | translate }}</option>
            <option value="PAYEE">{{ 'PAYEE' | smpEnum:'invoice_status' }}</option>
            <option value="VALIDEE">{{ 'VALIDEE' | smpEnum:'invoice_status' }}</option>
            <option value="PARTIELLEMENT_PAYEE">{{ 'PARTIELLEMENT_PAYEE' | smpEnum:'invoice_status' }}</option>
            <option value="BROUILLON">{{ 'BROUILLON' | smpEnum:'invoice_status' }}</option>
            <option value="ANNULEE">{{ 'ANNULEE' | smpEnum:'invoice_status' }}</option>
          </select>

          <select
            *ngIf="activeTab() === 'sales'"
            class="ctrl"
            [ngModel]="printFormat()"
            (ngModelChange)="setPrintFormat($event)"
            [attr.aria-label]="'documents_center.filter_print_mode' | translate"
          >
            <option value="a4">{{ 'documents_center.format_a4' | translate }}</option>
            <option value="thermal80">{{ 'documents_center.format_thermal_80' | translate }}</option>
            <option value="thermal58">{{ 'documents_center.format_thermal_58' | translate }}</option>
          </select>

          <button
            *ngIf="hasActiveFilters()"
            smpButton
            variant="secondary"
            size="sm"
            type="button"
            (click)="resetFilters()"
          >
            {{ 'pos_management.session_audit.reset_btn' | translate }}
          </button>
        </div>

        <div class="custom-dates" *ngIf="periodFilter() === 'CUSTOM'">
          <label>
            <span>{{ 'pos_management.session_audit.date_from' | translate }}</span>
            <input type="date" class="ctrl" [ngModel]="dateFrom()" (ngModelChange)="dateFrom.set($event); reloadActive(0)" />
          </label>
          <label>
            <span>{{ 'pos_management.session_audit.date_to' | translate }}</span>
            <input type="date" class="ctrl" [ngModel]="dateTo()" (ngModelChange)="dateTo.set($event); reloadActive(0)" />
          </label>
        </div>
      </section>

      <!-- ════════════════════ MASTER-DETAIL WORKSPACE ════════════════════ -->
      <div class="doc-workspace" [class.has-selection]="!!activeSelected()">
        <!-- LEFT: Documents List -->
        <section class="smp-card list-panel no-print">
          <header class="list-head">
            <div>
              <h2>
                {{ (activeTab() === 'sales' ? 'documents_center.sales_list_title' : 'documents_center.purchases_list_title') | translate }}
              </h2>
              <small>
                {{ activeTab() === 'sales'
                  ? (isAdmin() ? ('documents_center.sales_scope_all_hint' | translate) : ('documents_center.sales_scope_paid_hint' | translate))
                  : ('documents_center.purchases_scope_hint' | translate) }}
              </small>
            </div>
            <span class="count-badge tabular" [class.purchase]="activeTab() === 'purchases'">
              {{ activeTab() === 'sales' ? salesTotalElements() : purchasesTotalElements() }}
            </span>
          </header>

          <app-skeleton-list *ngIf="activeLoading()" [rows]="6" />

          <app-error-state
            *ngIf="!activeLoading() && activeListError()"
            [title]="'invoices.receipts_page.load_error_title' | translate"
            [description]="activeListError()!"
            [retryLabel]="'error.retry_btn' | translate"
            (retry)="reloadActive(activeTab() === 'sales' ? salesPage() : purchasesPage())"
          />

          <ng-container *ngIf="!activeLoading() && !activeListError()">
            <!-- Desktop / Tablet Compact Table -->
            <div class="table-scroll" *ngIf="activeList().length; else emptyListTpl">
              <table class="doc-table">
                <thead>
                  <tr>
                    <th scope="col">{{ 'documents_center.col_ref' | translate }}</th>
                    <th scope="col">{{ (activeTab() === 'sales' ? 'documents_center.col_customer' : 'documents_center.supplier_label') | translate }}</th>
                    <th scope="col" class="col-date">{{ 'invoices.receipts_page.date' | translate }}</th>
                    <th scope="col">{{ 'documents_center.status_label' | translate }}</th>
                    <th scope="col" class="num">{{ 'documents_center.col_total' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    *ngFor="let item of activeList(); trackBy: trackBySummary"
                    class="doc-tr"
                    [class.active]="activeSelected()?.id === item.id"
                    tabindex="0"
                    (click)="selectItem(item)"
                    (keydown.enter)="selectItem(item)"
                    (keydown.space)="$event.preventDefault(); selectItem(item)"
                  >
                    <td>
                      <div class="ref-cell">
                        <strong class="tabular">{{ item.numeroFacture || item.id }}</strong>
                        <small>{{ docKindLabel(item) }}</small>
                      </div>
                    </td>
                    <td class="partner-cell">{{ item.clientOrSupplier || fallbackPartner() }}</td>
                    <td class="col-date tabular">{{ item.dateFacture ? (item.dateFacture | date: 'shortDate') : '—' }}</td>
                    <td>
                      <app-status-badge [label]="item.rawStatus | smpEnum:'invoice_status'" [tone]="statusTone(item.rawStatus)" />
                    </td>
                    <td class="num tabular amount-cell">
                      {{ (item.netAEncaisser ?? item.totalTtc) != null ? money(item.netAEncaisser ?? item.totalTtc) : 'N/D' }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Mobile Compact Cards -->
            <div class="mobile-list" *ngIf="activeList().length">
              <button
                type="button"
                class="mobile-card"
                *ngFor="let item of activeList(); trackBy: trackBySummary"
                [class.active]="activeSelected()?.id === item.id"
                (click)="selectItem(item)"
              >
                <div class="mobile-top">
                  <strong class="tabular">{{ item.numeroFacture || item.id }}</strong>
                  <app-status-badge [label]="item.rawStatus | smpEnum:'invoice_status'" [tone]="statusTone(item.rawStatus)" />
                </div>
                <div class="mobile-mid">
                  <span>{{ item.clientOrSupplier || fallbackPartner() }}</span>
                  <small>{{ docKindLabel(item) }}</small>
                </div>
                <div class="mobile-bot tabular">
                  <small>{{ item.dateFacture ? (item.dateFacture | date: 'shortDate') : '—' }}</small>
                  <strong>{{ (item.netAEncaisser ?? item.totalTtc) != null ? money(item.netAEncaisser ?? item.totalTtc) : 'N/D' }}</strong>
                </div>
              </button>
            </div>

            <ng-template #emptyListTpl>
              <app-empty-state
                [icon]="activeTab() === 'sales' ? 'DOC' : 'ACH'"
                [title]="(activeTab() === 'sales' ? 'invoices.receipts_page.empty_title' : 'documents_center.purchases_empty_title') | translate"
                [description]="(activeTab() === 'sales' ? 'invoices.receipts_page.empty_desc' : 'documents_center.purchases_empty_desc') | translate"
              />
            </ng-template>

            <app-smp-pagination
              *ngIf="activeList().length"
              [page]="activeTab() === 'sales' ? salesPage() : purchasesPage()"
              [totalPages]="activeTab() === 'sales' ? salesTotalPages() : purchasesTotalPages()"
              [totalElements]="activeTab() === 'sales' ? salesTotalElements() : purchasesTotalElements()"
              [pageSize]="pageSize()"
              [pageSizeOptions]="[10, 20, 50]"
              [showWhenSinglePage]="true"
              [loading]="activeLoading()"
              (pageChange)="reloadActive($event)"
              (pageSizeChange)="onPageSizeChange($event)"
            />
          </ng-container>
        </section>

        <!-- RIGHT: Immediate Document Preview -->
        <main class="preview-panel" [class.mobile-open]="!!activeSelected()" aria-live="polite">
          <div class="smp-card preview-loading no-print" *ngIf="loadingDetail()">
            <app-skeleton-list [rows]="5" />
          </div>

          <!-- SELECTED DOCUMENT -->
          <section class="smp-card preview-stage" *ngIf="!loadingDetail() && activeSelected() as doc">
            <!-- Single Action Bar (zero duplicated buttons) -->
            <header class="action-bar no-print">
              <div class="action-id">
                <button type="button" class="mobile-back" (click)="clearSelection()" [attr.aria-label]="'commercial.common.back_to_list' | translate">
                  ‹
                </button>
                <div>
                  <span class="action-eyebrow">{{ docHeaderKind(doc) }}</span>
                  <h2 class="tabular">{{ doc.numeroFacture || doc.id }}</h2>
                </div>
                <app-status-badge [label]="doc.statut | smpEnum:'invoice_status'" [tone]="statusTone(doc.statut)" />
              </div>

              <div class="action-buttons">
                <a
                  *ngIf="doc.type !== 'ACHAT'"
                  smpButton
                  variant="secondary"
                  size="sm"
                  [routerLink]="['/app/invoices/sale', doc.id]"
                >
                  {{ 'documents_center.action_view' | translate }}
                </a>
                <a
                  *ngIf="doc.type === 'ACHAT' && isAdmin()"
                  smpButton
                  variant="secondary"
                  size="sm"
                  routerLink="/app/stock/receiving"
                >
                  {{ 'documents_center.action_view' | translate }}
                </a>

                <button
                  smpButton
                  variant="primary"
                  size="sm"
                  type="button"
                  [loading]="printing()"
                  [disabled]="documentBusy()"
                  (click)="onPrimaryPrint(doc)"
                >
                  <smp-icon name="printer" size="xs" />
                  {{ 'documents_center.action_print' | translate }}
                </button>

                <button
                  *ngIf="doc.type !== 'ACHAT' && canDownloadReceipt(doc)"
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [loading]="downloading()"
                  [disabled]="documentBusy()"
                  (click)="onPrimaryDownload(doc)"
                >
                  <smp-icon name="download" size="xs" />
                  {{ 'documents_center.action_download_pdf' | translate }}
                </button>

                <button
                  *ngIf="doc.type !== 'ACHAT' && canDownloadReceipt(doc) && isThermal() && isAdmin() && canDirectPrint()"
                  smpButton
                  variant="secondary"
                  size="sm"
                  type="button"
                  [disabled]="documentBusy()"
                  (click)="printThermalDirect(doc)"
                >
                  {{ 'documents_center.action_direct_thermal' | translate }}
                </button>
              </div>
            </header>

            <!-- Feedback Banners -->
            <p class="notice-banner info no-print" *ngIf="doc.type === 'ACHAT'">
              <smp-icon name="info" size="xs" />
              {{ 'documents_center.purchase_pdf_not_supported_hint' | translate }}
            </p>
            <p class="notice-banner warning no-print" *ngIf="doc.type !== 'ACHAT' && !canDownloadReceipt(doc)">
              <smp-icon name="info" size="xs" />
              {{ 'invoices.print_page.receipt_paid_only' | translate }}
            </p>
            <p class="notice-banner error no-print" role="alert" *ngIf="error()">
              {{ error() }}
            </p>
            <p class="notice-banner success no-print" role="status" *ngIf="message()">
              {{ message() }}
            </p>

            <!-- Optional Server PDF Preview -->
            <section class="pdf-frame-wrap" *ngIf="pdfPreviewResource() as preview">
              <div class="pdf-frame-bar no-print">
                <span>{{ (previewKind() === 'thermal' ? 'invoices.print_page.preview_thermal_title' : 'invoices.receipts_page.preview_title') | translate }}</span>
                <button smpButton variant="secondary" size="sm" type="button" (click)="clearPdfPreview()">
                  {{ 'documents_center.back_to_sheet' | translate }}
                </button>
              </div>
              <app-invoice-pdf-preview
                [resourceUrl]="preview"
                [title]="(previewKind() === 'thermal' ? 'invoices.print_page.preview_thermal_title' : 'invoices.receipts_page.preview_title') | translate"
              />
            </section>

            <!-- Immediate Printable Document Sheet (A4 / Thermal 80mm / Thermal 58mm / Purchase A4) -->
            <div class="sheet-viewport" *ngIf="!pdfPreviewResource()">
              <article
                class="doc-sheet"
                [class.is-purchase]="doc.type === 'ACHAT'"
                [class.is-thermal]="doc.type !== 'ACHAT' && isThermal()"
                [class.w-58]="doc.type !== 'ACHAT' && printFormat() === 'thermal58'"
                [class.w-80]="doc.type !== 'ACHAT' && printFormat() === 'thermal80'"
              >
                <header class="sheet-header">
                  <span class="sheet-brand">{{ doc.vendeur?.nom || ('invoices.receipts_page.store_name' | translate) }}</span>
                  <span class="sheet-kicker" [class.purchase]="doc.type === 'ACHAT'">{{ docHeaderKind(doc) }}</span>
                  <p *ngIf="doc.type !== 'ACHAT' && doc.vendeur?.adresse">{{ doc.vendeur?.adresse }}</p>
                  <p *ngIf="doc.type !== 'ACHAT' && doc.vendeur?.telephone">{{ doc.vendeur?.telephone }}</p>
                </header>

                <dl class="sheet-meta">
                  <div>
                    <dt>{{ 'invoices.receipts_page.invoice_number' | translate }}</dt>
                    <dd class="tabular">{{ doc.numeroFacture || doc.id }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'invoices.receipts_page.date' | translate }}</dt>
                    <dd class="tabular">{{ (doc.dateEmission || doc.dateCreation) | date: 'medium' }}</dd>
                  </div>
                  <div>
                    <dt>{{ (doc.type === 'ACHAT' ? 'documents_center.supplier_label' : 'invoices.receipts_page.customer') | translate }}</dt>
                    <dd>{{ doc.type === 'ACHAT' ? (doc.fournisseur || ('documents_center.unknown_supplier' | translate)) : (doc.acheteur?.nom || ('invoices.receipts_page.walk_in' | translate)) }}</dd>
                  </div>
                  <div *ngIf="doc.agentName && doc.type !== 'ACHAT'">
                    <dt>{{ 'invoices.receipts_page.agent' | translate }}</dt>
                    <dd>{{ doc.agentName }}</dd>
                  </div>
                </dl>

                <div class="sheet-lines">
                  <div class="sheet-line head" *ngIf="!(doc.type !== 'ACHAT' && isThermal())">
                    <span>{{ 'invoices.receipts_page.item' | translate }}</span>
                    <span class="r">{{ 'invoices.receipts_page.quantity' | translate }}</span>
                    <span class="r">{{ 'invoices.receipts_page.unit_price' | translate }}</span>
                    <span class="r">{{ 'invoices.receipts_page.line_total' | translate }}</span>
                  </div>
                  <div class="sheet-line" *ngFor="let line of doc.lignes; trackBy: trackByIndex">
                    <strong class="item-name">{{ lineLabel(line) }}</strong>
                    <span class="r tabular">{{ number(line.quantite) }} {{ line.unite }}</span>
                    <span class="r tabular" *ngIf="!(doc.type !== 'ACHAT' && isThermal())">
                      {{ line.prixUnitaire != null ? money(line.prixUnitaire) : '—' }}
                    </span>
                    <span class="r tabular line-tot">
                      {{ lineTotalTtc(line) != null ? money(lineTotalTtc(line)!) : '—' }}
                    </span>
                  </div>
                  <p class="sheet-empty" *ngIf="!doc.lignes?.length">
                    {{ (doc.type === 'ACHAT' ? 'documents_center.purchase_no_lines' : 'invoices.receipts_page.no_lines') | translate }}
                  </p>
                </div>

                <div class="sheet-totals">
                  <div *ngIf="doc.type === 'ACHAT' && doc.montantHT != null">
                    <span>{{ 'documents_center.subtotal_ht' | translate }}</span>
                    <strong class="tabular">{{ money(doc.montantHT) }}</strong>
                  </div>
                  <div *ngIf="doc.type === 'ACHAT' && doc.tva != null">
                    <span>{{ 'documents_center.vat_label' | translate }}</span>
                    <strong class="tabular">{{ money(doc.tva) }}</strong>
                  </div>
                  <div *ngIf="doc.type !== 'ACHAT' && (doc.remiseGlobale ?? 0) > 0">
                    <span>{{ 'invoices.receipts_page.discount' | translate }}</span>
                    <strong class="tabular">-{{ money(doc.remiseGlobale) }}</strong>
                  </div>
                  <div class="grand-total">
                    <span>{{ (doc.type === 'ACHAT' ? 'documents_center.total_ttc' : 'invoices.receipts_page.net_total') | translate }}</span>
                    <strong class="tabular">{{ money(doc.netAEncaisser ?? doc.montantTTC) }}</strong>
                  </div>
                  <div *ngIf="doc.modePaiement">
                    <span>{{ 'invoices.receipts_page.payment_method' | translate }}</span>
                    <strong>{{ doc.modePaiement | smpEnum:'payment_mode' }}</strong>
                  </div>
                  <div>
                    <span>{{ 'invoices.receipts_page.paid' | translate }}</span>
                    <strong class="tabular">{{ money(doc.montantPaye) }}</strong>
                  </div>
                  <div>
                    <span>{{ 'invoices.receipts_page.remaining' | translate }}</span>
                    <strong class="tabular">{{ money(doc.resteAPayer) }}</strong>
                  </div>
                </div>

                <footer class="sheet-footer">
                  {{ (doc.type === 'ACHAT' ? 'documents_center.purchase_integrity_note' : 'invoices.receipts_page.thank_you') | translate }}
                </footer>
              </article>
            </div>
          </section>

          <!-- Empty Preview Placeholder -->
          <div class="smp-card empty-stage no-print" *ngIf="!loadingDetail() && !activeSelected()">
            <app-empty-state
              [icon]="activeTab() === 'sales' ? 'DOC' : 'ACH'"
              [title]="(activeTab() === 'sales' ? 'invoices.receipts_page.preview_empty_title' : 'documents_center.purchases_preview_empty_title') | translate"
              [description]="(activeTab() === 'sales' ? 'invoices.receipts_page.preview_empty_desc' : 'documents_center.purchases_preview_empty_desc') | translate"
            />
          </div>
        </main>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .doc-hub { display: grid; gap: 14px; min-width: 0; }

    /* Category Tabs */
    .doc-tabs {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      max-width: 680px;
    }
    .doc-tab {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 1px solid var(--smp-border);
      border-radius: 12px;
      background: var(--smp-surface);
      color: var(--smp-text-secondary);
      text-align: start;
      cursor: pointer;
      font: inherit;
      transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast);
    }
    .doc-tab:hover { border-color: var(--smp-border-strong); background: var(--smp-surface-soft); }
    .doc-tab.active {
      border-color: var(--smp-primary);
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
    }
    .doc-tab.purchase-tab.active {
      border-color: var(--smp-warning);
      background: var(--smp-warning-soft);
      color: var(--smp-warning-text);
    }
    .tab-copy { display: grid; gap: 1px; min-width: 0; flex: 1; }
    .tab-copy strong { font-size: 0.88rem; font-weight: 800; color: inherit; }
    .tab-copy small { font-size: 0.72rem; color: var(--smp-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .tab-count {
      min-width: 26px;
      height: 24px;
      padding-inline: 8px;
      border-radius: 99px;
      display: grid;
      place-items: center;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font-size: 0.74rem;
      font-weight: 800;
    }

    /* Filter Bar */
    .filter-bar { padding: 12px 14px; display: grid; gap: 10px; min-width: 0; }
    .filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
    .search-wrap { position: relative; display: flex; align-items: center; flex: 1 1 220px; min-width: 180px; }
    .search-wrap svg { position: absolute; inset-inline-start: 11px; color: var(--smp-muted); pointer-events: none; }
    .search-wrap input {
      width: 100%;
      height: 36px;
      padding-block: 0;
      padding-inline-start: 34px;
      padding-inline-end: 10px;
      border: 1px solid var(--smp-border);
      border-radius: 9px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.84rem;
      outline: 0;
      box-sizing: border-box;
    }
    .ctrl {
      height: 36px;
      padding-inline: 10px;
      border: 1px solid var(--smp-border);
      border-radius: 9px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      outline: 0;
      box-sizing: border-box;
    }
    .search-wrap input:focus, .ctrl:focus { border-color: var(--smp-primary); box-shadow: 0 0 0 3px var(--smp-primary-alpha); }
    .custom-dates { display: flex; flex-wrap: wrap; gap: 12px; padding-top: 8px; border-top: 1px solid var(--smp-border-soft); }
    .custom-dates label { display: grid; gap: 4px; font-size: 0.74rem; font-weight: 700; color: var(--smp-muted); }

    /* Master-Detail Workspace */
    .doc-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1.08fr) minmax(380px, 1fr);
      gap: 14px;
      align-items: start;
      min-width: 0;
    }
    .list-panel { padding: 14px 16px; display: grid; gap: 12px; min-width: 0; }
    .list-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; }
    .list-head h2 { margin: 0; font-size: 0.98rem; font-weight: 800; color: var(--smp-text); }
    .list-head small { font-size: 0.75rem; color: var(--smp-muted); }
    .count-badge {
      min-width: 28px;
      height: 24px;
      padding-inline: 8px;
      border-radius: 99px;
      display: grid;
      place-items: center;
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      font-size: 0.75rem;
      font-weight: 800;
    }
    .count-badge.purchase { background: var(--smp-warning-soft); color: var(--smp-warning-text); }

    /* Table */
    .table-scroll { overflow-x: auto; min-width: 0; }
    .doc-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 0.84rem; }
    .doc-table thead th {
      text-align: start;
      font-size: 0.72rem;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--smp-muted);
      padding: 8px 10px;
      border-bottom: 1px solid var(--smp-border);
      white-space: nowrap;
    }
    .doc-table th.num, .doc-table td.num { text-align: end; }
    .doc-tr { cursor: pointer; transition: background var(--smp-transition-fast); }
    .doc-tr td {
      padding: 10px;
      border-bottom: 1px solid var(--smp-border-soft);
      vertical-align: middle;
      color: var(--smp-text);
    }
    .doc-tr:hover td { background: var(--smp-surface-soft); }
    .doc-tr.active td { background: var(--smp-primary-soft); }
    .doc-tr:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: -2px; }
    .ref-cell { display: grid; gap: 2px; white-space: nowrap; }
    .ref-cell strong { font-size: 0.84rem; font-weight: 800; }
    .ref-cell small { font-size: 0.71rem; color: var(--smp-muted); }
    .partner-cell { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .amount-cell { font-weight: 800; white-space: nowrap; }

    /* Mobile List */
    .mobile-list { display: none; gap: 8px; }
    .mobile-card {
      width: 100%;
      border: 1px solid var(--smp-border);
      border-radius: 12px;
      background: var(--smp-surface-soft);
      padding: 12px;
      display: grid;
      gap: 6px;
      text-align: start;
      cursor: pointer;
    }
    .mobile-card.active { border-color: var(--smp-primary); background: var(--smp-primary-soft); }
    .mobile-top, .mobile-mid, .mobile-bot { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .mobile-mid { font-size: 0.78rem; color: var(--smp-text-secondary); }
    .mobile-mid small { color: var(--smp-muted); }
    .mobile-bot small { color: var(--smp-muted); font-size: 0.74rem; }
    .mobile-bot strong { font-size: 0.9rem; color: var(--smp-text); }

    /* Preview Panel */
    .preview-panel { position: sticky; top: 14px; min-width: 0; display: grid; gap: 12px; }
    .preview-stage { padding: 14px; display: grid; gap: 12px; min-width: 0; }
    .preview-loading, .empty-stage { padding: 24px; }

    .action-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--smp-border);
    }
    .action-id { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .action-eyebrow { display: block; font-size: 0.68rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: var(--smp-muted); }
    .action-id h2 { margin: 0; font-size: 1rem; font-weight: 800; color: var(--smp-text); }
    .action-buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
    .mobile-back {
      display: none;
      width: 30px;
      height: 30px;
      border: 1px solid var(--smp-border);
      border-radius: 8px;
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font-size: 1.2rem;
      cursor: pointer;
    }

    .notice-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      padding: 9px 11px;
      border-radius: 8px;
      font-size: 0.78rem;
      font-weight: 600;
    }
    .notice-banner.info { background: var(--smp-surface-soft); border: 1px solid var(--smp-border); color: var(--smp-text-secondary); }
    .notice-banner.warning { background: var(--smp-warning-soft); border: 1px solid var(--smp-warning-border); color: var(--smp-warning-text); }
    .notice-banner.error { background: var(--smp-danger-soft); border: 1px solid var(--smp-danger-border); color: var(--smp-danger); }
    .notice-banner.success { background: var(--smp-success-soft); border: 1px solid var(--smp-success-border); color: var(--smp-success-text); }

    .pdf-frame-wrap { display: grid; gap: 8px; }
    .pdf-frame-bar { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 0.78rem; font-weight: 700; color: var(--smp-muted); }

    /* Authentic Paper Sheet (always light paper regardless of app dark mode) */
    .sheet-viewport {
      padding: 16px;
      border-radius: 10px;
      background: var(--smp-surface-soft);
      border: 1px solid var(--smp-border-soft);
      overflow-x: auto;
    }
    .doc-sheet {
      width: 100%;
      max-width: 720px;
      margin-inline: auto;
      padding: 24px;
      background: #ffffff;
      color: #17212b;
      border: 1px solid #d8dde3;
      border-radius: 6px;
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.08);
      box-sizing: border-box;
    }
    .doc-sheet.is-purchase { border-top: 4px solid #d97706; }

    /* Authentic Thermal Ticket Dimensions */
    .doc-sheet.is-thermal {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 12px;
      padding: 14px 12px;
      border-style: dashed;
      border-color: #9aa5b1;
      border-radius: 2px;
    }
    .doc-sheet.is-thermal.w-80 { max-width: 302px; }
    .doc-sheet.is-thermal.w-58 { max-width: 224px; font-size: 11px; padding: 10px 8px; }

    .sheet-header { display: grid; gap: 2px; text-align: center; padding-bottom: 12px; border-bottom: 1px dashed #9aa5b1; }
    .sheet-brand { font-size: 1.08rem; font-weight: 800; letter-spacing: 0.02em; }
    .sheet-kicker { font-size: 0.7rem; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #475569; }
    .sheet-kicker.purchase { color: #b45309; }
    .sheet-header p { margin: 0; font-size: 0.78rem; color: #586574; }

    .sheet-meta {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 14px;
      padding: 12px 0;
      margin: 0;
      border-bottom: 1px dashed #9aa5b1;
      font-size: 0.8rem;
    }
    .doc-sheet.is-thermal .sheet-meta { grid-template-columns: 1fr; gap: 4px; font-size: 0.9em; }
    .sheet-meta dt { font-size: 0.68rem; color: #64748b; text-transform: uppercase; font-weight: 700; }
    .sheet-meta dd { margin: 1px 0 0; font-weight: 700; overflow-wrap: anywhere; }

    .sheet-lines { display: grid; margin-top: 10px; }
    .sheet-line {
      display: grid;
      grid-template-columns: minmax(0, 1.5fr) minmax(60px, 0.55fr) minmax(76px, 0.65fr) minmax(80px, 0.7fr);
      gap: 8px;
      padding: 7px 0;
      border-bottom: 1px solid #e2e8f0;
      font-size: 0.82rem;
      align-items: start;
      break-inside: avoid;
    }
    .doc-sheet.is-thermal .sheet-line {
      grid-template-columns: minmax(0, 1fr) auto auto;
      gap: 6px;
      font-size: 0.9em;
    }
    .sheet-line.head { font-size: 0.68rem; font-weight: 800; text-transform: uppercase; color: #64748b; border-bottom-color: #94a3b8; }
    .sheet-line .r { text-align: end; white-space: nowrap; }
    .item-name { overflow-wrap: anywhere; }
    .line-tot { font-weight: 700; }
    .sheet-empty { margin: 10px 0 4px; color: #64748b; font-size: 0.8rem; font-style: italic; }

    .sheet-totals {
      display: grid;
      gap: 5px;
      max-width: 300px;
      margin-top: 14px;
      margin-inline-start: auto;
      font-size: 0.86rem;
      break-inside: avoid;
    }
    .doc-sheet.is-thermal .sheet-totals { max-width: none; font-size: 0.94em; }
    .sheet-totals > div { display: flex; justify-content: space-between; gap: 12px; }
    .grand-total { padding-top: 7px; border-top: 1.5px solid #17212b; font-size: 1.04em; font-weight: 800; }

    .sheet-footer {
      margin-top: 16px;
      padding-top: 10px;
      border-top: 1px dashed #9aa5b1;
      text-align: center;
      font-size: 0.78rem;
      font-weight: 700;
      color: #475569;
    }

    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 1180px) {
      .doc-workspace { grid-template-columns: minmax(0, 1fr); }
      .preview-panel { position: static; }
    }
    @media (max-width: 1024px) {
      .col-date { display: none; }
    }
    @media (max-width: 768px) {
      .doc-tabs { grid-template-columns: minmax(0, 1fr); max-width: none; }
      .table-scroll { display: none; }
      .mobile-list { display: grid; }
      .mobile-back { display: grid; place-items: center; }
      .preview-panel:not(.mobile-open) { display: none; }
      .preview-panel.mobile-open {
        position: fixed;
        inset: 0;
        z-index: 100;
        background: var(--smp-bg);
        padding: 10px;
        overflow-y: auto;
      }
      .sheet-viewport { padding: 8px; }
      .doc-sheet { padding: 14px 12px; }
      .sheet-meta { grid-template-columns: 1fr; }
    }

    @media print {
      @page { margin: 10mm; }
      .no-print { display: none !important; }
      .doc-hub, .doc-workspace, .preview-panel, .preview-stage, .sheet-viewport {
        display: block !important;
        padding: 0 !important;
        margin: 0 !important;
        border: 0 !important;
        background: transparent !important;
        box-shadow: none !important;
      }
      .doc-sheet {
        box-shadow: none !important;
        border: 0 !important;
        margin: 0 auto !important;
        padding: 0 !important;
        max-width: none !important;
      }
      .doc-sheet.is-thermal.w-80 { width: 80mm !important; max-width: 80mm !important; }
      .doc-sheet.is-thermal.w-58 { width: 58mm !important; max-width: 58mm !important; }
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

  readonly pageSize = signal(10);
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  readonly activeTab = signal<DocumentCategoryTab>('sales');
  readonly periodFilter = signal<DocumentPeriodFilter>('ALL');
  readonly dateFrom = signal('');
  readonly dateTo = signal('');
  readonly printFormat = signal<DocumentPrintFormat>('a4');

  // Sales state
  readonly salesInvoices = signal<InvoiceSummary[]>([]);
  readonly salesPage = signal(0);
  readonly salesTotalPages = signal(0);
  readonly salesTotalElements = signal(0);
  readonly salesLoading = signal(false);
  readonly salesError = signal<string | null>(null);
  readonly salesSearch = signal('');
  readonly salesStatus = signal('');

  // Purchases state (ADMIN only)
  readonly purchaseInvoices = signal<InvoiceSummary[]>([]);
  readonly purchasesPage = signal(0);
  readonly purchasesTotalPages = signal(0);
  readonly purchasesTotalElements = signal(0);
  readonly purchasesLoading = signal(false);
  readonly purchasesError = signal<string | null>(null);
  readonly purchasesSearch = signal('');
  readonly purchasesStatus = signal('');

  // Selection & Preview state
  readonly selectedSale = signal<InvoiceDetailResponse | null>(null);
  readonly selectedPurchase = signal<InvoiceDetailResponse | null>(null);
  readonly loadingDetail = signal(false);
  readonly printing = signal(false);
  readonly downloading = signal(false);
  readonly previewKind = signal<'a4' | 'thermal' | null>(null);
  readonly pdfPreviewResource = signal<SafeResourceUrl | null>(null);
  readonly error = signal<string | null>(null);
  readonly message = signal<string | null>(null);

  private pdfPreviewObjectUrl: string | null = null;
  private salesSearchTimer?: ReturnType<typeof setTimeout>;
  private purchasesSearchTimer?: ReturnType<typeof setTimeout>;
  private activeDetailRequestId: string | null = null;

  readonly trackByIndex = (i: number) => i;
  readonly trackBySummary = (_: number, item: InvoiceSummary) => item.id;

  readonly activeList = computed(() =>
    this.activeTab() === 'sales' ? this.salesInvoices() : this.purchaseInvoices(),
  );
  readonly activeLoading = computed(() =>
    this.activeTab() === 'sales' ? this.salesLoading() : this.purchasesLoading(),
  );
  readonly activeListError = computed(() =>
    this.activeTab() === 'sales' ? this.salesError() : this.purchasesError(),
  );
  readonly activeSelected = computed(() =>
    this.activeTab() === 'sales' ? this.selectedSale() : this.selectedPurchase(),
  );
  readonly isThermal = computed(() => this.printFormat() !== 'a4');
  readonly paperWidthMm = computed<58 | 80>(() => (this.printFormat() === 'thermal58' ? 58 : 80));

  constructor() {
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cdr.markForCheck());
  }

  ngOnInit(): void {
    const cfgWidth = this.printerConfig.getConfig().paperWidthMm;
    if (cfgWidth === 58) this.printFormat.set('a4');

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

  setPrintFormat(fmt: DocumentPrintFormat): void {
    this.printFormat.set(fmt);
    this.clearPdfPreview();
    this.error.set(null);
    this.message.set(null);
  }

  onPeriodChange(next: DocumentPeriodFilter): void {
    this.periodFilter.set(next);
    if (next !== 'CUSTOM') {
      this.dateFrom.set('');
      this.dateTo.set('');
      this.reloadActive(0);
    }
  }

  onSalesStatusChange(status: string): void {
    this.salesStatus.set(status);
    this.loadSalesPage(0);
  }

  onPurchasesStatusChange(status: string): void {
    this.purchasesStatus.set(status);
    this.loadPurchasesPage(0);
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

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.reloadActive(0);
  }

  hasActiveFilters(): boolean {
    const search = this.activeTab() === 'sales' ? this.salesSearch() : this.purchasesSearch();
    const status = this.activeTab() === 'sales' ? this.salesStatus() : this.purchasesStatus();
    return Boolean(search.trim() || status || this.periodFilter() !== 'ALL' || this.dateFrom() || this.dateTo());
  }

  resetFilters(): void {
    this.periodFilter.set('ALL');
    this.dateFrom.set('');
    this.dateTo.set('');
    if (this.activeTab() === 'sales') {
      this.salesSearch.set('');
      this.salesStatus.set('');
      this.loadSalesPage(0);
    } else {
      this.purchasesSearch.set('');
      this.purchasesStatus.set('');
      this.loadPurchasesPage(0);
    }
  }

  refreshActive(): void {
    this.reloadActive(this.activeTab() === 'sales' ? this.salesPage() : this.purchasesPage());
  }

  reloadActive(page: number): void {
    if (this.activeTab() === 'sales') {
      this.loadSalesPage(page);
    } else if (this.isAdmin()) {
      this.loadPurchasesPage(page);
    }
  }

  loadSalesPage(page: number): void {
    this.salesLoading.set(true);
    this.salesError.set(null);
    const bounded = Math.max(0, page);
    const range = this.computeDateRange();
    const status = this.isAdmin() ? (this.salesStatus() || undefined) : 'PAYEE';
    const query: InvoiceListQuery = {
      page: bounded,
      pageSize: this.pageSize(),
      type: 'VENTE',
      status,
      search: this.salesSearch().trim() || undefined,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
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
    const range = this.computeDateRange();
    const query: InvoiceListQuery = {
      page: bounded,
      pageSize: this.pageSize(),
      type: 'ACHAT',
      status: this.purchasesStatus() || undefined,
      search: this.purchasesSearch().trim() || undefined,
      dateFrom: range.dateFrom,
      dateTo: range.dateTo,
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

  selectItem(summary: InvoiceSummary): void {
    if (summary.typeFacture === 'ACHAT' && !this.isAdmin()) return;
    if (!this.isAdmin() && !isFinalPaidSale(summary.typeFacture, summary.rawStatus)) {
      this.error.set(this.translate.instant('invoices.receipts_page.not_eligible'));
      return;
    }
    this.loadInvoiceById(summary.id);
  }

  clearSelection(): void {
    this.activeDetailRequestId = null;
    this.clearPdfPreview();
    if (this.activeTab() === 'sales') this.selectedSale.set(null);
    else this.selectedPurchase.set(null);
    this.error.set(null);
    this.message.set(null);
  }

  private loadInvoiceById(invoiceId: string): void {
    this.activeDetailRequestId = invoiceId;
    this.loadingDetail.set(true);
    this.error.set(null);
    this.message.set(null);
    this.clearPdfPreview();

    this.repository.getById(invoiceId).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        if (this.activeDetailRequestId === invoiceId) {
          this.loadingDetail.set(false);
        }
      }),
    ).subscribe({
      next: (invoice) => {
        if (this.activeDetailRequestId !== invoiceId) return;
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
      error: () => {
        if (this.activeDetailRequestId === invoiceId) {
          this.error.set(this.translate.instant('invoices.print_page.err_load_detail_failed'));
        }
      },
    });
  }

  canDownloadReceipt(invoice: InvoiceDetailResponse): boolean {
    return isFinalPaidSale(invoice.type, invoice.statut);
  }

  canDirectPrint(): boolean {
    return !!window.electronAPI?.printEscPosTicket && !!this.printerConfig.getConfig().host.trim();
  }

  documentBusy(): boolean {
    return this.printing() || this.downloading();
  }

  onPrimaryPrint(doc: InvoiceDetailResponse): void {
    if (this.documentBusy()) return;
    this.error.set(null);
    this.message.set(null);

    // Purchase invoices and unpaid sales always print cleanly using the calibrated browser sheet.
    if (doc.type === 'ACHAT' || !this.canDownloadReceipt(doc)) {
      this.clearPdfPreview();
      setTimeout(() => window.print(), 0);
      return;
    }

    this.printing.set(true);
    const req$ = this.isThermal()
      ? this.documents.exportThermalPdf(doc.id, this.paperWidthMm())
      : this.documents.exportA4(doc.id, this.translate.instant('invoices.print_page.pdf_desc'));

    req$.pipe(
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
      error: () => {
        // Honest fallback: never pretend server PDF succeeded — print the real HTML sheet.
        this.message.set(this.translate.instant('documents_center.pdf_unavailable_browser_print'));
        this.clearPdfPreview();
        setTimeout(() => window.print(), 0);
      },
    });
  }

  onPrimaryDownload(doc: InvoiceDetailResponse): void {
    if (!this.canDownloadReceipt(doc) || this.documentBusy()) return;
    this.downloading.set(true);
    this.error.set(null);
    this.message.set(null);

    const thermal = this.isThermal();
    const width = this.paperWidthMm();
    const req$ = thermal
      ? this.documents.exportThermalPdf(doc.id, width)
      : this.documents.exportA4(doc.id, this.translate.instant('invoices.print_page.pdf_desc'));

    const filename = thermal
      ? `recu-${this.fileReference(doc)}-${width}mm.pdf`
      : `recu-${this.fileReference(doc)}.pdf`;

    req$.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.downloading.set(false)),
    ).subscribe({
      next: (blob) => this.documents.download(blob, filename),
      error: (err) => {
        this.handleBlobError(err, thermal ? 'invoices.print_page.err_thermal_pdf' : 'invoices.receipts_page.download_error');
      },
    });
  }

  printThermalDirect(doc: InvoiceDetailResponse): void {
    if (!this.isAdmin() || !this.canDownloadReceipt(doc) || !this.canDirectPrint() || this.documentBusy()) return;
    const config = {
      ...DEFAULT_THERMAL_PRINTER_CONFIG,
      ...this.printerConfig.getConfig(),
      paperWidthMm: this.paperWidthMm(),
    };
    this.printing.set(true);
    this.error.set(null);
    this.message.set(null);
    this.printerService.printTicket(doc.id, config).pipe(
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

  docKindLabel(item: InvoiceSummary): string {
    if (item.typeFacture === 'ACHAT') return this.translate.instant('documents_center.purchase_invoice_label');
    if (isFinalPaidSale(item.typeFacture, item.rawStatus)) return this.translate.instant('documents_center.kind_sale_receipt');
    return this.translate.instant('documents_center.sale_invoice_label');
  }

  docHeaderKind(doc: InvoiceDetailResponse): string {
    if (doc.type === 'ACHAT') return this.translate.instant('documents_center.purchase_kicker');
    if (this.canDownloadReceipt(doc)) return this.translate.instant('invoices.receipts_page.receipt_title');
    return this.translate.instant('documents_center.sale_invoice_label');
  }

  fallbackPartner(): string {
    return this.translate.instant(
      this.activeTab() === 'sales' ? 'invoices.receipts_page.walk_in' : 'documents_center.unknown_supplier',
    );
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

  private handleBlobError(err: unknown, fallbackKey: string): void {
    const anyErr = err as { error?: Blob | { message?: string } };
    if (anyErr?.error instanceof Blob) {
      void anyErr.error.text().then((txt) => {
        try {
          const parsed = JSON.parse(txt);
          this.error.set(parsed?.message || this.translate.instant(fallbackKey));
        } catch {
          this.error.set(this.translate.instant(fallbackKey));
        }
        this.cdr.markForCheck();
      });
    } else {
      this.error.set(anyErr?.error?.message || this.translate.instant(fallbackKey));
    }
  }

  private computeDateRange(): { dateFrom?: string; dateTo?: string } {
    const period = this.periodFilter();
    if (period === 'ALL') return {};
    if (period === 'CUSTOM') {
      return {
        dateFrom: this.dateFrom() || undefined,
        dateTo: this.dateTo() || undefined,
      };
    }
    const now = new Date();
    const toKey = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const today = toKey(now);
    if (period === 'TODAY') return { dateFrom: today, dateTo: today };
    if (period === 'WEEK') {
      const start = new Date(now);
      const offset = (start.getDay() + 6) % 7;
      start.setDate(start.getDate() - offset);
      return { dateFrom: toKey(start), dateTo: today };
    }
    // MONTH
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { dateFrom: toKey(start), dateTo: today };
  }

  private fileReference(invoice: InvoiceDetailResponse): string {
    return (invoice.numeroFacture || invoice.id).replace(/[^\w.-]+/g, '_');
  }
}
