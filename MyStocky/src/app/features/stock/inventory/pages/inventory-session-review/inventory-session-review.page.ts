import { ChangeDetectionStrategy, Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { ConfirmModalComponent } from '@shared/ui/confirm-modal.component';
import { ToastService } from '@core/services/toast.service';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { InventorySummaryComponent } from '../../components/inventory-summary/inventory-summary.component';
import { InventoryLineTableComponent } from '../../components/inventory-line-table/inventory-line-table.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';

type ReviewTab = 'all' | 'positive' | 'negative' | 'zero';

@Component({
  selector: 'app-inventory-session-review',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    ConfirmModalComponent, SmpButtonComponent, SmpIconComponent,
    InventorySummaryComponent, InventoryLineTableComponent,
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
        [title]="('inventory.session.review.title' | translate: { num: session()!.sessionNumber })"
        [description]="'inventory.session.review.desc' | translate"
      >
        <a smpButton variant="secondary" [routerLink]="['/app/stock/inventory', sessionId()]">
          <smp-icon name="arrow-left" size="sm" [rtlFlip]="true" />
          {{ 'common.back' | translate }}
        </a>
        <button smpButton variant="danger" type="button" [disabled]="store.saving()" (click)="showCancelConfirm.set(true)">
          <smp-icon name="x-circle" size="sm" />
          {{ 'inventory.session.review.cancel_btn' | translate }}
        </button>
        <button smpButton variant="primary" type="button" [disabled]="store.saving()" (click)="showApproveConfirm.set(true)">
          <smp-icon name="check-circle-2" size="sm" />
          {{ 'inventory.session.review.approve_btn' | translate }}
        </button>
      </app-page-header>

      <div class="impact-banner" role="alert">
        <smp-icon name="alert-triangle" size="sm" />
        <span>{{ 'inventory.session.rule_approval_impact' | translate }}</span>
      </div>

      <app-inventory-summary [session]="session()!" />

      <div class="review-tabs" role="tablist">
        @for (tab of tabs; track tab) {
          <button
            type="button"
            role="tab"
            class="tab-btn"
            [attr.aria-selected]="activeTab() === tab"
            [attr.aria-pressed]="activeTab() === tab"
            [class.active]="activeTab() === tab"
            (click)="activeTab.set(tab)"
          >
            {{ ('inventory.session.review.tab_' + tab) | translate }}
            <span class="tab-count">{{ tabCounts()[tab] }}</span>
          </button>
        }
      </div>

      <section class="table-panel">
        <app-inventory-line-table
          [lines]="filteredLines()"
          [showCountInput]="false"
        />
      </section>
    }

    @if (showApproveConfirm()) {
      <app-confirm-modal
        [isOpen]="showApproveConfirm()"
        [title]="'inventory.session.review.approve_confirm_title' | translate"
        [message]="'inventory.session.review.approve_confirm_msg' | translate"
        [confirmLabel]="'inventory.session.review.approve_btn' | translate"
        [processing]="store.saving()"
        (confirm)="onApprove()"
        (cancel)="showApproveConfirm.set(false)"
      />
    }

    @if (showCancelConfirm()) {
      <div class="cancel-modal-overlay" (click)="closeCancelReason()">
        <div class="cancel-modal" (click)="$event.stopPropagation()" role="dialog" aria-modal="true">
          <h3>{{ 'inventory.session.review.cancel_confirm_title' | translate }}</h3>
          <p>{{ 'inventory.session.review.cancel_confirm_msg' | translate }}</p>
          <label class="cancel-reason-field">
            <span>{{ 'inventory.session.action.cancel_reason_optional' | translate }}</span>
            <input
              name="cancelReason"
              [(ngModel)]="cancelReason"
              [placeholder]="'inventory.session.action.cancel_reason_optional' | translate"
              (keydown.enter)="onCancel()"
            />
          </label>
          <div class="cancel-modal-actions">
            <button smpButton variant="secondary" type="button" [disabled]="store.saving()" (click)="closeCancelReason()">
              {{ 'common.back' | translate }}
            </button>
            <button smpButton variant="danger" type="button" [loading]="store.saving()" [disabled]="store.saving()" (click)="onCancel()">
              {{ 'inventory.session.review.cancel_btn' | translate }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [`
    :host { display: block; }

    .impact-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      margin-bottom: 12px;
      border: 1px solid color-mix(in srgb, var(--smp-warning) 40%, var(--smp-border));
      border-radius: var(--smp-radius-md);
      background: var(--smp-warning-soft);
      color: var(--smp-warning-deep, var(--smp-warning));
      font-size: 0.84rem;
    }

    .review-tabs {
      display: flex;
      gap: 4px;
      margin: 14px 0 10px;
      border-bottom: 1px solid var(--smp-border);
      overflow-x: auto;
    }

    .tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 9px 14px;
      border: none;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      background: transparent;
      color: var(--smp-muted);
      cursor: pointer;
      font-size: 0.85rem;
      font-weight: 500;
      white-space: nowrap;
      transition: color 0.14s ease, border-color 0.14s ease;
    }

    .tab-btn:hover { color: var(--smp-text); }

    .tab-btn:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
    }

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

    .table-panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    .cancel-modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 2000;
      display: grid;
      place-items: center;
      padding: 20px;
      background: rgba(15, 23, 42, 0.45);
    }

    .cancel-modal {
      width: min(440px, 100%);
      max-height: calc(100dvh - 32px);
      overflow-y: auto;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      padding: 20px;
      display: grid;
      gap: 12px;
    }

    .cancel-modal h3 {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .cancel-modal p {
      margin: 0;
      color: var(--smp-muted);
      line-height: 1.45;
      font-size: 0.86rem;
    }

    .cancel-reason-field {
      display: grid;
      gap: 6px;
      color: var(--smp-text-secondary);
      font-size: 0.82rem;
      font-weight: 500;
    }

    .cancel-reason-field input {
      box-sizing: border-box;
      width: 100%;
      height: 36px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      padding: 0 10px;
      font-size: 0.86rem;
      outline: 0;
    }

    .cancel-reason-field input:focus {
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }

    .cancel-modal-actions {
      display: flex;
      gap: 8px;
      justify-content: flex-end;
      margin-top: 4px;
    }
  `],
})
export class InventorySessionReviewPage {
  protected readonly store = inject(InventorySessionStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly error = signal<string | null>(null);
  readonly activeTab = signal<ReviewTab>('all');
  readonly showApproveConfirm = signal(false);
  readonly showCancelConfirm = signal(false);
  cancelReason = '';

  readonly tabs: ReviewTab[] = ['all', 'positive', 'negative', 'zero'];
  readonly sessionId = signal<string>('');

  readonly session = computed(() => this.store.selectedSession());

  readonly filteredLines = computed(() => {
    const lines = this.session()?.lines ?? [];
    const tab = this.activeTab();
    switch (tab) {
      case 'positive': return lines.filter(l => l.countedQuantity !== null && l.difference! > 0);
      case 'negative': return lines.filter(l => l.countedQuantity !== null && l.difference! < 0);
      case 'zero': return lines.filter(l => l.countedQuantity === null || l.difference === 0);
      default: return lines;
    }
  });

  readonly tabCounts = computed(() => {
    const lines = this.session()?.lines ?? [];
    return {
      all: lines.length,
      positive: lines.filter(l => l.countedQuantity !== null && l.difference! > 0).length,
      negative: lines.filter(l => l.countedQuantity !== null && l.difference! < 0).length,
      zero: lines.filter(l => l.countedQuantity === null || l.difference === 0).length,
    };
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

  onApprove(): void {
    if (this.store.saving()) return;
    this.store.approve(this.sessionId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.showApproveConfirm.set(false);
        this.toast.success(this.translate.instant('inventory.session.toast.approved'));
        this.router.navigate(['/app/stock/inventory', this.sessionId()]);
      },
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.approve_error')),
    });
  }

  closeCancelReason(): void {
    this.cancelReason = '';
    this.showCancelConfirm.set(false);
  }

  onCancel(): void {
    if (this.store.saving()) return;
    const reason = this.cancelReason.trim();
    this.closeCancelReason();
    this.store.cancel(this.sessionId(), reason || undefined).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toast.success(this.translate.instant('inventory.session.toast.cancelled'));
        this.router.navigate(['/app/stock/inventory', this.sessionId()]);
      },
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.cancel_error')),
    });
  }
}
