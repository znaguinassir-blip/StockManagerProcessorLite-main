import { ChangeDetectionStrategy, Component, inject, signal, computed, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { PageHeaderComponent } from '@shared/ui/page-header.component';
import { SkeletonListComponent } from '@shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '@shared/ui/error-state.component';
import { ToastService } from '@core/services/toast.service';
import { ConfirmModalComponent } from '@shared/ui/confirm-modal.component';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { InventorySessionStore } from '../../stores/inventory-session.store';
import { RecordCountRequest } from '../../models/inventory-session.model';
import { InventoryLineTableComponent } from '../../components/inventory-line-table/inventory-line-table.component';
import { LocationSelectorComponent } from '../../../../../shared/business-selectors/location-selector/location-selector.component';

type CountLineFilter = 'all' | 'uncounted' | 'counted' | 'variance';

@Component({
  selector: 'app-inventory-session-count',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent, ErrorStateComponent,
    InventoryLineTableComponent, ConfirmModalComponent, LocationSelectorComponent,
    SmpButtonComponent, SmpIconComponent,
  ],
  template: `
    @if (store.loading()) {
      <app-skeleton-list variant="table-row" [rows]="10" />
    } @else if (error()) {
      <app-error-state
        [title]="'inventory.session.error.load_detail' | translate"
        [description]="error()!"
        [retryLabel]="'inventory.session.retry' | translate"
        (retry)="retry()"
      />
    } @else if (session()) {
      <app-page-header
        [title]="('inventory.session.count.title' | translate: { num: session()!.sessionNumber })"
        [description]="'inventory.session.count.desc' | translate"
      >
        <a smpButton variant="secondary" [routerLink]="['/app/stock/inventory', sessionId()]">
          <smp-icon name="arrow-left" size="sm" [rtlFlip]="true" />
          {{ 'common.back' | translate }}
        </a>
        @if (allCounted()) {
          <button
            smpButton
            variant="primary"
            type="button"
            [loading]="store.saving()"
            [disabled]="store.saving()"
            (click)="onSubmit()"
          >
            <smp-icon name="check" size="sm" />
            {{ 'inventory.session.count.submit_btn' | translate }}
          </button>
        }
      </app-page-header>

      <div class="rule-banner" role="note">
        <smp-icon name="info" size="sm" />
        <span>{{ 'inventory.session.rule_no_direct_stock' | translate }}</span>
      </div>

      @if (orphanLineCount() > 0) {
        <div class="orphan-warning" role="alert">
          <smp-icon name="alert-triangle" size="sm" />
          <span>{{ 'inventory.session.count.orphan_warning' | translate: { count: orphanLineCount() } }}</span>
        </div>
      }

      <section class="location-bar">
        <label class="location-label">{{ 'inventory.session.count.location_label' | translate }}</label>
        <div class="location-control">
          <app-location-selector
            [selectedCode]="selectedLocationCode()"
            [selectedLabel]="selectedLocationLabel()"
            [ariaLabel]="'inventory.session.count.location_label' | translate"
            [placeholder]="'inventory.session.count.location_ph' | translate"
            (locationSelected)="onLocationSelected($event)"
          />
        </div>
      </section>

      <section class="progress-summary" [attr.aria-label]="'inventory.session.count.global_progress' | translate">
        <div class="progress-card">
          <div class="progress-heading">
            <span id="global-progress-label" class="progress-label">{{ 'inventory.session.count.global_progress' | translate }}</span>
            <strong class="progress-value">{{ globalCountedCount() }} / {{ session()!.lines.length }}</strong>
            <span class="progress-percent">{{ globalProgressPercent() }}%</span>
          </div>
          <div
            class="progress-track"
            role="progressbar"
            aria-valuemin="0"
            aria-valuemax="100"
            [attr.aria-labelledby]="'global-progress-label'"
            [attr.aria-valuenow]="globalProgressPercent()"
            [attr.aria-valuetext]="('inventory.session.count.counted_lines' | translate: { counted: globalCountedCount(), total: session()!.lines.length })"
          >
            <span class="progress-fill" [style.width.%]="globalProgressPercent()"></span>
          </div>
        </div>

        @if (selectedLocationCode()) {
          <div class="progress-card">
            <div class="progress-heading">
              <span id="location-progress-label" class="progress-label">{{ selectedLocationLabel() ?? selectedLocationCode() }}</span>
              <strong class="progress-value">{{ locationCountedCount() }} / {{ locationTotalCount() }}</strong>
              <span class="progress-percent">{{ locationProgressPercent() }}%</span>
            </div>
            <div
              class="progress-track"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              [attr.aria-labelledby]="'location-progress-label'"
              [attr.aria-valuenow]="locationProgressPercent()"
              [attr.aria-valuetext]="('inventory.session.count.counted_lines' | translate: { counted: locationCountedCount(), total: locationTotalCount() })"
            >
              <span class="progress-fill" [style.width.%]="locationProgressPercent()"></span>
            </div>
          </div>
        }
      </section>

      @if (!selectedLocationCode()) {
        <div class="location-empty-state">
          <smp-icon name="map-pin" size="xl" />
          <h3>{{ 'inventory.session.count.select_location_title' | translate }}</h3>
          <p class="empty-text">{{ 'inventory.session.count.select_location_hint' | translate }}</p>
        </div>
      } @else {
        <div class="count-toolbar">
          <div class="search-box">
            <smp-icon class="search-icon" name="search" size="sm" />
            <input
              class="search-input"
              type="text"
              name="searchInventory"
              [ngModel]="searchTerm()"
              (ngModelChange)="searchTerm.set($event)"
              [attr.aria-label]="'inventory.session.count.search_label' | translate"
              [placeholder]="'inventory.session.count.search_ph' | translate"
            />
            @if (searchTerm()) {
              <button
                type="button"
                class="search-clear"
                [attr.aria-label]="'common.reset' | translate"
                [title]="'common.reset' | translate"
                (click)="searchTerm.set('')"
              >
                <smp-icon name="x" size="xs" />
              </button>
            }
          </div>

          <div class="filter-group" role="group">
            @for (f of lineFilters; track f.id) {
              <button
                type="button"
                class="seg-btn"
                [class.active]="lineFilter() === f.id"
                [attr.aria-pressed]="lineFilter() === f.id"
                (click)="lineFilter.set(f.id)"
              >
                {{ f.labelKey | translate }}
              </button>
            }
          </div>

          <span class="lines-shown">
            {{ 'inventory.session.count_filter.lines_shown' | translate:{ shown: filteredLines().length, total: locationTotalCount() } }}
          </span>
        </div>

        <section class="table-panel">
          <app-inventory-line-table
            [lines]="filteredLines()"
            [showCountInput]="true"
            [countValues]="countDrafts()"
            (countValueChange)="onCountDraftChange($event)"
            (countChange)="onCountChange($event)"
          />
        </section>
      }
    }

    <app-confirm-modal
      [isOpen]="showConfirm()"
      [title]="'inventory.session.count.confirm_title' | translate"
      [message]="'inventory.session.count.confirm_msg' | translate"
      tone="warning"
      [confirmLabel]="'inventory.session.count.submit_btn' | translate"
      [cancelLabel]="'common.cancel' | translate"
      [processing]="store.saving()"
      (confirm)="confirmSubmit()"
      (cancel)="showConfirm.set(false)"
    />
  `,
  styles: [`
    :host { display: block; }

    .rule-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      font-size: 0.83rem;
    }

    .orphan-warning {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 14px;
      margin-bottom: 12px;
      border: 1px solid color-mix(in srgb, var(--smp-warning) 40%, var(--smp-border));
      border-radius: var(--smp-radius-md);
      background: var(--smp-warning-soft);
      color: var(--smp-warning-deep, var(--smp-warning));
      font-size: 0.83rem;
    }

    .location-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .location-label {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
      white-space: nowrap;
    }

    .location-control {
      flex: 1 1 280px;
      max-width: 460px;
    }

    .progress-summary {
      position: sticky;
      top: 0;
      z-index: 5;
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: 10px;
      margin-bottom: 12px;
      padding-bottom: 4px;
      background: var(--smp-bg, transparent);
    }

    .progress-card {
      display: grid;
      gap: 8px;
      padding: 10px 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      min-width: 0;
    }

    .progress-heading {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }

    .progress-label {
      flex: 1 1 140px;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--smp-muted);
    }

    .progress-value {
      font-size: 0.9rem;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
    }

    .progress-percent {
      font-size: 0.82rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--smp-primary);
    }

    .progress-track {
      height: 6px;
      overflow: hidden;
      border-radius: 3px;
      background: var(--smp-surface-soft);
    }

    .progress-fill {
      display: block;
      height: 100%;
      border-radius: 3px;
      background: var(--smp-primary);
      transition: width 0.16s ease;
    }

    .location-empty-state {
      display: grid;
      justify-items: center;
      text-align: center;
      gap: 8px;
      padding: 40px 20px;
      border: 1px dashed var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      color: var(--smp-muted);
    }

    .location-empty-state h3 {
      margin: 4px 0 0;
      font-size: 0.98rem;
      font-weight: 600;
      color: var(--smp-text);
    }

    .location-empty-state .empty-text {
      margin: 0;
      font-size: 0.85rem;
    }

    .count-toolbar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 10px;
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
      gap: 4px;
    }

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
      white-space: nowrap;
    }

    .seg-btn:hover { color: var(--smp-text); background: var(--smp-surface-soft); }

    .seg-btn.active {
      background: var(--smp-primary-soft);
      border-color: color-mix(in srgb, var(--smp-primary) 45%, var(--smp-border));
      color: var(--smp-primary);
      font-weight: 600;
    }

    .lines-shown {
      margin-inline-start: auto;
      font-size: 0.8rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .table-panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    @media (max-width: 720px) {
      .search-box { max-width: none; }
      .lines-shown { margin-inline-start: 0; }
    }
  `],
})
export class InventorySessionCountPage {
  protected readonly store = inject(InventorySessionStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly error = signal<string | null>(null);
  readonly searchTerm = signal('');
  readonly lineFilter = signal<CountLineFilter>('all');
  readonly showConfirm = signal(false);
  readonly selectedLocationCode = signal<string | null>(null);
  readonly selectedLocationLabel = signal<string | null>(null);
  readonly countDrafts = signal<Record<string, number | null>>({});

  readonly lineFilters: Array<{ id: CountLineFilter; labelKey: string }> = [
    { id: 'all', labelKey: 'inventory.session.count_filter.all' },
    { id: 'uncounted', labelKey: 'inventory.session.count_filter.uncounted' },
    { id: 'counted', labelKey: 'inventory.session.count_filter.counted' },
    { id: 'variance', labelKey: 'inventory.session.count_filter.variance' },
  ];

  readonly sessionId = signal<string>('');
  readonly session = computed(() => this.store.selectedSession());
  private readonly pendingCounts = new Map<string, RecordCountRequest>();
  private activeCount: { key: string; request: RecordCountRequest } | null = null;

  readonly filteredLines = computed(() => {
    const lines = this.session()?.lines ?? [];
    const locCode = this.selectedLocationCode();
    if (!locCode) return [];

    let locationLines = lines.filter(l => l.locationCode === locCode);

    const filter = this.lineFilter();
    if (filter === 'uncounted') {
      locationLines = locationLines.filter(l => l.countedQuantity === null);
    } else if (filter === 'counted') {
      locationLines = locationLines.filter(l => l.countedQuantity !== null);
    } else if (filter === 'variance') {
      locationLines = locationLines.filter(l => l.countedQuantity !== null && l.countedQuantity !== l.expectedQuantity);
    }

    const term = this.searchTerm().trim().toLowerCase();
    if (!term) return locationLines;
    return locationLines.filter(l =>
      (l.label ?? '').toLowerCase().includes(term) ||
      (l.sku ?? '').toLowerCase().includes(term),
    );
  });

  readonly orphanLineCount = computed(() =>
    (this.session()?.lines ?? []).filter(l => !l.locationCode).length,
  );

  readonly globalCountedCount = computed(() =>
    (this.session()?.lines ?? []).filter(l => l.countedQuantity !== null).length,
  );

  readonly locationTotalCount = computed(() => {
    const locCode = this.selectedLocationCode();
    if (!locCode) return 0;
    return (this.session()?.lines ?? []).filter(l => l.locationCode === locCode).length;
  });

  readonly locationCountedCount = computed(() => {
    const locCode = this.selectedLocationCode();
    if (!locCode) return 0;
    return (this.session()?.lines ?? []).filter(l => l.locationCode === locCode && l.countedQuantity !== null).length;
  });

  readonly globalProgressPercent = computed(() =>
    this.toProgressPercent(this.globalCountedCount(), this.session()?.lines.length ?? 0),
  );

  readonly locationProgressPercent = computed(() =>
    this.toProgressPercent(this.locationCountedCount(), this.locationTotalCount()),
  );

  readonly allCounted = computed(() => {
    const lines = this.session()?.lines ?? [];
    return lines.length > 0 && lines.every(l => l.countedQuantity !== null);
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

  onLocationSelected(event: { code: string; label: string }): void {
    this.selectedLocationCode.set(event.code);
    this.selectedLocationLabel.set(event.label);
    this.searchTerm.set('');
    this.lineFilter.set('all');
  }

  onCountChange(event: RecordCountRequest): void {
    if (event.countedQuantity < 0) {
      this.toast.error(this.translate.instant('inventory.session.count.negative_error'));
      return;
    }
    const request: RecordCountRequest = {
      sessionId: this.sessionId(),
      productId: event.productId,
      unit: event.unit,
      countedQuantity: event.countedQuantity,
    };
    const key = `${request.productId}\u0000${request.unit}`;
    if (this.activeCount?.key === key && this.activeCount.request.countedQuantity === request.countedQuantity) {
      return;
    }
    const pending = this.pendingCounts.get(key);
    if (pending?.countedQuantity !== request.countedQuantity) {
      this.pendingCounts.set(key, request);
    }
    this.saveNextCount();
  }

  onCountDraftChange(event: { lineId: string; value: number | null }): void {
    this.countDrafts.update((drafts) => ({ ...drafts, [event.lineId]: event.value }));
  }

  private saveNextCount(): void {
    if (this.activeCount || this.pendingCounts.size === 0) return;

    const [key, request] = this.pendingCounts.entries().next().value as [string, RecordCountRequest];
    this.pendingCounts.delete(key);
    this.activeCount = { key, request };
    let saved = false;

    this.store.recordCount(request).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.activeCount = null;
        if (!saved && !this.pendingCounts.has(key)) this.pendingCounts.set(key, request);
        if (saved) this.saveNextCount();
      }),
    ).subscribe({
      next: () => { saved = true; },
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.count.save_error')),
    });
  }

  onSubmit(): void {
    if (this.store.saving() || !this.allCounted()) return;
    this.showConfirm.set(true);
  }

  confirmSubmit(): void {
    if (this.store.saving() || !this.allCounted()) return;
    this.showConfirm.set(false);
    this.store.submit(this.sessionId()).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        this.toast.success(this.translate.instant('inventory.session.toast.submitted'));
        this.router.navigate(['/app/stock/inventory', this.sessionId()]);
      },
      error: () => this.toast.error(this.store.actionError() ?? this.translate.instant('inventory.session.toast.submit_error')),
    });
  }

  private toProgressPercent(counted: number, total: number): number {
    return total > 0 ? Math.min(100, Math.round((counted / total) * 100)) : 0;
  }
}
