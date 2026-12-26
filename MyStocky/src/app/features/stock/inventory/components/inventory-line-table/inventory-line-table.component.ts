import { ChangeDetectionStrategy, Component, Input, Output, EventEmitter, ViewChildren, QueryList } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { InventorySessionLineResponse } from '../../models/inventory-session-line.model';
import { normalizeUnit } from '../../../../products/models/product.model';
import { InventoryDifferenceChipComponent } from '../inventory-difference-chip/inventory-difference-chip.component';
import { InventoryCountInputComponent } from '../inventory-count-input/inventory-count-input.component';
import { RecordCountRequest } from '../../models/inventory-session.model';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';

@Component({
  selector: 'app-inventory-line-table',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, TranslatePipe,
    InventoryDifferenceChipComponent, InventoryCountInputComponent, SmpIconComponent,
  ],
  template: `
    <div class="line-table-wrap">
      <div class="line-table" [class.card-mode]="cardMode">
        @if (!cardMode && lines.length > 0) {
          <div class="line-head" role="row">
            <span>{{ 'inventory.session.col_product' | translate }}</span>
            <span class="col-center">{{ 'inventory.session.col_unit' | translate }}</span>
            <span class="col-num">{{ 'inventory.session.col_expected' | translate }}</span>
            <span class="col-num">{{ 'inventory.session.col_counted' | translate }}</span>
            <span class="col-num">{{ 'inventory.session.col_difference' | translate }}</span>
          </div>
        }
        @for (line of lines; track line.id) {
          <div class="line-row" [class.is-counted]="line.countedQuantity !== null" [class.has-variance]="hasVariance(line)">
            <div class="line-info">
              <div class="line-title-row">
                <span class="line-label">{{ line.label }}</span>
                @if (line.sku) {
                  <span class="line-sku">{{ line.sku }}</span>
                }
              </div>
              @if (line.locationCode || line.reason) {
                <div class="line-meta">
                  @if (line.locationCode) {
                    <span class="line-loc">
                      <smp-icon name="map-pin" size="xs" />
                      {{ line.locationCode }}
                    </span>
                  }
                  @if (line.reason) {
                    <span class="line-reason">{{ line.reason }}</span>
                  }
                </div>
              }
            </div>
            <div class="line-unit">
              <span *ngIf="line.unit">{{ ('products.unit.' + normalizeUnit(line.unit)) | translate }}</span>
            </div>
            <div class="line-expected">{{ line.expectedQuantity | number }}</div>
            @if (showCountInput) {
              <div class="line-counted">
                <app-inventory-count-input
                  [line]="line"
                  [value]="countValue(line)"
                  (valueChange)="onValueChange(line.id, $event)"
                  (counted)="onCounted(line.id, $event)"
                  (enter)="handleEnter(line.id)"
                />
              </div>
            } @else {
              <div class="line-counted-value">{{ line.countedQuantity !== null ? (line.countedQuantity | number) : '—' }}</div>
            }
            <div class="line-diff">
              @if (line.countedQuantity !== null) {
                <app-inventory-difference-chip
                  [difference]="line.countedQuantity - line.expectedQuantity"
                />
              } @else {
                <span class="diff-pending">—</span>
              }
            </div>
          </div>
        }
      </div>
    </div>
  `,
  styles: [`
    .line-table-wrap {
      overflow-x: auto;
    }

    .line-table {
      width: 100%;
    }

    .line-head {
      position: sticky;
      top: 0;
      z-index: 2;
      display: grid;
      grid-template-columns: minmax(0, 2.2fr) 88px 104px 128px 104px;
      gap: 12px;
      align-items: center;
      padding: 10px 14px;
      background: var(--smp-surface-soft);
      border-bottom: 1px solid var(--smp-border);
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-muted);
    }

    .line-row {
      display: grid;
      grid-template-columns: minmax(0, 2.2fr) 88px 104px 128px 104px;
      gap: 12px;
      align-items: center;
      padding: 10px 14px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      background: var(--smp-surface);
      transition: background 0.12s ease;
    }

    .line-row:last-child {
      border-bottom: none;
    }

    .line-row:hover {
      background: var(--smp-surface-soft);
    }

    .line-info {
      min-width: 0;
      display: grid;
      gap: 3px;
    }

    .line-title-row {
      display: flex;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 8px;
      min-width: 0;
    }

    .line-label {
      font-weight: 600;
      font-size: 0.875rem;
      color: var(--smp-text);
      overflow-wrap: anywhere;
    }

    .line-sku {
      font-size: 0.78rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    .line-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      font-size: 0.76rem;
      color: var(--smp-muted);
    }

    .line-loc {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--smp-text-secondary);
    }

    .line-reason {
      color: var(--smp-muted);
      font-style: italic;
    }

    .col-center,
    .line-unit {
      text-align: center;
      font-size: 0.82rem;
      color: var(--smp-text-secondary);
    }

    .col-num,
    .line-expected,
    .line-counted-value {
      text-align: end;
      font-variant-numeric: tabular-nums;
      font-size: 0.875rem;
    }

    .line-expected {
      color: var(--smp-text-secondary);
    }

    .line-counted-value {
      font-weight: 600;
      color: var(--smp-text);
    }

    .line-counted {
      display: flex;
      justify-content: flex-end;
    }

    .line-diff {
      text-align: end;
    }

    .diff-pending {
      color: var(--smp-muted);
      font-size: 0.85rem;
    }

    .card-mode .line-row {
      grid-template-columns: 1fr;
    }

    @media (max-width: 720px) {
      .line-head {
        display: none;
      }

      .line-row {
        grid-template-columns: minmax(0, 1fr) auto;
        grid-template-areas:
          "info counted"
          "unit expected"
          "diff diff";
        gap: 8px 12px;
        padding: 12px;
      }

      .line-info { grid-area: info; }
      .line-unit { grid-area: unit; text-align: start; }
      .line-expected { grid-area: expected; text-align: end; }
      .line-counted, .line-counted-value { grid-area: counted; justify-self: end; text-align: end; }
      .line-diff { grid-area: diff; text-align: start; }
      .card-mode .line-row { grid-template-columns: 1fr; grid-template-areas: none; }
    }
  `],
})
export class InventoryLineTableComponent {
  @Input({ required: true }) lines: InventorySessionLineResponse[] = [];
  @Input() showCountInput = false;
  @Input() cardMode = false;
  @Input() countValues: Record<string, number | null> = {};
  @Output() countChange = new EventEmitter<RecordCountRequest>();
  @Output() countValueChange = new EventEmitter<{ lineId: string; value: number | null }>();

  @ViewChildren(InventoryCountInputComponent) countInputs!: QueryList<InventoryCountInputComponent>;

  readonly normalizeUnit = normalizeUnit;

  hasVariance(line: InventorySessionLineResponse): boolean {
    return line.countedQuantity !== null && line.countedQuantity !== line.expectedQuantity;
  }

  countValue(line: InventorySessionLineResponse): number | null {
    return Object.prototype.hasOwnProperty.call(this.countValues, line.id)
      ? this.countValues[line.id] ?? null
      : line.countedQuantity;
  }

  handleEnter(lineId: string): void {
    const idx = this.lines.findIndex(l => l.id === lineId);
    if (idx >= 0 && idx + 1 < this.countInputs.length) {
      this.countInputs.get(idx + 1)?.focus();
    }
  }

  onCounted(lineId: string, countedQuantity: number): void {
    this.onValueChange(lineId, countedQuantity);
    const line = this.lines.find(l => l.id === lineId);
    if (line) {
      this.countChange.emit({
        sessionId: '',
        productId: line.productId,
        unit: line.unit,
        countedQuantity,
      });
    }
  }

  onValueChange(lineId: string, value: number | null): void {
    this.countValueChange.emit({ lineId, value });
  }
}
