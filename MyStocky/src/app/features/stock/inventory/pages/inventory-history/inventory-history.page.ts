import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionResponse } from '../../models/inventory-session.model';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryNavComponent } from '../../components/inventory-nav/inventory-nav.component';
import { InventoryStatusBadgeComponent } from '../../components/inventory-status-badge/inventory-status-badge.component';
import { InventoryDifferenceChipComponent } from '../../components/inventory-difference-chip/inventory-difference-chip.component';

type HistoryStatusFilter = 'ALL' | 'APPROVED' | 'CANCELLED';

@Component({
  selector: 'app-inventory-history',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    SmpButtonComponent, SmpIconComponent,
    InventoryNavComponent, InventoryStatusBadgeComponent, InventoryDifferenceChipComponent,
  ],
  template: `
    <app-page-header
      [title]="'inventory.session.history.title' | translate"
      [description]="'inventory.session.history.desc' | translate"
    >
      <button
        smpButton
        variant="secondary"
        type="button"
        [loading]="store.loading()"
        [disabled]="store.loading()"
        (click)="store.load()"
      >
        <smp-icon name="refresh-cw" size="sm" />
        {{ 'inventory.session.refresh' | translate }}
      </button>
    </app-page-header>

    <app-inventory-nav />

    @if (store.loading() && store.sessions().length === 0) {
      <app-skeleton-list variant="table-row" [rows]="6" />
    } @else if (store.error()) {
      <app-error-state
        [title]="'inventory.session.list_error_title' | translate"
        [description]="store.error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="store.load()"
      />
    } @else {
      <section class="kpi-strip">
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.history.kpi_total' | translate }}</span>
          <strong class="kpi-value">{{ closedSessions().length }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.history.kpi_approved' | translate }}</span>
          <strong class="kpi-value kpi-success">{{ approvedCount() }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.history.kpi_cancelled' | translate }}</span>
          <strong class="kpi-value kpi-danger">{{ cancelledCount() }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.history.kpi_net_diff' | translate }}</span>
          <strong class="kpi-value">{{ cumulativeDiff() > 0 ? '+' : '' }}{{ cumulativeDiff() | number }}</strong>
        </div>
      </section>

      <section class="toolbar-panel">
        <div class="search-box">
          <smp-icon class="search-icon" name="search" size="sm" />
          <input
            type="text"
            class="search-input"
            [ngModel]="searchTerm()"
            (ngModelChange)="searchTerm.set($event)"
            [placeholder]="'common.search' | translate"
          />
        </div>
        <div class="filter-group" role="group">
          <button type="button" class="seg-btn" [class.active]="statusFilter() === 'ALL'" (click)="statusFilter.set('ALL')">
            {{ 'inventory.session.history.filter_all' | translate }}
          </button>
          <button type="button" class="seg-btn" [class.active]="statusFilter() === 'APPROVED'" (click)="statusFilter.set('APPROVED')">
            {{ 'inventory.session.status_approved' | translate }}
          </button>
          <button type="button" class="seg-btn" [class.active]="statusFilter() === 'CANCELLED'" (click)="statusFilter.set('CANCELLED')">
            {{ 'inventory.session.status_cancelled' | translate }}
          </button>
        </div>
      </section>

      @if (filteredHistory().length === 0) {
        <div class="empty-block">
          <smp-icon name="history" size="xl" />
          <h3>{{ 'inventory.session.history.empty_title' | translate }}</h3>
          <p>{{ 'inventory.session.history.empty_desc' | translate }}</p>
        </div>
      } @else {
        <section class="table-panel">
          <div class="table-wrap">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'inventory.session.col_session' | translate }}</th>
                  <th>{{ 'inventory.session.col_status' | translate }}</th>
                  <th>{{ 'inventory.session.col_scope' | translate }}</th>
                  <th>{{ 'inventory.session.col_closed_date' | translate }}</th>
                  <th class="num">{{ 'inventory.session.col_lines' | translate }}</th>
                  <th class="num">{{ 'inventory.session.col_difference' | translate }}</th>
                  <th>{{ 'inventory.session.col_reason' | translate }}</th>
                  <th class="actions-col">{{ 'inventory.session.col_actions' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (s of filteredHistory(); track s.id) {
                  <tr>
                    <td>
                      <a class="session-link" [routerLink]="['/app/stock/inventory', s.id]">{{ s.sessionNumber }}</a>
                      <div class="row-sub">{{ s.createdByName || s.createdBy }}</div>
                    </td>
                    <td>
                      <app-inventory-status-badge [status]="s.status" [label]="statusLabel(s.status)" />
                    </td>
                    <td class="muted">{{ scopeLabel(s) }}</td>
                    <td class="date-cell">{{ (s.approvedAt || s.cancelledAt || s.createdAt) | date:'short' }}</td>
                    <td class="num">{{ s.lines.length }}</td>
                    <td class="num">
                      <app-inventory-difference-chip [difference]="s.totalDifference" />
                    </td>
                    <td class="muted reason-cell">{{ s.cancelReason || '—' }}</td>
                    <td class="actions-col">
                      <div class="row-actions">
                        <a
                          smpButton
                          variant="icon"
                          size="sm"
                          [routerLink]="['/app/stock/inventory', s.id]"
                          [title]="'inventory.session.action.view' | translate"
                          [attr.aria-label]="'inventory.session.action.view' | translate"
                        >
                          <smp-icon name="eye" size="sm" />
                        </a>
                        <a
                          smpButton
                          variant="icon"
                          size="sm"
                          [routerLink]="['/app/stock/inventory', s.id, 'documents']"
                          [title]="'inventory.session.documents.open_link' | translate"
                          [attr.aria-label]="'inventory.session.documents.open_link' | translate"
                        >
                          <smp-icon name="file-text" size="sm" />
                        </a>
                      </div>
                    </td>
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
    .kpi-success { color: var(--smp-success-deep, var(--smp-success)); }
    .kpi-danger { color: var(--smp-danger); }

    .toolbar-panel {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .search-box {
      position: relative;
      display: flex;
      align-items: center;
      flex: 1 1 240px;
      max-width: 340px;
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

    .filter-group { display: flex; flex-wrap: wrap; gap: 4px; }

    .seg-btn {
      box-sizing: border-box;
      height: 32px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-muted);
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
    }

    .seg-btn.active {
      background: var(--smp-primary-soft);
      border-color: color-mix(in srgb, var(--smp-primary) 45%, var(--smp-border));
      color: var(--smp-primary);
      font-weight: 600;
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

    .session-link { font-weight: 600; color: var(--smp-text); text-decoration: none; font-variant-numeric: tabular-nums; }
    .session-link:hover { color: var(--smp-primary); text-decoration: underline; }
    .row-sub { font-size: 0.76rem; color: var(--smp-muted); margin-top: 2px; }
    .date-cell { font-size: 0.8rem; color: var(--smp-muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
    .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .muted { color: var(--smp-muted); }
    .reason-cell { max-width: 220px; }
    .actions-col { text-align: end; white-space: nowrap; }
    .row-actions { display: inline-flex; gap: 6px; }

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
export class InventoryHistoryPage {
  readonly store = inject(InventorySessionStore);
  private readonly translate = inject(TranslateService);

  readonly searchTerm = signal('');
  readonly statusFilter = signal<HistoryStatusFilter>('ALL');

  readonly closedSessions = computed(() =>
    this.store.sessions().filter((s) =>
      s.status === InventorySessionStatus.APPROVED || s.status === InventorySessionStatus.CANCELLED,
    ),
  );

  readonly approvedCount = computed(() =>
    this.closedSessions().filter((s) => s.status === InventorySessionStatus.APPROVED).length,
  );

  readonly cancelledCount = computed(() =>
    this.closedSessions().filter((s) => s.status === InventorySessionStatus.CANCELLED).length,
  );

  readonly cumulativeDiff = computed(() =>
    this.closedSessions()
      .filter((s) => s.status === InventorySessionStatus.APPROVED)
      .reduce((sum, s) => sum + (s.totalDifference ?? 0), 0),
  );

  readonly filteredHistory = computed(() => {
    let list = this.closedSessions();
    const sf = this.statusFilter();
    if (sf !== 'ALL') list = list.filter((s) => s.status === sf);

    const term = this.searchTerm().trim().toLowerCase();
    if (!term) return list;
    return list.filter((s) =>
      s.sessionNumber.toLowerCase().includes(term)
      || (s.createdByName ?? s.createdBy).toLowerCase().includes(term)
      || (s.cancelReason ?? '').toLowerCase().includes(term),
    );
  });

  constructor() {
    this.store.load();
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
}
