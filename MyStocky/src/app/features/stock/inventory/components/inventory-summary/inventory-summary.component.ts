import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { InventorySessionResponse } from '../../models/inventory-session.model';

@Component({
  selector: 'app-inventory-summary',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe],
  template: `
    <div class="summary-strip">
      <div class="summary-cell">
        <span class="cell-label">{{ 'inventory.session.detail.kpi_expected' | translate }}</span>
        <strong class="cell-value">{{ session.totalExpected | number }}</strong>
      </div>
      <div class="summary-cell">
        <span class="cell-label">{{ 'inventory.session.detail.kpi_counted' | translate }}</span>
        <strong class="cell-value">{{ session.totalCounted | number }}</strong>
      </div>
      <div class="summary-cell">
        <span class="cell-label">{{ 'inventory.session.detail.kpi_difference' | translate }}</span>
        <strong class="cell-value" [ngClass]="diffClass">
          {{ session.totalDifference > 0 ? '+' : '' }}{{ session.totalDifference | number }}
        </strong>
      </div>
      <div class="summary-cell">
        <span class="cell-label">{{ 'inventory.session.col_lines' | translate }}</span>
        <strong class="cell-value">{{ countedLines }} / {{ session.lines.length }}</strong>
      </div>
    </div>
  `,
  styles: [`
    .summary-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }

    .summary-cell {
      padding: 12px 16px;
      display: grid;
      gap: 4px;
      border-inline-end: 1px solid var(--smp-border);
      min-width: 0;
    }

    .summary-cell:last-child {
      border-inline-end: none;
    }

    .cell-label {
      font-size: 0.78rem;
      font-weight: 500;
      color: var(--smp-muted);
    }

    .cell-value {
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      color: var(--smp-text);
      line-height: 1.15;
    }

    .diff-ok { color: var(--smp-success-deep, var(--smp-success)); }
    .diff-warn { color: var(--smp-warning-deep, var(--smp-warning)); }
    .diff-bad { color: var(--smp-danger); }

    @media (max-width: 720px) {
      .summary-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .summary-cell:nth-child(2) {
        border-inline-end: none;
      }
      .summary-cell:nth-child(1),
      .summary-cell:nth-child(2) {
        border-bottom: 1px solid var(--smp-border);
      }
    }
  `],
})
export class InventorySummaryComponent {
  @Input({ required: true }) session!: InventorySessionResponse;

  get countedLines(): number {
    return (this.session?.lines ?? []).filter((l) => l.countedQuantity !== null).length;
  }

  get diffClass(): string {
    const d = this.session?.totalDifference ?? 0;
    if (d === 0) return 'diff-ok';
    if (Math.abs(d) < 10) return 'diff-warn';
    return 'diff-bad';
  }
}
