import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SmpButtonComponent } from './smp-button.component';

@Component({
  selector: 'app-form-actions',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, SmpButtonComponent],
  template: `
    <div class="form-actions">
      <button smpButton variant="secondary" type="button" [disabled]="loading" (click)="cancel.emit()">
        {{ cancelLabel }}
      </button>
      <button smpButton [variant]="submitVariant" type="submit" [loading]="loading" [disabled]="disabled || loading">
        {{ submitLabel }}
      </button>
    </div>
  `,
  styles: [`
    .form-actions {
      display: flex;
      justify-content: flex-end;
      align-items: center;
      gap: var(--smp-space-3);
      flex-wrap: wrap;
      padding-top: var(--smp-space-4);
      border-top: 1px solid var(--smp-border-soft);
      margin-top: var(--smp-space-1);
    }
    .form-actions button {
      min-width: 118px;
    }
    @media (max-width: 520px) {
      .form-actions {
        flex-direction: column-reverse;
        align-items: stretch;
      }
      .form-actions button {
        width: 100%;
      }
    }
  `],
})
export class AppFormActionsComponent {
  @Input() cancelLabel = 'Annuler';
  @Input() submitLabel = 'Enregistrer';
  @Input() disabled = false;
  @Input() loading = false;
  @Input() submitVariant: 'primary' | 'danger' | 'warning' | 'success' = 'primary';
  @Output() cancel = new EventEmitter<void>();
}
