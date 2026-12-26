import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { AuthSessionService } from '@core/services/auth-session.service';
import { normalizeUnit } from '../../../../products/models/product.model';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventorySessionLineResponse } from '../../models/inventory-session-line.model';
import { InventoryDifferenceChipComponent } from '../../components/inventory-difference-chip/inventory-difference-chip.component';

type VarianceTab = 'all' | 'variance' | 'positive' | 'negative' | 'equal' | 'uncounted';

@Component({
  selector: 'app-inventory-session-variances',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    SmpButtonComponent, SmpIconComponent, InventoryDifferenceChipComponent,
  ],
  template: `
    @if (store.loading()) {
      <app-skeleton-list variant="table-row" [rows]="8" />
    } @else if (error() || store.error()) {
      <app-error-state
        [title]="'inventory.session.error.load_detail' | translate"
        [description]="error() ?? store.error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="retry()"
      />
    } @else if (session()) {
      <app-page-header
        [title]="'inventory.session.variances.title' | translate:{ num: session()!.sessionNumber }"
        [description]="'inventory.session.variances.desc' | translate"
      >
        <a smpButton variant="secondary" [routerLink]="['/app/stock/inventory', sessionId()]">
          <smp-icon name="arrow-left" size="sm" [rtlFlip]="true" />
          {{ 'common.back' | translate }}
        </a>
        <button smpButton variant="secondary" type="button" (click)="exportCsv()">
          <smp-icon name="download" size="sm" />
          {{ 'inventory.session.variances.export_csv' | translate }}
        </button>
        @if (isAdmin() && session()!.status === InventorySessionStatus.REVIEW) {
          <a smpButton variant="primary" [routerLink]="['/app/stock/inventory', sessionId(), 'review']">
            <smp-icon name="check-circle-2" size="sm" />
            {{ 'inventory.session.variances.go_review' | translate }}
          </a>
        }
      </app-page-header>

      <section class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.variances.kpi_with_diff' | translate }}</span>
          <strong class="kpi-value">{{ counts().variance }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.variances.kpi_positive' | translate }}</span>
          <strong class="kpi-value kpi-positive">{{ counts().positive }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.variances.kpi_negative' | translate }}</span>
          <strong class="kpi-value kpi-negative">{{ counts().negative }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.variances.kpi_uncounted' | translate }}</span>
          <strong class="kpi-value kpi-muted">{{ counts().uncounted }}</strong>
        </div>
      </section>

      <section class="toolbar-panel">
        <div class="tab-row" role="tablist">
          @for (tab of tabs; track tab) {
            <button
              type="button"
              role="tab"
              class="tab-btn"
              [class.active]="activeTab() === tab"
              [attr.aria-selected]="activeTab() === tab"
              (click)="activeTab.set(tab)"
            >
              <span>{{ ('inventory.session.variances.tab_' + tab) | translate }}</span>
              <span class="tab-count">{{ counts()[tab] }}</span>
            </button>
          }
        </div>

        <div class="filter-row">
          <div class="search-box">
            <smp-icon class="search-icon" name="search" size="sm" />
            <input
              type="text"
              class="search-input"
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              [placeholder]="'inventory.session.variances.search_ph' | translate"
            />
          </div>
          @if (locations().length > 1) {
            <select
              class="loc-select"
              [ngModel]="selectedLocation()"
              (ngModelChange)="selectedLocation.set($event)"
            >
              <option value="ALL">{{ 'inventory.session.detail.filter_all_locations' | translate }}</option>
              @for (loc of locations(); track loc) {
                <option [value]="loc">{{ loc }}</option>
              }
            </select>
          }
        </div>
      </section>

      @if (filteredLines().length === 0) {
        <div class="empty-block">
          <smp-icon name="scale" size="xl" />
          <h3>{{ 'inventory.session.variances.empty_title' | translate }}</h3>
          <p>{{ 'inventory.session.variances.empty_desc' | translate }}</p>
        </div>
      } @else {
        <section class="table-panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'inventory.session.col_product' | translate }}</th>
                  <th>{{ 'inventory.session.col_location' | translate }}</th>
                  <th class="center">{{ 'inventory.session.col_unit' | translate }}</th>
                  <th class="num">{{ 'inventory.session.col_expected' | translate }}</th>
                  <th class="num">{{ 'inventory.session.col_counted' | translate }}</th>
                  <th class="num">{{ 'inventory.session.col_difference' | translate }}</th>
                  <th>{{ 'inventory.session.col_reason' | translate }}</th>
                  <th>{{ 'inventory.session.col_state' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (line of filteredLines(); track line.id) {
                  <tr>
                    <td>
                      <div class="prod-name">{{ line.label || line.productId }}</div>
                      @if (line.sku) {
                        <div class="prod-sku">{{ line.sku }}</div>
                      }
                    </td>
                    <td class="muted">{{ line.locationCode || '—' }}</td>
                    <td class="center muted">{{ ('products.unit.' + normalizeUnit(line.unit)) | translate }}</td>
                    <td class="num">{{ line.expectedQuantity | number }}</td>
                    <td class="num strong">{{ line.countedQuantity !== null ? (line.countedQuantity | number) : '—' }}</td>
                    <td class="num">
                      @if (line.countedQuantity !== null) {
                        <app-inventory-difference-chip [difference]="lineDiff(line)" />
                      } @else {
                        <span class="muted">—</span>
                      }
                    </td>
                    <td class="muted reason-cell">{{ line.reason || '—' }}</td>
                    <td class="state-cell">{{ lineStateLabel(line) | translate }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </section>
      }
    }
  `,
  styles: [`
    :host { display: block; }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      margin-bottom: 12px;
      overflow: hidden;
    }

    .kpi-cell {
      display: grid;
      gap: 3px;
      padding: 12px 16px;
      border-inline-end: 1px solid var(--smp-border);
    }

    .kpi-cell:last-child { border-inline-end: none; }
    .kpi-label { font-size: 0.78rem; color: var(--smp-muted); font-weight: 500; }
    .kpi-value { font-size: 1.45rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--smp-text); }
    .kpi-positive { color: var(--smp-success-deep, var(--smp-success)); }
    .kpi-negative { color: var(--smp-danger); }
    .kpi-muted { color: var(--smp-muted); }

    .toolbar-panel {
      display: grid;
      gap: 10px;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .tab-row {
      display: flex;
      gap: 4px;
      overflow-x: auto;
      border-bottom: 1px solid var(--smp-border);
      padding-bottom: 0;
    }

    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      background: transparent;
      color: var(--smp-muted);
      font-size: 0.83rem;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
    }

    .tab-btn:hover { color: var(--smp-text); }
    .tab-btn.active {
      border-bottom-color: var(--smp-primary);
      color: var(--smp-primary);
      font-weight: 600;
    }

    .tab-count {
      font-size: 0.76rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }

    .filter-row {
      display: flex;
      gap: 10px;
      align-items: center;
      flex-wrap: wrap;
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
      flex: 1 1 240px;
      max-width: 360px;
    }

    .search-icon {
      position: absolute;
      inset-inline-start: 10px;
      color: var(--smp-muted);
      pointer-events: none;
    }

    .search-input {
      box-sizing: border-box;
      width: 100%;
      height: 36px;
      padding-inline: 34px 12px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.86rem;
    }

    .loc-select {
      box-sizing: border-box;
      height: 36px;
      min-width: 180px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.85rem;
    }

    .table-panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    .table-wrap { overflow-x: auto; }

    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
    }

    .data-table th {
      text-align: start;
      padding: 10px 14px;
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-muted);
      background: var(--smp-surface-soft);
      border-bottom: 1px solid var(--smp-border);
      white-space: nowrap;
    }

    .data-table td {
      padding: 10px 14px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      vertical-align: middle;
    }

    .data-table tbody tr:last-child td { border-bottom: none; }
    .data-table tbody tr:hover { background: var(--smp-surface-soft); }

    .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; }
    .strong { font-weight: 600; }
    .muted { color: var(--smp-muted); }
    .prod-name { font-weight: 600; color: var(--smp-text); }
    .prod-sku { font-size: 0.76rem; color: var(--smp-muted); font-variant-numeric: tabular-nums; }
    .reason-cell { max-width: 240px; }
    .state-cell { font-size: 0.8rem; color: var(--smp-text-secondary); white-space: nowrap; }

    .empty-block {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 44px 20px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      color: var(--smp-muted);
    }

    .empty-block h3 { margin: 4px 0 0; font-size: 0.98rem; color: var(--smp-text); }
    .empty-block p { margin: 0; font-size: 0.85rem; }

    @media (max-width: 720px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-cell:nth-child(2) { border-inline-end: none; }
      .kpi-cell:nth-child(1),
      .kpi-cell:nth-child(2) { border-bottom: 1px solid var(--smp-border); }
    }
  `],
})
export class InventorySessionVariancesPage {
  readonly store = inject(InventorySessionStore);
  private readonly route = inject(ActivatedRoute);
  private readonly translate = inject(TranslateService);
  private readonly authSession = inject(AuthSessionService);

  readonly InventorySessionStatus = InventorySessionStatus;
  readonly normalizeUnit = normalizeUnit;
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  readonly error = signal<string | null>(null);
  readonly sessionId = signal('');
  readonly activeTab = signal<VarianceTab>('all');
  readonly searchTerm = signal('');
  readonly selectedLocation = signal('ALL');
  readonly tabs: VarianceTab[] = ['all', 'variance', 'positive', 'negative', 'equal', 'uncounted'];

  readonly session = computed(() => this.store.selectedSession());

  readonly locations = computed(() => {
    const set = new Set<string>();
    (this.session()?.lines ?? []).forEach((l) => { if (l.locationCode) set.add(l.locationCode); });
    return Array.from(set).sort();
  });

  readonly counts = computed(() => {
    const lines = this.session()?.lines ?? [];
    let variance = 0;
    let positive = 0;
    let negative = 0;
    let equal = 0;
    let uncounted = 0;
    for (const l of lines) {
      if (l.countedQuantity === null) {
        uncounted++;
      } else {
        const diff = this.lineDiff(l);
        if (diff > 0) { variance++; positive++; }
        else if (diff < 0) { variance++; negative++; }
        else { equal++; }
      }
    }
    return { all: lines.length, variance, positive, negative, equal, uncounted };
  });

  readonly filteredLines = computed(() => {
    let lines = this.session()?.lines ?? [];
    const loc = this.selectedLocation();
    if (loc !== 'ALL') lines = lines.filter((l) => l.locationCode === loc);

    const tab = this.activeTab();
    if (tab === 'variance') lines = lines.filter((l) => l.countedQuantity !== null && this.lineDiff(l) !== 0);
    else if (tab === 'positive') lines = lines.filter((l) => l.countedQuantity !== null && this.lineDiff(l) > 0);
    else if (tab === 'negative') lines = lines.filter((l) => l.countedQuantity !== null && this.lineDiff(l) < 0);
    else if (tab === 'equal') lines = lines.filter((l) => l.countedQuantity !== null && this.lineDiff(l) === 0);
    else if (tab === 'uncounted') lines = lines.filter((l) => l.countedQuantity === null);

    const term = this.searchTerm().trim().toLowerCase();
    if (!term) return lines;
    return lines.filter((l) =>
      (l.label ?? '').toLowerCase().includes(term)
      || (l.sku ?? '').toLowerCase().includes(term)
      || (l.reason ?? '').toLowerCase().includes(term),
    );
  });

  constructor() {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.sessionId.set(id);
      this.store.loadById(id);
    } else {
      this.error.set(this.translate.instant('inventory.session.missing_session'));
    }
  }

  retry(): void {
    this.error.set(null);
    this.store.loadById(this.sessionId());
  }

  lineDiff(line: InventorySessionLineResponse): number {
    if (line.difference !== null && line.difference !== undefined) return line.difference;
    return line.countedQuantity !== null ? line.countedQuantity - line.expectedQuantity : 0;
  }

  lineStateLabel(line: InventorySessionLineResponse): string {
    if (line.countedQuantity === null) return 'inventory.session.state_pending';
    return this.lineDiff(line) === 0 ? 'inventory.session.state_equal' : 'inventory.session.state_variance';
  }

  exportCsv(): void {
    const s = this.session();
    if (!s) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['SKU', 'Produit', 'Emplacement', 'Unité', 'Théorique', 'Compté', 'Écart', 'Justification'].map(esc).join(';');
    const rows = this.filteredLines().map((l) => [
      l.sku ?? '',
      l.label ?? l.productId,
      l.locationCode ?? '',
      l.unit ?? '',
      l.expectedQuantity,
      l.countedQuantity ?? '',
      l.countedQuantity !== null ? this.lineDiff(l) : '',
      l.reason ?? '',
    ].map(esc).join(';'));
    const csv = '\uFEFF' + [header, ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ecarts-${s.sessionNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
