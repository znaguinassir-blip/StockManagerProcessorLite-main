import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent, SmpIconName } from '@shared/ui/smp-icon.component';
import { AuthSessionService } from '@core/services/auth-session.service';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionResponse } from '../../models/inventory-session.model';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryNavComponent } from '../../components/inventory-nav/inventory-nav.component';
import { InventoryStatusBadgeComponent } from '../../components/inventory-status-badge/inventory-status-badge.component';
import { InventoryDifferenceChipComponent } from '../../components/inventory-difference-chip/inventory-difference-chip.component';

interface LifecycleRow {
  status: InventorySessionStatus;
  icon: SmpIconName;
  labelKey: string;
  descKey: string;
  count: number;
}

@Component({
  selector: 'app-inventory-dashboard',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    SmpButtonComponent, SmpIconComponent,
    InventoryNavComponent, InventoryStatusBadgeComponent, InventoryDifferenceChipComponent,
  ],
  template: `
    <app-page-header
      [title]="'inventory.session.dashboard.title' | translate"
      [subtitle]="'inventory.session.dashboard.subtitle' | translate"
      [description]="'inventory.session.dashboard.desc' | translate"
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
      @if (isAdmin()) {
        <button smpButton variant="primary" type="button" (click)="onCreate()">
          <smp-icon name="plus" size="sm" />
          {{ 'inventory.session.create_btn' | translate }}
        </button>
      }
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
      <section class="kpi-strip" [attr.aria-label]="'inventory.session.dashboard.title' | translate">
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.dashboard.kpi_total' | translate }}</span>
          <strong class="kpi-value">{{ store.sessions().length }}</strong>
          <span class="kpi-sub">{{ store.pagination().total }} {{ 'inventory.session.col_session' | translate | lowercase }}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.dashboard.kpi_active' | translate }}</span>
          <strong class="kpi-value kpi-primary">{{ activeCount() }}</strong>
          <span class="kpi-sub">{{ draftCount() }} {{ 'inventory.session.dashboard.kpi_draft' | translate | lowercase }}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.dashboard.kpi_review' | translate }}</span>
          <strong class="kpi-value kpi-violet">{{ reviewCount() }}</strong>
          <span class="kpi-sub">{{ countingCount() }} {{ 'inventory.session.dashboard.kpi_counting' | translate | lowercase }}</span>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.dashboard.kpi_approved' | translate }}</span>
          <strong class="kpi-value kpi-success">{{ approvedCount() }}</strong>
          <span class="kpi-sub">{{ cancelledCount() }} {{ 'inventory.session.dashboard.kpi_cancelled' | translate | lowercase }}</span>
        </div>
      </section>

      <div class="rule-banner" role="note">
        <smp-icon name="shield-check" size="sm" />
        <span>{{ 'inventory.session.rule_no_direct_stock' | translate }}</span>
      </div>

      <div class="dash-grid">
        <section class="panel">
          <header class="panel-head">
            <h3>{{ 'inventory.session.dashboard.active_title' | translate }}</h3>
            <a smpButton variant="link" size="sm" routerLink="/app/stock/inventory">
              {{ 'inventory.session.dashboard.all_sessions_link' | translate }}
              <smp-icon name="chevron-right" size="xs" [rtlFlip]="true" />
            </a>
          </header>

          @if (activeSessions().length === 0) {
            <div class="empty-block">
              <smp-icon name="clipboard-check" size="xl" />
              <h4>{{ 'inventory.session.dashboard.active_empty_title' | translate }}</h4>
              <p>{{ 'inventory.session.dashboard.active_empty_desc' | translate }}</p>
              @if (isAdmin()) {
                <button smpButton variant="primary" size="sm" type="button" (click)="onCreate()">
                  <smp-icon name="plus" size="xs" />
                  {{ 'inventory.session.create_btn' | translate }}
                </button>
              }
            </div>
          } @else {
            <div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>{{ 'inventory.session.col_session' | translate }}</th>
                    <th>{{ 'inventory.session.col_status' | translate }}</th>
                    <th>{{ 'inventory.session.col_scope' | translate }}</th>
                    <th class="num">{{ 'inventory.session.col_progress' | translate }}</th>
                    <th class="num">{{ 'inventory.session.col_difference' | translate }}</th>
                    <th class="actions-col">{{ 'inventory.session.col_actions' | translate }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (s of activeSessions(); track s.id) {
                    <tr>
                      <td>
                        <a class="session-link" [routerLink]="['/app/stock/inventory', s.id]">{{ s.sessionNumber }}</a>
                      </td>
                      <td>
                        <app-inventory-status-badge [status]="s.status" [label]="statusLabel(s.status)" />
                      </td>
                      <td class="muted">{{ scopeLabel(s) }}</td>
                      <td class="num">{{ progressPercent(s) }}%</td>
                      <td class="num">
                        <app-inventory-difference-chip [difference]="s.totalDifference" />
                      </td>
                      <td class="actions-col">
                        @if (s.status === InventorySessionStatus.OPEN || s.status === InventorySessionStatus.COUNTING) {
                          <a smpButton variant="secondary" size="sm" [routerLink]="['/app/stock/inventory', s.id, 'count']">
                            <smp-icon name="clipboard-list" size="xs" />
                            {{ 'inventory.session.action.count' | translate }}
                          </a>
                        } @else if (s.status === InventorySessionStatus.REVIEW && isAdmin()) {
                          <a smpButton variant="primary" size="sm" [routerLink]="['/app/stock/inventory', s.id, 'review']">
                            <smp-icon name="check-circle-2" size="xs" />
                            {{ 'inventory.session.action.review' | translate }}
                          </a>
                        } @else {
                          <a smpButton variant="ghost" size="sm" [routerLink]="['/app/stock/inventory', s.id]">
                            <smp-icon name="eye" size="xs" />
                            {{ 'inventory.session.action.view' | translate }}
                          </a>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          }
        </section>

        <aside class="panel">
          <header class="panel-head">
            <h3>{{ 'inventory.session.dashboard.lifecycle_title' | translate }}</h3>
          </header>

          <ol class="lifecycle-list">
            @for (row of lifecycleRows(); track row.status; let i = $index) {
              <li class="lifecycle-item">
                <span class="lc-icon">
                  <smp-icon [name]="row.icon" size="sm" />
                </span>
                <div class="lc-body">
                  <div class="lc-top">
                    <span class="lc-title">{{ row.labelKey | translate }}</span>
                    <span class="lc-count">{{ row.count }}</span>
                  </div>
                  <p class="lc-desc">{{ row.descKey | translate }}</p>
                </div>
              </li>
            }
          </ol>

          <footer class="panel-foot">
            <a smpButton variant="link" size="sm" routerLink="/app/stock/inventory/history">
              <smp-icon name="history" size="xs" />
              {{ 'inventory.session.dashboard.recent_history_link' | translate }}
            </a>
          </footer>
        </aside>
      </div>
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
      padding: 14px 16px;
      border-inline-end: 1px solid var(--smp-border);
      min-width: 0;
    }

    .kpi-cell:last-child { border-inline-end: none; }

    .kpi-label {
      font-size: 0.78rem;
      font-weight: 500;
      color: var(--smp-muted);
    }

    .kpi-value {
      font-size: 1.6rem;
      font-weight: 700;
      letter-spacing: -0.03em;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
      line-height: 1.15;
    }

    .kpi-primary { color: var(--smp-primary); }
    .kpi-violet { color: var(--smp-violet, #7c3aed); }
    .kpi-success { color: var(--smp-success-deep, var(--smp-success)); }

    .kpi-sub {
      font-size: 0.76rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .rule-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      margin-bottom: 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      font-size: 0.83rem;
      line-height: 1.4;
    }

    .dash-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.8fr) minmax(280px, 1fr);
      gap: 14px;
      align-items: start;
    }

    .panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    .panel-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--smp-border);
    }

    .panel-head h3 {
      margin: 0;
      font-size: 0.94rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .panel-foot {
      padding: 10px 16px;
      border-top: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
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

    .data-table .num {
      text-align: end;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .data-table .actions-col {
      text-align: end;
      white-space: nowrap;
    }

    .session-link {
      font-weight: 600;
      color: var(--smp-text);
      text-decoration: none;
    }

    .session-link:hover {
      color: var(--smp-primary);
      text-decoration: underline;
    }

    .muted { color: var(--smp-muted); }

    .empty-block {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 36px 20px;
      color: var(--smp-muted);
    }

    .empty-block h4 {
      margin: 4px 0 0;
      font-size: 0.95rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .empty-block p {
      margin: 0 0 8px;
      max-width: 38ch;
      font-size: 0.84rem;
    }

    .lifecycle-list {
      list-style: none;
      margin: 0;
      padding: 6px 0;
    }

    .lifecycle-item {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }

    .lifecycle-item:last-child { border-bottom: none; }

    .lc-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 6px;
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      flex-shrink: 0;
    }

    .lc-body {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 2px;
    }

    .lc-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
    }

    .lc-title {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .lc-count {
      font-size: 0.8rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      color: var(--smp-muted);
    }

    .lc-desc {
      margin: 0;
      font-size: 0.78rem;
      line-height: 1.4;
      color: var(--smp-muted);
    }

    @media (max-width: 1080px) {
      .dash-grid { grid-template-columns: 1fr; }
    }

    @media (max-width: 720px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-cell:nth-child(2) { border-inline-end: none; }
      .kpi-cell:nth-child(1),
      .kpi-cell:nth-child(2) { border-bottom: 1px solid var(--smp-border); }
    }
  `],
})
export class InventoryDashboardPage {
  readonly store = inject(InventorySessionStore);
  private readonly authSession = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  readonly InventorySessionStatus = InventorySessionStatus;
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  readonly draftCount = computed(() => this.countByStatus(InventorySessionStatus.DRAFT));
  readonly openCount = computed(() => this.countByStatus(InventorySessionStatus.OPEN));
  readonly countingCount = computed(() => this.countByStatus(InventorySessionStatus.COUNTING));
  readonly reviewCount = computed(() => this.countByStatus(InventorySessionStatus.REVIEW));
  readonly approvedCount = computed(() => this.countByStatus(InventorySessionStatus.APPROVED));
  readonly cancelledCount = computed(() => this.countByStatus(InventorySessionStatus.CANCELLED));

  readonly activeCount = computed(() =>
    this.draftCount() + this.openCount() + this.countingCount() + this.reviewCount(),
  );

  readonly activeSessions = computed(() =>
    this.store.sessions().filter((s) =>
      s.status !== InventorySessionStatus.APPROVED && s.status !== InventorySessionStatus.CANCELLED,
    ),
  );

  readonly lifecycleRows = computed<LifecycleRow[]>(() => [
    { status: InventorySessionStatus.DRAFT, icon: 'file-text', labelKey: 'inventory.session.status_draft', descKey: 'inventory.session.dashboard.lifecycle_draft', count: this.draftCount() },
    { status: InventorySessionStatus.OPEN, icon: 'play', labelKey: 'inventory.session.status_open', descKey: 'inventory.session.dashboard.lifecycle_open', count: this.openCount() },
    { status: InventorySessionStatus.COUNTING, icon: 'clipboard-list', labelKey: 'inventory.session.status_counting', descKey: 'inventory.session.dashboard.lifecycle_counting', count: this.countingCount() },
    { status: InventorySessionStatus.REVIEW, icon: 'eye', labelKey: 'inventory.session.status_review', descKey: 'inventory.session.dashboard.lifecycle_review', count: this.reviewCount() },
    { status: InventorySessionStatus.APPROVED, icon: 'check-circle-2', labelKey: 'inventory.session.status_approved', descKey: 'inventory.session.dashboard.lifecycle_approved', count: this.approvedCount() },
    { status: InventorySessionStatus.CANCELLED, icon: 'x-circle', labelKey: 'inventory.session.status_cancelled', descKey: 'inventory.session.dashboard.lifecycle_cancelled', count: this.cancelledCount() },
  ]);

  constructor() {
    this.store.load();
  }

  onCreate(): void {
    if (!this.isAdmin()) return;
    this.router.navigate(['/app/stock/inventory/new']);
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

  progressPercent(session: InventorySessionResponse): number {
    if (!session.lines.length) return 0;
    const counted = session.lines.filter((l) => l.countedQuantity !== null).length;
    return Math.round((counted / session.lines.length) * 100);
  }

  private countByStatus(status: InventorySessionStatus): number {
    return this.store.sessions().filter((s) => s.status === status).length;
  }
}
