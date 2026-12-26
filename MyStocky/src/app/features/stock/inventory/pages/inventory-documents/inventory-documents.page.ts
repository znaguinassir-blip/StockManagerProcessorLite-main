import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { normalizeUnit } from '../../../../products/models/product.model';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionResponse } from '../../models/inventory-session.model';
import { InventorySessionLineResponse } from '../../models/inventory-session-line.model';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryNavComponent } from '../../components/inventory-nav/inventory-nav.component';
import { InventoryStatusBadgeComponent } from '../../components/inventory-status-badge/inventory-status-badge.component';

@Component({
  selector: 'app-inventory-documents',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    SmpButtonComponent, SmpIconComponent,
    InventoryNavComponent, InventoryStatusBadgeComponent,
  ],
  template: `
    <div class="no-print">
      <app-page-header
        [title]="'inventory.session.documents.title' | translate"
        [description]="'inventory.session.documents.desc' | translate"
      >
        @if (activeSession()) {
          <button smpButton variant="secondary" type="button" (click)="exportCsv()">
            <smp-icon name="download" size="sm" />
            {{ 'inventory.session.documents.export_csv' | translate }}
          </button>
          <button smpButton variant="primary" type="button" (click)="printReport()">
            <smp-icon name="printer" size="sm" />
            {{ 'inventory.session.documents.print_btn' | translate }}
          </button>
        }
      </app-page-header>

      <app-inventory-nav />

      <section class="selector-bar">
        <label class="selector-label" for="doc-session-select">
          {{ 'inventory.session.documents.select_session' | translate }}
        </label>
        <select
          id="doc-session-select"
          class="selector-input"
          [ngModel]="selectedId()"
          (ngModelChange)="onSelectSession($event)"
        >
          <option value="">{{ 'inventory.session.documents.select_ph' | translate }}</option>
          @for (s of store.sessions(); track s.id) {
            <option [value]="s.id">{{ s.sessionNumber }} — {{ statusLabel(s.status) }}</option>
          }
        </select>
        @if (activeSession()) {
          <a smpButton variant="link" size="sm" [routerLink]="['/app/stock/inventory', activeSession()!.id]">
            {{ 'inventory.session.action.view' | translate }}
            <smp-icon name="chevron-right" size="xs" [rtlFlip]="true" />
          </a>
        }
      </section>
    </div>

    @if (store.loading() && !activeSession()) {
      <app-skeleton-list variant="table-row" [rows]="6" />
    } @else if (store.error()) {
      <app-error-state
        [title]="'inventory.session.list_error_title' | translate"
        [description]="store.error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="reload()"
      />
    } @else if (!activeSession()) {
      <div class="empty-block">
        <smp-icon name="file-text" size="xl" />
        <h3>{{ 'inventory.session.documents.empty_title' | translate }}</h3>
        <p>{{ 'inventory.session.documents.empty_desc' | translate }}</p>
      </div>
    } @else {
      <article class="report-sheet">
        <header class="report-head">
          <div>
            <p class="report-kicker">{{ 'inventory.session.documents.report_title' | translate }}</p>
            <h1 class="report-title">{{ activeSession()!.sessionNumber }}</h1>
            <p class="report-meta">
              {{ 'inventory.session.documents.report_generated' | translate }} {{ generatedAt | date:'medium' }}
            </p>
          </div>
          <div class="report-status">
            <app-inventory-status-badge
              [status]="activeSession()!.status"
              [label]="statusLabel(activeSession()!.status)"
            />
          </div>
        </header>

        <section class="report-meta-grid">
          <div class="meta-cell">
            <span class="meta-label">{{ 'inventory.session.col_scope' | translate }}</span>
            <span class="meta-value">{{ scopeLabel(activeSession()!) }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">{{ 'inventory.session.col_user' | translate }}</span>
            <span class="meta-value">{{ activeSession()!.createdByName || activeSession()!.createdBy }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">{{ 'inventory.session.col_date' | translate }}</span>
            <span class="meta-value tabular">{{ activeSession()!.createdAt | date:'short' }}</span>
          </div>
          <div class="meta-cell">
            <span class="meta-label">{{ 'inventory.session.col_closed_date' | translate }}</span>
            <span class="meta-value tabular">
              {{ (activeSession()!.approvedAt || activeSession()!.cancelledAt) ? ((activeSession()!.approvedAt || activeSession()!.cancelledAt) | date:'short') : '—' }}
            </span>
          </div>
        </section>

        <section class="report-kpis">
          <div class="rkpi">
            <span>{{ 'inventory.session.detail.kpi_expected' | translate }}</span>
            <strong>{{ activeSession()!.totalExpected | number }}</strong>
          </div>
          <div class="rkpi">
            <span>{{ 'inventory.session.detail.kpi_counted' | translate }}</span>
            <strong>{{ activeSession()!.totalCounted | number }}</strong>
          </div>
          <div class="rkpi">
            <span>{{ 'inventory.session.detail.kpi_difference' | translate }}</span>
            <strong>{{ activeSession()!.totalDifference > 0 ? '+' : '' }}{{ activeSession()!.totalDifference | number }}</strong>
          </div>
          <div class="rkpi">
            <span>{{ 'inventory.session.col_lines' | translate }}</span>
            <strong>{{ countedCount() }} / {{ activeSession()!.lines.length }}</strong>
          </div>
        </section>

        @if (activeSession()!.notes || activeSession()!.cancelReason) {
          <section class="report-notes">
            @if (activeSession()!.notes) {
              <p><strong>{{ 'inventory.session.notes' | translate }} :</strong> {{ activeSession()!.notes }}</p>
            }
            @if (activeSession()!.cancelReason) {
              <p><strong>{{ 'inventory.session.review.reason_label' | translate }} :</strong> {{ activeSession()!.cancelReason }}</p>
            }
          </section>
        }

        <div class="table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th>SKU</th>
                <th>{{ 'inventory.session.col_product' | translate }}</th>
                <th>{{ 'inventory.session.col_location' | translate }}</th>
                <th class="center">{{ 'inventory.session.col_unit' | translate }}</th>
                <th class="num">{{ 'inventory.session.col_expected' | translate }}</th>
                <th class="num">{{ 'inventory.session.col_counted' | translate }}</th>
                <th class="num">{{ 'inventory.session.col_difference' | translate }}</th>
                <th>{{ 'inventory.session.col_reason' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              @for (line of activeSession()!.lines; track line.id) {
                <tr>
                  <td class="tabular muted">{{ line.sku || '—' }}</td>
                  <td class="strong">{{ line.label || line.productId }}</td>
                  <td class="muted">{{ line.locationCode || '—' }}</td>
                  <td class="center muted">{{ ('products.unit.' + normalizeUnit(line.unit)) | translate }}</td>
                  <td class="num">{{ line.expectedQuantity | number }}</td>
                  <td class="num strong">{{ line.countedQuantity !== null ? (line.countedQuantity | number) : '—' }}</td>
                  <td class="num">
                    @if (line.countedQuantity !== null) {
                      {{ lineDiff(line) > 0 ? '+' : '' }}{{ lineDiff(line) | number }}
                    } @else {
                      —
                    }
                  </td>
                  <td class="muted">{{ line.reason || '—' }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>

        <footer class="signatures">
          <div class="sig-box">
            <span class="sig-title">{{ 'inventory.session.documents.sig_counter' | translate }}</span>
            <div class="sig-line"></div>
            <span class="sig-hint">{{ 'inventory.session.documents.sig_hint' | translate }}</span>
          </div>
          <div class="sig-box">
            <span class="sig-title">{{ 'inventory.session.documents.sig_validator' | translate }}</span>
            <div class="sig-line"></div>
            <span class="sig-hint">{{ 'inventory.session.documents.sig_hint' | translate }}</span>
          </div>
        </footer>
      </article>
    }
  `,
  styles: [`
    :host { display: block; }

    .selector-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 12px 14px;
      margin-bottom: 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .selector-label { font-size: 0.84rem; font-weight: 600; color: var(--smp-text-secondary); }

    .selector-input {
      box-sizing: border-box;
      height: 36px;
      min-width: 240px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.86rem;
    }

    .empty-block {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 48px 20px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      color: var(--smp-muted);
    }

    .empty-block h3 { margin: 4px 0 0; font-size: 1rem; color: var(--smp-text); }
    .empty-block p { margin: 0; font-size: 0.86rem; max-width: 44ch; }

    .report-sheet {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      padding: 24px;
      display: grid;
      gap: 18px;
    }

    .report-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--smp-border);
    }

    .report-kicker {
      margin: 0 0 4px;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--smp-muted);
    }

    .report-title {
      margin: 0;
      font-size: 1.5rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
    }

    .report-meta {
      margin: 4px 0 0;
      font-size: 0.8rem;
      color: var(--smp-muted);
    }

    .report-meta-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
    }

    .meta-cell { display: grid; gap: 2px; }
    .meta-label { font-size: 0.76rem; color: var(--smp-muted); }
    .meta-value { font-size: 0.86rem; font-weight: 600; color: var(--smp-text); }

    .report-kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      overflow: hidden;
    }

    .rkpi {
      display: grid;
      gap: 2px;
      padding: 10px 14px;
      border-inline-end: 1px solid var(--smp-border);
    }

    .rkpi:last-child { border-inline-end: none; }
    .rkpi span { font-size: 0.76rem; color: var(--smp-muted); }
    .rkpi strong { font-size: 1.25rem; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--smp-text); }

    .report-notes {
      padding: 10px 14px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface-soft);
      font-size: 0.84rem;
      color: var(--smp-text-secondary);
      display: grid;
      gap: 4px;
    }

    .report-notes p { margin: 0; }

    .table-wrap { overflow-x: auto; }

    .report-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.82rem;
    }

    .report-table th {
      text-align: start;
      padding: 8px 10px;
      font-weight: 600;
      color: var(--smp-muted);
      background: var(--smp-surface-soft);
      border-top: 1px solid var(--smp-border);
      border-bottom: 1px solid var(--smp-border);
      white-space: nowrap;
    }

    .report-table td {
      padding: 8px 10px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }

    .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; }
    .strong { font-weight: 600; }
    .muted { color: var(--smp-muted); }
    .tabular { font-variant-numeric: tabular-nums; }

    .signatures {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 24px;
      padding-top: 16px;
    }

    .sig-box { display: grid; gap: 8px; }
    .sig-title { font-size: 0.82rem; font-weight: 600; color: var(--smp-text); }
    .sig-line { height: 48px; border-bottom: 1px solid var(--smp-border-strong, var(--smp-border)); }
    .sig-hint { font-size: 0.74rem; color: var(--smp-muted); }

    @media (max-width: 720px) {
      .report-meta-grid,
      .report-kpis,
      .signatures { grid-template-columns: 1fr; }
      .rkpi { border-inline-end: none; border-bottom: 1px solid var(--smp-border); }
      .rkpi:last-child { border-bottom: none; }
    }

    @media print {
      .no-print { display: none !important; }
      .report-sheet { border: none; padding: 0; }
    }
  `],
})
export class InventoryDocumentsPage {
  readonly store = inject(InventorySessionStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  readonly normalizeUnit = normalizeUnit;
  readonly selectedId = signal('');
  readonly generatedAt = new Date();

  readonly activeSession = computed<InventorySessionResponse | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    const sel = this.store.selectedSession();
    if (sel && sel.id === id) return sel;
    return this.store.sessions().find((s) => s.id === id) ?? null;
  });

  readonly countedCount = computed(() =>
    (this.activeSession()?.lines ?? []).filter((l) => l.countedQuantity !== null).length,
  );

  constructor() {
    this.store.load();
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.selectedId.set(id);
      this.store.loadById(id);
    }
  }

  onSelectSession(id: string): void {
    this.selectedId.set(id);
    if (id) {
      this.store.loadById(id);
      this.router.navigate(['/app/stock/inventory', id, 'documents'], { replaceUrl: true });
    }
  }

  reload(): void {
    this.store.load();
    if (this.selectedId()) this.store.loadById(this.selectedId());
  }

  statusLabel(status: InventorySessionStatus): string {
    return this.translate.instant(`inventory.session.status_${status.toLowerCase()}`);
  }

  scopeLabel(session: InventorySessionResponse): string {
    if (session.scope === 'LOCATION') {
      return session.scopeLocationCode
        ? `${this.translate.instant('inventory.session.scope_location')} · ${session.scopeLocationCode}`
        : this.translate.instant('inventory.session.scope_location');
    }
    return this.translate.instant('inventory.session.scope_full');
  }

  lineDiff(line: InventorySessionLineResponse): number {
    if (line.difference !== null && line.difference !== undefined) return line.difference;
    return line.countedQuantity !== null ? line.countedQuantity - line.expectedQuantity : 0;
  }

  printReport(): void {
    window.print();
  }

  exportCsv(): void {
    const s = this.activeSession();
    if (!s) return;
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = ['SKU', 'Produit', 'Emplacement', 'Unité', 'Théorique', 'Compté', 'Écart', 'Justification'].map(esc).join(';');
    const rows = s.lines.map((l) => [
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
    const prefix = this.translate.instant('inventory.session.documents.csv_filename');
    a.download = `${prefix}-${s.sessionNumber}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
}
