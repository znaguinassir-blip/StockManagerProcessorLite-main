import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthSessionService } from '@core/services/auth-session.service';
import { SmpIconComponent, SmpIconName } from '@shared/ui/smp-icon.component';

interface InventoryNavTab {
  id: string;
  labelKey: string;
  route: string;
  icon: SmpIconName;
  exact?: boolean;
  adminOnly?: boolean;
}

@Component({
  selector: 'app-inventory-nav',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, RouterLinkActive, TranslatePipe, SmpIconComponent],
  template: `
    <nav class="inv-nav" [attr.aria-label]="'inventory.session.module_nav_label' | translate">
      @for (tab of visibleTabs(); track tab.id) {
        <a
          class="inv-nav-link"
          [routerLink]="tab.route"
          routerLinkActive="active"
          [routerLinkActiveOptions]="{ exact: !!tab.exact }"
        >
          <smp-icon [name]="tab.icon" size="sm" />
          <span>{{ tab.labelKey | translate }}</span>
        </a>
      }
    </nav>
  `,
  styles: [`
    :host {
      display: block;
      margin-bottom: 14px;
    }

    .inv-nav {
      display: flex;
      align-items: center;
      gap: 4px;
      border-bottom: 1px solid var(--smp-border);
      overflow-x: auto;
      scrollbar-width: none;
    }

    .inv-nav::-webkit-scrollbar {
      display: none;
    }

    .inv-nav-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 10px 14px;
      font-size: 0.86rem;
      font-weight: 500;
      color: var(--smp-muted);
      text-decoration: none;
      white-space: nowrap;
      flex-shrink: 0;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;
    }

    .inv-nav-link:hover {
      color: var(--smp-text);
      background: var(--smp-surface-soft);
    }

    .inv-nav-link.active {
      color: var(--smp-primary);
      border-bottom-color: var(--smp-primary);
      font-weight: 600;
    }

    .inv-nav-link:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
      border-radius: 4px;
    }

    @media print {
      :host {
        display: none !important;
      }
    }
  `],
})
export class InventoryNavComponent {
  private readonly authSession = inject(AuthSessionService);
  private readonly isAdmin = computed(() => this.authSession.role() === 'ADMIN');

  private readonly tabs: InventoryNavTab[] = [
    { id: 'dashboard', labelKey: 'inventory.session.nav.dashboard', route: '/app/stock/inventory/dashboard', icon: 'layout-dashboard', exact: true },
    { id: 'sessions', labelKey: 'inventory.session.nav.sessions', route: '/app/stock/inventory', icon: 'clipboard-check', exact: true },
    { id: 'history', labelKey: 'inventory.session.nav.history', route: '/app/stock/inventory/history', icon: 'history', exact: true },
    { id: 'documents', labelKey: 'inventory.session.nav.documents', route: '/app/stock/inventory/documents', icon: 'file-text', exact: true },
    { id: 'quick-count', labelKey: 'inventory.session.nav.quick_count', route: '/app/stock/counts', icon: 'sliders-horizontal', exact: true, adminOnly: true },
  ];

  readonly visibleTabs = computed(() =>
    this.tabs.filter((t) => !t.adminOnly || this.isAdmin()),
  );
}
