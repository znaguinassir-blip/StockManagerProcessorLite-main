import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-inventory-difference-chip',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <span class="diff-chip" [ngClass]="tone">
      {{ difference > 0 ? '+' : '' }}{{ difference | number }}
    </span>
  `,
  styles: [`
    .diff-chip {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 4px;
      font-size: 0.8rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      line-height: 1.35;
      white-space: nowrap;
      border: 1px solid transparent;
    }

    .neutral {
      background: var(--smp-surface-soft);
      color: var(--smp-text-secondary);
      border-color: var(--smp-border);
    }

    .orange {
      background: var(--smp-warning-soft);
      color: var(--smp-warning-deep, var(--smp-warning));
      border-color: color-mix(in srgb, var(--smp-warning) 28%, var(--smp-border));
    }

    .red {
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      border-color: color-mix(in srgb, var(--smp-danger) 24%, var(--smp-border));
    }
  `],
})
export class InventoryDifferenceChipComponent {
  @Input({ required: true }) difference!: number;

  get tone(): string {
    if (this.difference === 0) return 'neutral';
    if (Math.abs(this.difference) < 10) return 'orange';
    return 'red';
  }
}
