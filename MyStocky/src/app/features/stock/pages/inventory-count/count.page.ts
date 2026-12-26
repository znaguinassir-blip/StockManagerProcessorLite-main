import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { InventoryStore } from '../../stores/inventory.store';
import { normalizeUnit } from '../../../products/models/product.model';
import { PageHeaderComponent } from '../../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../../shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '../../../../shared/ui/error-state.component';
import { EmptyStateComponent } from '../../../../shared/ui/empty-state.component';
import { ConfirmModalComponent } from '../../../../shared/ui/confirm-modal.component';
import { ToastService } from '../../../../core/services/toast.service';
import { SyncStatusComponent } from '../../../../shared/ui/sync-status.component';
import { SmpButtonComponent } from '../../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../../shared/ui/smp-icon.component';
import { InventoryNavComponent } from '../../inventory/components/inventory-nav/inventory-nav.component';

@Component({
  selector: 'app-count-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent,
    ErrorStateComponent, EmptyStateComponent,
    ConfirmModalComponent, SyncStatusComponent,
    SmpButtonComponent, SmpIconComponent, InventoryNavComponent,
  ],
  template: `
    <app-page-header
      [title]="'stock.dashboard.count.title' | translate"
      [subtitle]="'stock.dashboard.count.subtitle' | translate"
      [description]="'stock.dashboard.count.desc' | translate"
    >
      <app-sync-status />
    </app-page-header>

    <app-inventory-nav />

    <div class="info-banner" role="note">
      <smp-icon name="info" size="sm" />
      <span>{{ 'inventory.session.quick_count_note' | translate }}</span>
    </div>

    <section class="controls-bar">
      <label class="control-label" for="count-location-select">
        {{ 'stock.dashboard.count.location_label' | translate }}
      </label>
      <select
        id="count-location-select"
        class="control-select"
        [ngModel]="selectedLocation()"
        (ngModelChange)="onLocationChange($event)"
      >
        <option value="" disabled>{{ 'stock.dashboard.count.select_location' | translate }}</option>
        @for (loc of store.activeLocations(); track loc.code) {
          <option [value]="loc.code">{{ loc.label || loc.code }}</option>
        }
      </select>
    </section>

    @if (store.loading()) {
      <app-skeleton-list variant="table-row" [rows]="6" />
    } @else if (store.error()) {
      <app-error-state
        [title]="'stock.dashboard.count.error_title' | translate"
        [description]="store.error()!"
        [retryLabel]="'stock.dashboard.count.retry' | translate"
        (retry)="retry()"
      />
    } @else if (selectedLocation()) {
      @if (store.lines().length === 0) {
        <app-empty-state
          [title]="'stock.dashboard.count.empty_title' | translate"
          [description]="'stock.dashboard.count.empty_desc' | translate"
        />
      } @else {
        <p class="count-summary" aria-live="polite">
          {{ 'stock.dashboard.count.products_to_count' | translate: { count: store.lines().length } }}
        </p>

        <form (ngSubmit)="showConfirmModal.set(true)" novalidate>
          <div class="count-grid" aria-live="polite">
            <div class="count-header">
              <span>{{ 'stock.dashboard.count.col_product' | translate }}</span>
              <span class="num">{{ 'stock.dashboard.count.col_expected' | translate }}</span>
              <span class="num">{{ 'stock.dashboard.count.col_counted' | translate }}</span>
              <span class="num">{{ 'stock.dashboard.count.col_diff' | translate }}</span>
            </div>
            @for (line of store.lines(); track line.productId) {
              <div class="count-row">
                <div class="prod-info">
                  <strong>{{ line.sku || line.productId }}</strong>
                  <span class="prod-label">{{ line.label }}</span>
                </div>
                <span class="expected num">
                  {{ line.expectedQuantity | number }} {{ ('products.unit.' + normalizeUnit(line.unit)) | translate }}
                </span>
                <div class="counted-wrap">
                  <input
                    class="counted-input"
                    type="number"
                    name="counted-{{ line.productId }}"
                    [attr.aria-label]="('stock.dashboard.count.col_counted' | translate) + ': ' + (line.label || line.sku || line.productId)"
                    [placeholder]="line.expectedQuantity.toString()"
                    [ngModel]="countedMap()[line.productId] ?? line.expectedQuantity"
                    (ngModelChange)="setCounted(line.productId, $event)"
                    min="0"
                    step="0.01"
                  />
                </div>
                <span
                  class="diff num"
                  [class.over]="getDiff(line.productId) > 0"
                  [class.under]="getDiff(line.productId) < 0"
                >
                  {{ getDiff(line.productId) > 0 ? '+' : '' }}{{ getDiff(line.productId) | number }}
                  {{ ('products.unit.' + normalizeUnit(line.unit)) | translate }}
                </span>
              </div>
            }
          </div>

          <div class="form-actions">
            <button
              smpButton
              variant="primary"
              type="submit"
              [loading]="store.loading()"
              [disabled]="!hasChanges() || store.loading()"
            >
              <smp-icon name="check" size="sm" />
              {{ store.loading() ? ('stock.dashboard.count.submitting' | translate) : ('stock.dashboard.count.submit_btn' | translate) }}
            </button>
          </div>
        </form>

        <app-confirm-modal
          [isOpen]="showConfirmModal()"
          [title]="'stock.dashboard.count.confirm_title' | translate"
          [message]="'stock.dashboard.count.confirm_msg' | translate"
          tone="warning"
          [processing]="store.loading()"
          (confirm)="submitCount()"
          (cancel)="showConfirmModal.set(false)"
        />
      }
    }
  `,
  styles: [`
    :host { display: block; }

    .info-banner {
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

    .controls-bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      padding: 12px 14px;
      margin-bottom: 12px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
    }

    .control-label {
      font-size: 0.84rem;
      font-weight: 600;
      color: var(--smp-text-secondary);
    }

    .control-select {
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

    .count-summary {
      margin: 0 0 8px;
      color: var(--smp-muted);
      font-size: 0.82rem;
      font-variant-numeric: tabular-nums;
    }

    .count-grid {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    .count-header,
    .count-row {
      display: grid;
      grid-template-columns: minmax(0, 2fr) 1fr 130px 1fr;
      gap: 12px;
      padding: 10px 14px;
      align-items: center;
    }

    .count-header {
      background: var(--smp-surface-soft);
      font-weight: 600;
      font-size: 0.78rem;
      color: var(--smp-muted);
      border-bottom: 1px solid var(--smp-border);
    }

    .count-row {
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }

    .count-row:last-child { border-bottom: none; }
    .count-row:hover { background: var(--smp-surface-soft); }

    .prod-info { display: grid; gap: 2px; min-width: 0; }
    .prod-info strong { font-size: 0.86rem; color: var(--smp-text); }
    .prod-label { font-size: 0.78rem; color: var(--smp-muted); }

    .num {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }

    .counted-wrap { display: flex; justify-content: flex-end; }

    .counted-input {
      box-sizing: border-box;
      width: 104px;
      height: 36px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      text-align: end;
      font-size: 0.86rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }

    .counted-input:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }

    .expected { font-size: 0.85rem; color: var(--smp-text-secondary); }
    .diff { font-size: 0.85rem; font-weight: 600; color: var(--smp-muted); }
    .diff.over { color: var(--smp-success-deep, var(--smp-success)); }
    .diff.under { color: var(--smp-danger); }

    .form-actions {
      display: flex;
      justify-content: flex-end;
      margin-top: 14px;
    }

    @media (max-width: 680px) {
      .count-header, .count-row { grid-template-columns: 1fr 120px; }
      .count-header span:nth-child(2), .count-row .expected,
      .count-header span:nth-child(4), .count-row .diff { display: none; }
    }
  `],
})
export class CountPage {
  readonly store = inject(InventoryStore);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  readonly normalizeUnit = normalizeUnit;

  readonly selectedLocation = signal<string>('');
  readonly countedMap = signal<Record<string, number | undefined>>({});
  readonly showConfirmModal = signal(false);

  readonly hasChanges = computed(() => this.store.lines().some((line) => {
    const counted = this.countedMap()[line.productId];
    return counted !== undefined && counted !== line.expectedQuantity;
  }));

  constructor() {
    this.store.loadLocations();
  }

  onLocationChange(code: string): void {
    this.selectedLocation.set(code);
    this.countedMap.set({});
    this.store.loadInventory(code);
  }

  setCounted(productId: string, value: number): void {
    const num = Number(value);
    this.countedMap.update((m) => ({ ...m, [productId]: Number.isNaN(num) || num < 0 ? 0 : num }));
  }

  getDiff(productId: string): number {
    const line = this.store.lines().find((l) => l.productId === productId);
    if (!line) return 0;
    const counted = this.countedMap()[productId] ?? line.expectedQuantity;
    return counted - line.expectedQuantity;
  }

  retry(): void {
    const loc = this.selectedLocation();
    if (loc) {
      this.store.loadInventory(loc);
    }
  }

  submitCount(): void {
    const locationId = this.selectedLocation();
    if (!locationId) return;

    const items = this.store.lines()
      .filter((l) => {
        const counted = this.countedMap()[l.productId];
        return counted !== undefined && counted !== l.expectedQuantity;
      })
      .map((l) => ({ productId: l.productId, countedQuantity: this.countedMap()[l.productId] ?? l.expectedQuantity }));

    if (items.length === 0) {
      this.showConfirmModal.set(false);
      this.toast.info(this.translate.instant('stock.dashboard.count.no_changes'));
      return;
    }
    if (items.some((i) => i.countedQuantity < 0)) {
      this.toast.error(this.translate.instant('stock.dashboard.count.negative_error'));
      return;
    }

    this.showConfirmModal.set(false);
    this.store.adjust({ locationId, items, idempotencyKey: crypto.randomUUID() }).subscribe({
      next: () => {
        this.toast.success(this.translate.instant('stock.dashboard.count.success_msg'));
        this.countedMap.set({});
        this.store.loadInventory(locationId);
      },
      error: () => this.toast.error(this.store.error() ?? this.translate.instant('stock.dashboard.count.submit_error')),
    });
  }
}
