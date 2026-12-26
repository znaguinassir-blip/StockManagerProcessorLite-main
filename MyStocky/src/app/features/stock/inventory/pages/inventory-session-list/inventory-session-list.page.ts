import { ChangeDetectionStrategy, Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { ToastService } from '@core/services/toast.service';
import { AuthSessionService } from '@core/services/auth-session.service';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionResponse } from '../../models/inventory-session.model';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryScope } from '../../models/inventory-scope.enum';
import { InventoryStatusBadgeComponent } from '../../components/inventory-status-badge/inventory-status-badge.component';
import { InventoryDifferenceChipComponent } from '../../components/inventory-difference-chip/inventory-difference-chip.component';
import { InventoryNavComponent } from '../../components/inventory-nav/inventory-nav.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';

@Component({
  selector: 'app-inventory-session-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    InventoryStatusBadgeComponent, InventoryDifferenceChipComponent,
    InventoryNavComponent, SmpButtonComponent, SmpIconComponent,
  ],
  template: `
    <app-page-header
      [title]="'inventory.session.title' | translate"
      [subtitle]="'inventory.session.subtitle' | translate"
      [description]="(isAdmin() ? 'inventory.session.desc' : 'inventory.session.desc_agent') | translate"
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
        <button
          smpButton
          variant="primary"
          type="button"
          data-stock-action="create-inventory-session"
          (click)="onCreate()"
        >
          <smp-icon name="plus" size="sm" />
          {{ 'inventory.session.create_btn' | translate }}
        </button>
      }
    </app-page-header>

    <app-inventory-nav />

    <section class="toolbar-panel">
      <div class="toolbar-row">
        <div class="search-box" role="search" [attr.aria-label]="'inventory.session.search_label' | translate">
          <smp-icon class="search-icon" name="search" size="sm" />
          <input
            type="text"
            class="search-input"
            [placeholder]="'common.search' | translate"
            [attr.aria-label]="'inventory.session.search_label' | translate"
            [value]="store.search()"
            (input)="store.setSearch($any($event.target).value)"
          />
          @if (store.search()) {
            <button
              type="button"
              class="search-clear"
              [attr.aria-label]="'common.reset' | translate"
              [title]="'common.reset' | translate"
              (click)="store.setSearch('')"
            >
              <smp-icon name="x" size="xs" />
            </button>
          }
        </div>

        <div class="filter-group" role="group" [attr.aria-label]="'inventory.session.filter_status' | translate">
          @for (status of statusFilters; track status.value) {
            <button
              class="seg-btn"
              type="button"
              [attr.aria-pressed]="activeStatusFilter() === status.value"
              [class.active]="activeStatusFilter() === status.value"
              (click)="setStatusFilter(status.value)"
            >
              <span>{{ status.labelKey | translate }}</span>
              <span class="seg-count" [attr.aria-label]="'inventory.session.status_count' | translate:{ count: getStatusCount(status.value) }">
                {{ getStatusCount(status.value) }}
              </span>
            </button>
          }
        </div>
      </div>

      <div class="toolbar-row toolbar-row-secondary">
        <div class="filter-group" role="group" [attr.aria-label]="'inventory.session.filter_scope' | translate">
          <button
            class="seg-btn"
            type="button"
            [attr.aria-pressed]="!activeScopeFilter()"
            [class.active]="!activeScopeFilter()"
            (click)="setScopeFilter('')"
          >{{ 'common.all' | translate }}</button>
          <button
            class="seg-btn"
            type="button"
            [attr.aria-pressed]="activeScopeFilter() === InventoryScope.FULL"
            [class.active]="activeScopeFilter() === InventoryScope.FULL"
            (click)="setScopeFilter(InventoryScope.FULL)"
          >{{ 'inventory.session.scope_full' | translate }}</button>
          <button
            class="seg-btn"
            type="button"
            [attr.aria-pressed]="activeScopeFilter() === InventoryScope.LOCATION"
            [class.active]="activeScopeFilter() === InventoryScope.LOCATION"
            (click)="setScopeFilter(InventoryScope.LOCATION)"
          >{{ 'inventory.session.scope_location' | translate }}</button>
        </div>

        <div class="toolbar-meta">
          <span class="filter-hint">{{ 'inventory.session.filter_page_hint' | translate }}</span>
          @if (activeStatusFilter() || activeScopeFilter() || store.search()) {
            <button smpButton variant="ghost" size="sm" type="button" (click)="clearFilters()">
              <smp-icon name="x" size="xs" />
              {{ 'common.reset' | translate }}
            </button>
          }
        </div>
      </div>
    </section>

    @if (store.loading() && store.sessions().length === 0) {
      <app-skeleton-list variant="table-row" [rows]="6" />
    } @else if (error()) {
      <app-error-state
        [title]="'inventory.session.list_error_title' | translate"
        [description]="error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="retry()"
      />
    } @else if (store.filteredSessions().length === 0) {
      @if (store.sessions().length > 0) {
        <div class="empty-container">
          <smp-icon name="list-filter" size="xl" />
          <h3 class="empty-title">{{ 'inventory.session.list_no_matches_title' | translate }}</h3>
          <p class="empty-desc">{{ 'inventory.session.list_no_matches_desc' | translate }}</p>
          <button smpButton variant="secondary" type="button" (click)="clearFilters()">
            {{ 'common.reset' | translate }}
          </button>
        </div>
      } @else {
        <div class="empty-container">
          <smp-icon name="clipboard-check" size="xl" />
          <h3 class="empty-title">{{ 'inventory.session.list_empty_title' | translate }}</h3>
          <p class="empty-desc">{{ (isAdmin() ? 'inventory.session.list_empty_desc' : 'inventory.session.list_empty_desc_agent') | translate }}</p>
          @if (isAdmin()) {
            <button
              smpButton
              variant="primary"
              type="button"
              data-stock-action="create-inventory-session-empty"
              (click)="onCreate()"
            >
              <smp-icon name="plus" size="sm" />
              {{ 'inventory.session.create_btn' | translate }}
            </button>
          }
        </div>
      }
    } @else {
      <section class="table-panel">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>{{ 'inventory.session.col_session' | translate }}</th>
                <th>{{ 'inventory.session.col_status' | translate }}</th>
                <th>{{ 'inventory.session.col_scope' | translate }}</th>
                <th>{{ 'inventory.session.col_progress' | translate }}</th>
                <th class="num">{{ 'inventory.session.col_difference' | translate }}</th>
                <th>{{ 'inventory.session.col_date' | translate }}</th>
                <th class="actions-col">{{ 'inventory.session.col_actions' | translate }}</th>
              </tr>
            </thead>
            <tbody>
              @for (session of store.filteredSessions(); track session.id) {
                <tr>
                  <td>
                    <a class="session-num" [routerLink]="['/app/stock/inventory', session.id]">
                      {{ session.sessionNumber }}
                    </a>
                    <div class="row-sub">{{ session.createdByName || session.createdBy }}</div>
                  </td>
                  <td>
                    <app-inventory-status-badge
                      [status]="session.status"
                      [label]="statusLabel(session.status)"
                    />
                  </td>
                  <td>
                    <span class="scope-text">{{ scopeLabel(session) }}</span>
                    @if (session.scope === 'LOCATION' && session.scopeLocationCode) {
                      <div class="row-sub">{{ session.scopeLocationCode }}</div>
                    }
                  </td>
                  <td class="progress-cell">
                    <div class="progress-top">
                      <span>{{ getProgressPercent(session) | number:'1.0-0' }}%</span>
                      <span class="row-sub">{{ session.lines.length }} {{ 'inventory.session.col_lines' | translate | lowercase }}</span>
                    </div>
                    <div class="progress-track">
                      <div class="progress-fill" [style.width.%]="getProgressPercent(session)"></div>
                    </div>
                  </td>
                  <td class="num">
                    <app-inventory-difference-chip [difference]="session.totalDifference" />
                  </td>
                  <td class="date-cell">{{ session.createdAt | date:'short' }}</td>
                  <td class="actions-col">
                    <div class="row-actions">
                      @if (session.status === InventorySessionStatus.DRAFT) {
                        <button
                          smpButton
                          variant="primary"
                          size="sm"
                          type="button"
                          [loading]="store.saving()"
                          [disabled]="store.saving()"
                          (click)="onOpen(session)"
                        >
                          <smp-icon name="play" size="xs" />
                          {{ 'inventory.session.action.start_count' | translate }}
                        </button>
                      } @else if (session.status === InventorySessionStatus.OPEN || session.status === InventorySessionStatus.COUNTING) {
                        <a smpButton variant="primary" size="sm" [routerLink]="['/app/stock/inventory', session.id, 'count']">
                          <smp-icon name="clipboard-list" size="xs" />
                          {{ 'inventory.session.action.count' | translate }}
                        </a>
                      } @else if (session.status === InventorySessionStatus.REVIEW) {
                        <a smpButton variant="primary" size="sm" [routerLink]="['/app/stock/inventory', session.id, 'review']">
                          <smp-icon name="check-circle-2" size="xs" />
                          {{ 'inventory.session.action.review' | translate }}
                        </a>
                      }
                      <a
                        smpButton
                        variant="icon"
                        size="sm"
                        [routerLink]="['/app/stock/inventory', session.id]"
                        [attr.aria-label]="'inventory.session.action.view' | translate"
                        [title]="'inventory.session.action.view' | translate"
                      >
                        <smp-icon name="eye" size="sm" />
                      </a>
                      @if (canCancel(session)) {
                        <button
                          smpButton
                          variant="icon"
                          size="sm"
                          type="button"
                          [disabled]="store.saving()"
                          [attr.aria-label]="'inventory.session.action.cancel' | translate"
                          [title]="'inventory.session.action.cancel' | translate"
                          (click)="onCancel(session)"
                        >
                          <smp-icon name="x-circle" size="sm" />
                        </button>
                      }
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }

    @if (store.pagination().total > store.pagination().size) {
      <nav class="session-pagination" [attr.aria-label]="'inventory.session.pagination' | translate">
        <span class="pagination-summary">
          {{ 'inventory.session.page_summary' | translate:{ from: pageStart(), to: pageEnd(), total: store.pagination().total } }}
        </span>
        <div class="pagination-controls">
          <button
            smpButton
            variant="secondary"
            size="sm"
            type="button"
            [attr.aria-label]="'shared.data_table_prev' | translate"
            [disabled]="store.pagination().page <= 0 || store.loading()"
            (click)="goToPage(store.pagination().page - 1)"
          >
            <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
            {{ 'shared.data_table_prev' | translate }}
          </button>
          <span class="pagination-page" aria-live="polite">
            {{ 'shared.data_table_page' | translate:{ page: store.pagination().page + 1, total: pageCount() } }}
          </span>
          <button
            smpButton
            variant="secondary"
            size="sm"
            type="button"
            [attr.aria-label]="'shared.data_table_next' | translate"
            [disabled]="store.pagination().page + 1 >= pageCount() || store.loading()"
            (click)="goToPage(store.pagination().page + 1)"
          >
            {{ 'shared.data_table_next' | translate }}
            <smp-icon name="arrow-right" size="xs" [rtlFlip]="true" />
          </button>
        </div>
      </nav>
    }

    @if (cancelTarget()) {
      <div class="modal-overlay" (click)="closeCancelModal()">
        <div class="modal-card" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <h3>{{ 'inventory.session.review.cancel_confirm_title' | translate }}</h3>
          <p>{{ cancelTarget()!.sessionNumber }} — {{ 'inventory.session.review.cancel_confirm_msg' | translate }}</p>
          <label class="modal-field">
            <span>{{ 'inventory.session.action.cancel_reason_optional' | translate }}</span>
            <input
              type="text"
              class="modal-input"
              name="listCancelReason"
              [(ngModel)]="cancelReason"
              [placeholder]="'inventory.session.action.cancel_reason_optional' | translate"
              (keydown.enter)="confirmCancel()"
            />
          </label>
          <div class="modal-actions">
            <button smpButton variant="secondary" type="button" [disabled]="store.saving()" (click)="closeCancelModal()">
              {{ 'common.back' | translate }}
            </button>
            <button smpButton variant="danger" type="button" [loading]="store.saving()" [disabled]="store.saving()" (click)="confirmCancel()">
              {{ 'inventory.session.action.cancel' | translate }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }

    .toolbar-panel {
      display: grid;
      gap: 10px;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .toolbar-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }

    .toolbar-row-secondary {
      padding-top: 8px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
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
      padding-inline: 34px 34px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.86rem;
    }

    .search-input:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }

    .search-clear {
      position: absolute;
      inset-inline-end: 4px;
      width: 28px;
      height: 28px;
      display: grid;
      place-items: center;
      border: none;
      background: transparent;
      color: var(--smp-muted);
      cursor: pointer;
      border-radius: 4px;
    }

    .search-clear:hover { color: var(--smp-text); background: var(--smp-surface-soft); }

    .filter-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px;
    }

    .seg-btn {
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 32px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-muted);
      font-size: 0.8rem;
      font-weight: 500;
      cursor: pointer;
      white-space: nowrap;
      transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
    }

    .seg-btn:hover {
      color: var(--smp-text);
      background: var(--smp-surface-soft);
    }

    .seg-btn.active {
      background: var(--smp-primary-soft);
      border-color: color-mix(in srgb, var(--smp-primary) 45%, var(--smp-border));
      color: var(--smp-primary);
      font-weight: 600;
    }

    .seg-btn:focus-visible,
    .search-clear:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }

    .seg-count {
      font-size: 0.74rem;
      font-variant-numeric: tabular-nums;
      opacity: 0.8;
    }

    .toolbar-meta {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .filter-hint {
      margin: 0;
      font-size: 0.78rem;
      color: var(--smp-muted);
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
      font-size: 0.86rem;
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

    .session-num {
      font-weight: 600;
      color: var(--smp-text);
      text-decoration: none;
      font-variant-numeric: tabular-nums;
    }

    .session-num:hover {
      color: var(--smp-primary);
      text-decoration: underline;
    }

    .row-sub {
      font-size: 0.76rem;
      color: var(--smp-muted);
      margin-top: 2px;
    }

    .scope-text { color: var(--smp-text-secondary); }

    .progress-cell { min-width: 136px; }

    .progress-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
      font-size: 0.8rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      margin-bottom: 4px;
    }

    .progress-top .row-sub {
      margin-top: 0;
      font-weight: 400;
    }

    .progress-track {
      height: 5px;
      border-radius: 3px;
      background: var(--smp-surface-soft);
      overflow: hidden;
    }

    .progress-fill {
      height: 100%;
      background: var(--smp-primary);
      border-radius: 3px;
    }

    .num {
      text-align: end;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .date-cell {
      font-size: 0.8rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }

    .actions-col {
      text-align: end;
      white-space: nowrap;
    }

    .row-actions {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 6px;
    }

    .empty-container {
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

    .empty-title {
      margin: 4px 0 0;
      font-size: 1rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .empty-desc {
      margin: 0 0 10px;
      font-size: 0.86rem;
      max-width: 40ch;
    }

    .session-pagination {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 12px;
      padding-top: 12px;
      border-top: 1px solid var(--smp-border);
    }

    .pagination-summary,
    .pagination-page {
      font-size: 0.82rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .pagination-controls {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: grid;
      place-items: center;
      padding: 20px;
      background: rgba(15, 23, 42, 0.45);
    }

    .modal-card {
      width: min(440px, 100%);
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      padding: 20px;
      display: grid;
      gap: 12px;
    }

    .modal-card h3 {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .modal-card p {
      margin: 0;
      font-size: 0.86rem;
      color: var(--smp-muted);
      line-height: 1.45;
    }

    .modal-field {
      display: grid;
      gap: 6px;
      font-size: 0.82rem;
      font-weight: 500;
      color: var(--smp-text-secondary);
    }

    .modal-input {
      box-sizing: border-box;
      width: 100%;
      height: 36px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.86rem;
    }

    .modal-input:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }

    .modal-actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 4px;
    }

    @media (max-width: 768px) {
      .search-box { max-width: none; }
      .session-pagination { align-items: stretch; }
      .pagination-controls { justify-content: space-between; width: 100%; }
    }
  `],
})
export class InventorySessionListPage {
  readonly store = inject(InventorySessionStore);
  private readonly authSession = inject(AuthSessionService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly error = signal<string | null>(null);
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');
  readonly activeStatusFilter = signal<string>('');
  readonly activeScopeFilter = signal<string>('');
  readonly cancelTarget = signal<InventorySessionResponse | null>(null);
  cancelReason = '';

  readonly InventorySessionStatus = InventorySessionStatus;
  readonly InventoryScope = InventoryScope;

  readonly statusFilters = [
    { value: '', labelKey: 'common.all' },
    { value: 'DRAFT', labelKey: 'inventory.session.status_draft' },
    { value: 'OPEN', labelKey: 'inventory.session.status_open' },
    { value: 'COUNTING', labelKey: 'inventory.session.status_counting' },
    { value: 'REVIEW', labelKey: 'inventory.session.status_review' },
    { value: 'APPROVED', labelKey: 'inventory.session.status_approved' },
    { value: 'CANCELLED', labelKey: 'inventory.session.status_cancelled' },
  ];

  constructor() {
    this.store.load();
  }

  retry(): void {
    this.error.set(null);
    this.store.load();
  }

  onCreate(): void {
    if (!this.isAdmin()) return;
    this.router.navigate(['/app/stock/inventory/new']);
  }

  onOpen(session: InventorySessionResponse): void {
    if (this.store.saving()) return;
    this.store.open(session.id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.toast.success(this.translate.instant('inventory.session.toast.opened')),
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.open_error')),
    });
  }

  onCancel(session: InventorySessionResponse): void {
    if (this.store.saving()) return;
    this.cancelReason = '';
    this.cancelTarget.set(session);
  }

  closeCancelModal(): void {
    this.cancelReason = '';
    this.cancelTarget.set(null);
  }

  confirmCancel(): void {
    const target = this.cancelTarget();
    if (!target || this.store.saving()) return;
    const reason = this.cancelReason.trim();
    this.closeCancelModal();
    this.store.cancel(target.id, reason || undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.toast.success(this.translate.instant('inventory.session.toast.cancelled')),
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.cancel_error')),
    });
  }

  canCancel(session: InventorySessionResponse): boolean {
    return session.status === InventorySessionStatus.OPEN
      || session.status === InventorySessionStatus.COUNTING
      || session.status === InventorySessionStatus.REVIEW
      || session.status === InventorySessionStatus.DRAFT;
  }

  scopeLabel(session: InventorySessionResponse): string {
    return this.translate.instant(
      session.scope === 'LOCATION'
        ? 'inventory.session.scope_location'
        : 'inventory.session.scope_full',
    );
  }

  statusLabel(status: InventorySessionStatus): string {
    return this.translate.instant(`inventory.session.status_${status.toLowerCase()}`);
  }

  setStatusFilter(status: string): void {
    this.activeStatusFilter.set(status);
    this.store.setFilters({
      ...this.store.filters(),
      status: (status as InventorySessionStatus) || undefined,
    });
  }

  clearFilters(): void {
    this.activeStatusFilter.set('');
    this.activeScopeFilter.set('');
    this.store.setSearch('');
    this.store.setFilters({});
  }

  setScopeFilter(scope: string): void {
    this.activeScopeFilter.set(scope);
    this.store.setFilters({
      ...this.store.filters(),
      scope: (scope as InventoryScope) || undefined,
    });
  }

  pageCount(): number {
    const pagination = this.store.pagination();
    return pagination.size > 0 ? Math.max(1, Math.ceil(pagination.total / pagination.size)) : 1;
  }

  pageStart(): number {
    const { page, size, total } = this.store.pagination();
    return total > 0 ? Math.min(page * size + 1, total) : 0;
  }

  pageEnd(): number {
    const { page, size, total } = this.store.pagination();
    return Math.min((page + 1) * size, total);
  }

  goToPage(page: number): void {
    if (page < 0 || page >= this.pageCount() || page === this.store.pagination().page || this.store.loading()) return;
    this.store.setPage(page);
    this.store.load();
  }

  getStatusCount(status: string): number {
    if (!status) return this.store.sessions().length;
    return this.store.sessions().filter(s => s.status === status).length;
  }

  getProgressPercent(session: InventorySessionResponse): number {
    if (!session.totalExpected || session.totalExpected === 0) return 0;
    return Math.min(100, (session.totalCounted / session.totalExpected) * 100);
  }
}
