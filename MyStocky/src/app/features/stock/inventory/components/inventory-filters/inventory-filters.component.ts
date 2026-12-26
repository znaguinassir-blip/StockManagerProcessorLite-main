import { ChangeDetectionStrategy, Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { SmpButtonComponent } from '@shared/ui/smp-button.component';
import { SmpIconComponent } from '@shared/ui/smp-icon.component';
import { InventorySessionStatus } from '../../models/inventory-session-status.enum';
import { InventoryScope } from '../../models/inventory-scope.enum';
import { InventorySessionFilters } from '../../models/inventory-session.model';

@Component({
  selector: 'app-inventory-filters',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, TranslatePipe, SmpButtonComponent, SmpIconComponent],
  template: `
    <div class="filters">
      <select class="filter-select" [(ngModel)]="selectedStatus" (change)="onFilterChange()" [attr.aria-label]="'inventory.session.filter_status' | translate">
        <option value="">{{ 'common.all' | translate }}</option>
        @for (s of statuses; track s) {
          <option [value]="s">{{ getStatusKey(s) | translate }}</option>
        }
      </select>
      <select class="filter-select" [(ngModel)]="selectedScope" (change)="onFilterChange()" [attr.aria-label]="'inventory.session.filter_scope' | translate">
        <option value="">{{ 'common.all' | translate }}</option>
        <option value="FULL">{{ 'inventory.session.scope_full' | translate }}</option>
        <option value="LOCATION">{{ 'inventory.session.scope_location' | translate }}</option>
      </select>
      @if (hasActiveFilters) {
        <button smpButton variant="ghost" size="sm" type="button" (click)="clear()">
          <smp-icon name="x" size="xs" />
          {{ 'common.reset' | translate }}
        </button>
      }
    </div>
  `,
  styles: [`
    .filters {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }

    .filter-select {
      box-sizing: border-box;
      height: 36px;
      min-width: 150px;
      padding: 0 10px;
      border: 1px solid var(--smp-border);
      border-radius: 6px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-size: 0.85rem;
    }

    .filter-select:focus {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--smp-primary) 20%, transparent);
    }
  `],
})
export class InventoryFiltersComponent {
  @Input() filters: InventorySessionFilters = {};
  @Output() filterChange = new EventEmitter<InventorySessionFilters>();

  readonly statuses = Object.values(InventorySessionStatus);
  readonly scopes = Object.values(InventoryScope);
  selectedStatus = '';
  selectedScope = '';

  get hasActiveFilters(): boolean {
    return !!this.selectedStatus || !!this.selectedScope;
  }

  onFilterChange(): void {
    this.filterChange.emit({
      status: (this.selectedStatus as InventorySessionStatus) || undefined,
      scope: (this.selectedScope as InventoryScope) || undefined,
    });
  }

  clear(): void {
    this.selectedStatus = '';
    this.selectedScope = '';
    this.filterChange.emit({});
  }

  getStatusKey(status: string): string {
    return 'inventory.session.status_' + status.toLowerCase();
  }
}
