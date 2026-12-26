import { ChangeDetectionStrategy, Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthSessionService } from '@core/services/auth-session.service';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { ConfirmModalComponent } from '@shared/ui/confirm-modal.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { ToastService } from '@core/services/toast.service';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryStatusBadgeComponent } from '../../components/inventory-status-badge/inventory-status-badge.component';
import { InventoryLineTableComponent } from '../../components/inventory-line-table/inventory-line-table.component';

interface TimelineStepItem {
  key: string;
  number: number;
  title: string;
  date?: string;
  completed: boolean;
  current: boolean;
}

@Component({
  selector: 'app-inventory-session-detail',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    SkeletonListComponent, ErrorStateComponent,
    ConfirmModalComponent, SmpButtonComponent, SmpIconComponent,
    InventoryStatusBadgeComponent, InventoryLineTableComponent,
  ],
  template: `
    @if (store.loading()) {
      <app-skeleton-list variant="table-row" [rows]="6" />
    } @else if (error() || store.error()) {
      <app-error-state
        [title]="'inventory.session.error.load_detail' | translate"
        [description]="error() ?? store.error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="retry()"
      />
    } @else if (session()) {
      <header class="detail-header">
        <div class="header-copy">
          <a class="back-link" routerLink="/app/stock/inventory">
            <smp-icon name="arrow-left" size="xs" [rtlFlip]="true" />
            <span>{{ 'inventory.session.backToList' | translate }}</span>
          </a>
          <div class="header-identity">
            <h1 class="session-title">{{ session()!.sessionNumber }}</h1>
            <app-inventory-status-badge
              [status]="session()!.status"
              [label]="statusLabel()"
            />
          </div>
          <p class="session-desc">{{ 'inventory.session.detail.desc' | translate }}</p>
        </div>

        <div class="header-actions">
          <a smpButton variant="secondary" size="sm" [routerLink]="['/app/stock/inventory', session()!.id, 'variances']">
            <smp-icon name="scale" size="xs" />
            {{ 'inventory.session.variances.open_link' | translate }}
          </a>
          <a smpButton variant="secondary" size="sm" [routerLink]="['/app/stock/inventory', session()!.id, 'documents']">
            <smp-icon name="file-text" size="xs" />
            {{ 'inventory.session.documents.open_link' | translate }}
          </a>

          @if (isAdmin()) {
            @if (session()!.status === InventorySessionStatus.DRAFT) {
              <button smpButton variant="primary" size="sm" type="button" [loading]="store.saving()" [disabled]="store.saving()" (click)="onOpen()">
                <smp-icon name="play" size="xs" />
                {{ 'inventory.session.action.start_count' | translate }}
              </button>
            }
            @if (session()!.status === InventorySessionStatus.OPEN || session()!.status === InventorySessionStatus.COUNTING) {
              <a smpButton variant="primary" size="sm" [routerLink]="['/app/stock/inventory', session()!.id, 'count']">
                <smp-icon name="clipboard-list" size="xs" />
                {{ 'inventory.session.action.count' | translate }}
              </a>
            }
            @if (session()!.status === InventorySessionStatus.COUNTING) {
              @if (allCounted()) {
                <button smpButton variant="primary" size="sm" type="button" [loading]="store.saving()" [disabled]="store.saving()" (click)="onSubmit()">
                  <smp-icon name="check" size="xs" />
                  {{ 'inventory.session.action.save_count' | translate }}
                </button>
              } @else {
                <span class="progress-hint" [title]="'inventory.session.detail.counting_incomplete_hint' | translate">
                  <smp-icon name="clock" size="xs" />
                  {{ countedCount() }} / {{ session()!.lines.length }} {{ 'inventory.session.detail.counted_hint' | translate }}
                </span>
              }
            }
            @if (session()!.status === InventorySessionStatus.REVIEW) {
              <a smpButton variant="primary" size="sm" [routerLink]="['/app/stock/inventory', session()!.id, 'review']">
                <smp-icon name="check-circle-2" size="xs" />
                {{ 'inventory.session.action.review' | translate }}
              </a>
            }
            @if (canCancel()) {
              <button smpButton variant="danger" size="sm" type="button" [loading]="store.saving()" [disabled]="store.saving()" (click)="onCancel()">
                <smp-icon name="x-circle" size="xs" />
                {{ 'inventory.session.action.cancel' | translate }}
              </button>
            }
          }
        </div>
      </header>

      <section class="detail-kpis">
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.detail.kpi_expected' | translate }}</span>
          <strong class="kpi-value">{{ session()!.totalExpected | number }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.detail.kpi_counted' | translate }}</span>
          <strong class="kpi-value">{{ session()!.totalCounted | number }}</strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.detail.kpi_difference' | translate }}</span>
          <strong class="kpi-value" [ngClass]="diffTextClass()">
            {{ session()!.totalDifference > 0 ? '+' : '' }}{{ session()!.totalDifference | number }}
          </strong>
        </div>
        <div class="kpi-cell">
          <span class="kpi-label">{{ 'inventory.session.detail.lines_count' | translate }}</span>
          <strong class="kpi-value">{{ countedCount() }} / {{ session()!.lines.length }}</strong>
        </div>
      </section>

      <div class="detail-layout">
        <div class="detail-main">
          <section class="section-card lines-card">
            <div class="section-header">
              <div class="section-header-title">
                <h3>{{ 'inventory.session.detail.lines_title' | translate }}</h3>
                <span class="section-count">{{ filteredLines().length }} / {{ session()!.lines.length }}</span>
              </div>

              @if (availableLocations().length > 1) {
                <select
                  class="loc-select"
                  [ngModel]="selectedLocationFilter()"
                  (ngModelChange)="selectedLocationFilter.set($event)"
                >
                  <option value="ALL">{{ 'inventory.session.detail.filter_all_locations' | translate }} ({{ session()!.lines.length }})</option>
                  @for (loc of availableLocations(); track loc) {
                    <option [value]="loc">{{ loc }} ({{ getLocationLineCount(loc) }})</option>
                  }
                </select>
              }
            </div>

            @if (filteredLines().length === 0) {
              <div class="empty-lines">
                <smp-icon name="clipboard-list" size="xl" />
                <h4>{{ 'inventory.session.detail.empty_lines_title' | translate }}</h4>
                <p>{{ 'inventory.session.detail.empty_lines_desc' | translate }}</p>
              </div>
            } @else {
              <app-inventory-line-table
                [lines]="filteredLines()"
                [showCountInput]="false"
              />
            }
          </section>
        </div>

        <aside class="detail-sidebar">
          <section class="section-card">
            <div class="section-header">
              <h3>{{ 'inventory.session.detail.timeline_title' | translate }}</h3>
            </div>

            @if (isCancelled()) {
              <div class="cancelled-banner" role="alert">
                <div class="cancelled-head">
                  <smp-icon name="x-circle" size="sm" />
                  <span>{{ 'inventory.session.status_cancelled' | translate }}</span>
                </div>
                @if (session()!.cancelledAt) {
                  <div class="cancelled-date">{{ session()!.cancelledAt | date:'medium' }}</div>
                }
                @if (session()!.cancelReason) {
                  <div class="cancelled-reason">
                    <strong>{{ 'inventory.session.review.reason_label' | translate }} :</strong> {{ session()!.cancelReason }}
                  </div>
                }
              </div>
            }

            <ol class="vertical-timeline">
              @for (step of timelineSteps(); track step.key; let last = $last) {
                <li
                  class="v-step"
                  [class.completed]="step.completed"
                  [class.current]="step.current"
                  [class.disabled]="!step.completed && !step.current"
                >
                  <div class="v-step-marker-col">
                    <span class="v-step-marker">
                      @if (step.completed) {
                        <smp-icon name="check" size="xs" />
                      } @else {
                        {{ step.number }}
                      }
                    </span>
                    @if (!last) {
                      <span class="v-step-line" [class.active]="step.completed"></span>
                    }
                  </div>
                  <div class="v-step-content">
                    <span class="v-step-title">{{ step.title }}</span>
                    @if (step.date) {
                      <span class="v-step-desc">{{ step.date | date:'short' }}</span>
                    }
                  </div>
                </li>
              }
            </ol>
          </section>

          <section class="section-card">
            <div class="section-header">
              <h3>{{ 'inventory.session.sessionInfo' | translate }}</h3>
            </div>
            <div class="info-grid">
              <div class="info-row">
                <span class="info-label">{{ 'inventory.session.col_scope' | translate }}</span>
                <span class="info-value">{{ scopeLabel() }}</span>
              </div>
              <div class="info-row">
                <span class="info-label">{{ 'inventory.session.col_user' | translate }}</span>
                <span class="info-value">{{ session()!.createdByName || session()!.createdBy }}</span>
              </div>
              <div class="info-row">
                <span class="info-label">{{ 'inventory.session.col_date' | translate }}</span>
                <span class="info-value tabular">{{ session()!.createdAt | date:'medium' }}</span>
              </div>
              @if (session()!.approvedAt) {
                <div class="info-row">
                  <span class="info-label">{{ 'inventory.session.detail.timeline_approved' | translate }}</span>
                  <span class="info-value text-success tabular">{{ session()!.approvedAt | date:'medium' }}</span>
                </div>
              }
              @if (session()!.cancelledAt) {
                <div class="info-row">
                  <span class="info-label">{{ 'inventory.session.status_cancelled' | translate }}</span>
                  <span class="info-value text-danger tabular">{{ session()!.cancelledAt | date:'medium' }}</span>
                </div>
              }
              @if (session()!.cancelReason) {
                <div class="info-row info-row-full">
                  <span class="info-label">{{ 'inventory.session.review.reason_label' | translate }}</span>
                  <span class="info-value text-danger">{{ session()!.cancelReason }}</span>
                </div>
              }
              @if (session()!.notes) {
                <div class="info-row info-row-full">
                  <span class="info-label">{{ 'inventory.session.notes' | translate }}</span>
                  <span class="info-value info-notes">{{ session()!.notes }}</span>
                </div>
              }
            </div>
          </section>
        </aside>
      </div>
    }

    <app-confirm-modal
      [isOpen]="showConfirmSubmit()"
      [title]="'inventory.session.count.confirm_title' | translate"
      [message]="'inventory.session.count.confirm_msg' | translate"
      tone="warning"
      [confirmLabel]="'inventory.session.count.submit_btn' | translate"
      [cancelLabel]="'common.cancel' | translate"
      [processing]="store.saving()"
      (confirm)="confirmSubmit()"
      (cancel)="showConfirmSubmit.set(false)"
    />

    @if (showCancelModal()) {
      <div class="modal-overlay" (click)="closeCancelModal()">
        <div class="modal-card" role="dialog" aria-modal="true" (click)="$event.stopPropagation()">
          <h3>{{ 'inventory.session.review.cancel_confirm_title' | translate }}</h3>
          <p>{{ 'inventory.session.review.cancel_confirm_msg' | translate }}</p>
          <label class="modal-field">
            <span>{{ 'inventory.session.action.cancel_reason_optional' | translate }}</span>
            <input
              type="text"
              class="modal-input"
              name="detailCancelReason"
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

    .detail-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
      flex-wrap: wrap;
      padding: 14px 16px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .header-copy { display: grid; gap: 4px; min-width: 0; }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 0.8rem;
      color: var(--smp-muted);
      text-decoration: none;
      width: fit-content;
    }

    .back-link:hover { color: var(--smp-primary); }

    .header-identity {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .session-title {
      margin: 0;
      font-size: clamp(1.18rem, 1.6vw, 1.4rem);
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
    }

    .session-desc {
      margin: 0;
      font-size: 0.84rem;
      color: var(--smp-muted);
    }

    .header-actions {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 8px;
    }

    .progress-hint {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      font-size: 0.8rem;
      font-variant-numeric: tabular-nums;
    }

    .detail-kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      margin-bottom: 14px;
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
    .kpi-value {
      font-size: 1.45rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
      line-height: 1.15;
    }

    .diff-ok { color: var(--smp-success-deep, var(--smp-success)); }
    .diff-warn { color: var(--smp-warning-deep, var(--smp-warning)); }
    .diff-bad { color: var(--smp-danger); }

    .detail-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: 14px;
      align-items: start;
    }

    .section-card {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      padding: 14px 16px;
    }

    .lines-card {
      padding: 0;
      overflow: hidden;
    }

    .lines-card .section-header {
      padding: 12px 16px;
      margin-bottom: 0;
      border-bottom: 1px solid var(--smp-border);
    }

    .section-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .section-header-title {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .section-header h3 {
      margin: 0;
      font-size: 0.92rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .section-count {
      font-size: 0.78rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .loc-select {
      box-sizing: border-box;
      height: 36px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.84rem;
    }

    .empty-lines {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 6px;
      padding: 36px 16px;
      color: var(--smp-muted);
    }

    .empty-lines h4 { margin: 4px 0 0; font-size: 0.94rem; color: var(--smp-text); }
    .empty-lines p { margin: 0; font-size: 0.84rem; }

    .detail-sidebar { display: grid; gap: 12px; }

    .cancelled-banner {
      display: grid;
      gap: 4px;
      padding: 10px 12px;
      margin-bottom: 12px;
      border: 1px solid color-mix(in srgb, var(--smp-danger) 35%, var(--smp-border));
      border-radius: 6px;
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      font-size: 0.82rem;
    }

    .cancelled-head {
      display: flex;
      align-items: center;
      gap: 6px;
      font-weight: 600;
    }

    .cancelled-date { font-size: 0.76rem; opacity: 0.9; }
    .cancelled-reason { line-height: 1.4; }

    .vertical-timeline {
      list-style: none;
      margin: 0;
      padding: 0;
    }

    .v-step {
      display: flex;
      align-items: flex-start;
      gap: 10px;
      min-height: 44px;
    }

    .v-step-marker-col {
      display: flex;
      flex-direction: column;
      align-items: center;
      align-self: stretch;
      width: 24px;
    }

    .v-step-marker {
      width: 24px;
      height: 24px;
      border-radius: 4px;
      border: 1px solid var(--smp-border);
      background: var(--smp-surface);
      display: grid;
      place-items: center;
      font-size: 0.72rem;
      font-weight: 700;
      color: var(--smp-muted);
      flex-shrink: 0;
    }

    .v-step.completed .v-step-marker {
      background: var(--smp-success-soft);
      border-color: color-mix(in srgb, var(--smp-success) 35%, var(--smp-border));
      color: var(--smp-success-deep, var(--smp-success));
    }

    .v-step.current .v-step-marker {
      background: var(--smp-primary);
      border-color: var(--smp-primary);
      color: #fff;
    }

    .v-step-line {
      width: 1px;
      flex: 1;
      background: var(--smp-border);
      margin: 3px 0;
    }

    .v-step-line.active {
      background: var(--smp-success);
    }

    .v-step-content {
      display: grid;
      gap: 2px;
      padding-bottom: 12px;
    }

    .v-step-title {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .v-step.disabled .v-step-title {
      color: var(--smp-muted);
      font-weight: 500;
    }

    .v-step-desc {
      font-size: 0.75rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .info-grid { display: grid; gap: 10px; }

    .info-row {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }

    .info-row:last-child { border-bottom: none; padding-bottom: 0; }
    .info-row-full { flex-direction: column; gap: 4px; }
    .info-label { font-size: 0.8rem; color: var(--smp-muted); }
    .info-value { font-size: 0.82rem; font-weight: 500; color: var(--smp-text); text-align: end; }
    .info-row-full .info-value { text-align: start; }
    .info-notes { font-weight: 400; color: var(--smp-text-secondary); line-height: 1.45; }
    .tabular { font-variant-numeric: tabular-nums; }
    .text-success { color: var(--smp-success-deep, var(--smp-success)); font-weight: 600; }
    .text-danger { color: var(--smp-danger); font-weight: 600; }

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

    .modal-card h3 { margin: 0; font-size: 1.05rem; font-weight: 600; color: var(--smp-text); }
    .modal-card p { margin: 0; font-size: 0.86rem; color: var(--smp-muted); line-height: 1.45; }
    .modal-field { display: grid; gap: 6px; font-size: 0.82rem; font-weight: 500; color: var(--smp-text-secondary); }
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
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }

    @media (max-width: 960px) {
      .detail-layout { grid-template-columns: 1fr; }
    }

    @media (max-width: 720px) {
      .detail-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-cell:nth-child(2) { border-inline-end: none; }
      .kpi-cell:nth-child(1),
      .kpi-cell:nth-child(2) { border-bottom: 1px solid var(--smp-border); }
      .header-actions { justify-content: flex-start; }
    }
  `],
})
export class InventorySessionDetailPage {
  protected readonly store = inject(InventorySessionStore);
  private readonly route = inject(ActivatedRoute);
  protected readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly authSession = inject(AuthSessionService);
  readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  readonly error = signal<string | null>(null);
  readonly sessionId = signal<string>('');
  readonly session = computed(() => this.store.selectedSession());
  readonly InventorySessionStatus = InventorySessionStatus;
  readonly showConfirmSubmit = signal<boolean>(false);
  readonly showCancelModal = signal<boolean>(false);
  cancelReason = '';
  readonly selectedLocationFilter = signal<string>('ALL');

  readonly statusLabel = computed(() => {
    const s = this.session()?.status;
    if (!s) return '';
    return this.translate.instant(`inventory.session.status_${s.toLowerCase()}`);
  });

  readonly scopeLabel = computed(() => {
    const s = this.session();
    if (!s) return '';
    if (s.scope === 'LOCATION') {
      return s.scopeLocationCode
        ? `${this.translate.instant('inventory.session.scope_location')} · ${s.scopeLocationCode}`
        : this.translate.instant('inventory.session.scope_location');
    }
    return this.translate.instant('inventory.session.scope_full');
  });

  readonly allCounted = computed(() => {
    const lines = this.session()?.lines ?? [];
    return lines.length > 0 && lines.every(l => l.countedQuantity !== null);
  });

  readonly countedCount = computed(() =>
    (this.session()?.lines ?? []).filter(l => l.countedQuantity !== null).length,
  );

  readonly isCancelled = computed(() => this.session()?.status === InventorySessionStatus.CANCELLED);

  readonly availableLocations = computed(() => {
    const lines = this.session()?.lines ?? [];
    const set = new Set<string>();
    lines.forEach(l => {
      if (l.locationCode) set.add(l.locationCode);
    });
    return Array.from(set).sort();
  });

  readonly filteredLines = computed(() => {
    const lines = this.session()?.lines ?? [];
    const filter = this.selectedLocationFilter();
    if (filter === 'ALL') return lines;
    return lines.filter(l => l.locationCode === filter);
  });

  readonly timelineSteps = computed<TimelineStepItem[]>(() => {
    const s = this.session();
    if (!s) return [];

    const statusLevels: Record<string, number> = {
      [InventorySessionStatus.DRAFT]: 1,
      [InventorySessionStatus.OPEN]: 2,
      [InventorySessionStatus.COUNTING]: 3,
      [InventorySessionStatus.REVIEW]: 4,
      [InventorySessionStatus.APPROVED]: 5,
    };

    const currentLevel = statusLevels[s.status] ?? 0;

    return [
      {
        key: 'created',
        number: 1,
        title: this.translate.instant('inventory.session.detail.timeline_created'),
        date: s.createdAt,
        completed: s.status !== InventorySessionStatus.DRAFT || !!s.createdAt,
        current: s.status === InventorySessionStatus.DRAFT,
      },
      {
        key: 'opened',
        number: 2,
        title: this.translate.instant('inventory.session.detail.timeline_opened'),
        date: s.startedAt,
        completed: currentLevel > 2,
        current: s.status === InventorySessionStatus.OPEN,
      },
      {
        key: 'counted',
        number: 3,
        title: this.translate.instant('inventory.session.detail.timeline_counted'),
        date: s.completedAt,
        completed: currentLevel > 3,
        current: s.status === InventorySessionStatus.COUNTING,
      },
      {
        key: 'submitted',
        number: 4,
        title: this.translate.instant('inventory.session.detail.timeline_submitted'),
        date: s.completedAt,
        completed: currentLevel >= 5,
        current: s.status === InventorySessionStatus.REVIEW,
      },
      {
        key: 'approved',
        number: 5,
        title: this.translate.instant('inventory.session.detail.timeline_approved'),
        date: s.approvedAt,
        completed: s.status === InventorySessionStatus.APPROVED,
        current: s.status === InventorySessionStatus.APPROVED,
      },
    ];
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

  getLocationLineCount(locationCode: string): number {
    return (this.session()?.lines ?? []).filter(l => l.locationCode === locationCode).length;
  }

  canCancel(): boolean {
    const s = this.session();
    if (!s) return false;
    return s.status === InventorySessionStatus.DRAFT
      || s.status === InventorySessionStatus.OPEN
      || s.status === InventorySessionStatus.COUNTING
      || s.status === InventorySessionStatus.REVIEW;
  }

  diffTextClass(): string {
    const d = this.session()?.totalDifference ?? 0;
    if (d === 0) return 'diff-ok';
    if (Math.abs(d) < 10) return 'diff-warn';
    return 'diff-bad';
  }

  onOpen(): void {
    if (this.store.saving()) return;
    this.store.open(this.sessionId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.toast.success(this.translate.instant('inventory.session.toast.opened')),
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.open_error')),
    });
  }

  onSubmit(): void {
    if (!this.allCounted() || this.store.saving()) return;
    this.showConfirmSubmit.set(true);
  }

  confirmSubmit(): void {
    if (this.store.saving() || !this.allCounted()) return;
    this.showConfirmSubmit.set(false);
    this.store.submit(this.sessionId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.toast.success(this.translate.instant('inventory.session.toast.submitted')),
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.submit_error')),
    });
  }

  onCancel(): void {
    if (this.store.saving()) return;
    this.cancelReason = '';
    this.showCancelModal.set(true);
  }

  closeCancelModal(): void {
    this.cancelReason = '';
    this.showCancelModal.set(false);
  }

  confirmCancel(): void {
    if (this.store.saving()) return;
    const reason = this.cancelReason.trim();
    this.closeCancelModal();
    this.store.cancel(this.sessionId(), reason || undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => this.toast.success(this.translate.instant('inventory.session.toast.cancelled')),
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.cancel_error')),
    });
  }
}
