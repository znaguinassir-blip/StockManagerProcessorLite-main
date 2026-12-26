import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';

@Component({
  selector: 'app-inventory-status-badge',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule],
  template: `
    <span class="inv-status-tag" [ngClass]="'tone-' + tone">
      {{ label }}
    </span>
  `,
  styles: [`
    .inv-status-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 4px;
      font-size: 0.76rem;
      font-weight: 600;
      line-height: 1.4;
      white-space: nowrap;
      border: 1px solid transparent;
    }

    .tone-secondary {
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      border-color: var(--smp-border);
    }

    .tone-primary {
      background: var(--smp-primary-soft);
      color: var(--smp-primary);
      border-color: color-mix(in srgb, var(--smp-primary) 24%, var(--smp-border));
    }

    .tone-warning {
      background: var(--smp-warning-soft);
      color: var(--smp-warning-deep, var(--smp-warning));
      border-color: color-mix(in srgb, var(--smp-warning) 28%, var(--smp-border));
    }

    .tone-violet {
      background: var(--smp-violet-soft, rgba(124, 58, 237, 0.1));
      color: var(--smp-violet, #7c3aed);
      border-color: color-mix(in srgb, var(--smp-violet, #7c3aed) 24%, var(--smp-border));
    }

    .tone-success {
      background: var(--smp-success-soft);
      color: var(--smp-success-deep, var(--smp-success));
      border-color: color-mix(in srgb, var(--smp-success) 24%, var(--smp-border));
    }

    .tone-danger {
      background: var(--smp-danger-soft);
      color: var(--smp-danger);
      border-color: color-mix(in srgb, var(--smp-danger) 24%, var(--smp-border));
    }
  `],
})
export class InventoryStatusBadgeComponent {
  @Input({ required: true }) status!: InventorySessionStatus;
  @Input() label = '';

  get tone(): string {
    switch (this.status) {
      case InventorySessionStatus.OPEN: return 'primary';
      case InventorySessionStatus.COUNTING: return 'warning';
      case InventorySessionStatus.REVIEW: return 'violet';
      case InventorySessionStatus.APPROVED: return 'success';
      case InventorySessionStatus.CANCELLED: return 'danger';
      case InventorySessionStatus.DRAFT:
      default:
        return 'secondary';
    }
  }
}
