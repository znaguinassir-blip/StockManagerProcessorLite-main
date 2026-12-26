import { ChangeDetectionStrategy, Component, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';

@Component({
  selector: 'app-inventory-toolbar',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, TranslatePipe, SmpButtonComponent, SmpIconComponent],
  template: `
    <div class="toolbar">
      <button smpButton variant="primary" type="button" (click)="create.emit()">
        <smp-icon name="plus" size="sm" />
        {{ 'inventory.session.create_btn' | translate }}
      </button>
      <button smpButton variant="secondary" type="button" (click)="refresh.emit()">
        <smp-icon name="refresh-cw" size="sm" />
        {{ 'inventory.session.refresh' | translate }}
      </button>
    </div>
  `,
  styles: [`
    .toolbar {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
  `],
})
export class InventoryToolbarComponent {
  @Output() create = new EventEmitter<void>();
  @Output() refresh = new EventEmitter<void>();
}
