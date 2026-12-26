import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, of } from 'rxjs';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { UserContextService } from '../../../core/services/user-context.service';
import { WorkspaceHubService, WorkspaceHubSummary } from '../../../core/services/workspace-hub.service';

interface ModuleLink {
  labelKey: string;
  descKey: string;
  route: string;
  roles: Array<'ADMIN' | 'AGENT'>;
}

interface ModuleGroup {
  id: string;
  titleKey: string;
  descKey: string;
  primaryRoute?: string;
  primaryLabelKey?: string;
  roles: Array<'ADMIN' | 'AGENT'>;
  items: ModuleLink[];
}

@Component({
  selector: 'app-workspace-entreprise-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, TranslatePipe, PageHeaderComponent],
  template: `
    <div class="entreprise-page">
      <app-page-header
        [eyebrow]="'workspaces.entreprise.title' | translate"
        [title]="'workspaces.entreprise.overview_title' | translate"
        [description]="'workspaces.entreprise.desc' | translate"
      >
        <a class="smp-action-primary" [routerLink]="saleRoute()">
          {{ (saleRequiresSession() ? 'workspaces.shell.open_session_cta' : 'workspaces.entreprise.cta_new_sale') | translate }}
        </a>
        <a *ngIf="isAdmin()" class="smp-action-secondary" routerLink="/app/stock/receiving/new">{{ 'workspaces.entreprise.cta_new_purchase' | translate }}</a>
      </app-page-header>

      <section class="kpi-strip" *ngIf="summary() as s" [class.agent-grid]="!isAdmin()">
        <a class="kpi-cell" routerLink="/app/invoices/history">
          <span>{{ 'workspaces.entreprise.m_invoices' | translate }}</span>
          <strong>{{ s.enterprise.totalInvoices }}</strong>
        </a>
        <a class="kpi-cell" routerLink="/app/invoices/history">
          <span>{{ 'workspaces.entreprise.m_pending' | translate }}</span>
          <strong [class.warn]="s.enterprise.pendingInvoices > 0">{{ s.enterprise.pendingInvoices }}</strong>
        </a>
        <a *ngIf="isAdmin()" class="kpi-cell" routerLink="/app/admin/customers">
          <span>{{ 'workspaces.entreprise.m_customers' | translate }}</span>
          <strong>{{ s.enterprise.customersCount }}</strong>
        </a>
        <a *ngIf="isAdmin()" class="kpi-cell" routerLink="/app/admin/suppliers">
          <span>{{ 'workspaces.entreprise.m_suppliers' | translate }}</span>
          <strong>{{ s.enterprise.suppliersCount }}</strong>
        </a>
      </section>

      <div class="groups-stack">
        <section *ngFor="let grp of visibleGroups()" class="group-panel">
          <header class="group-head">
            <div>
              <h2>{{ grp.titleKey | translate }}</h2>
              <p>{{ grp.descKey | translate }}</p>
            </div>
            <a *ngIf="grp.primaryRoute && grp.primaryLabelKey" [routerLink]="grp.primaryRoute" class="group-cta">
              {{ grp.primaryLabelKey | translate }} ›
            </a>
          </header>

          <div class="group-links">
            <a
              *ngFor="let item of grp.items"
              [routerLink]="item.route === '/app/invoices/sale' ? saleRoute() : item.route"
              class="module-row"
            >
              <span class="module-copy">
                <strong>{{ item.labelKey | translate }}</strong>
                <small>{{ item.descKey | translate }}</small>
              </span>
              <span class="row-arrow" aria-hidden="true">›</span>
            </a>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [`
    .entreprise-page {
      max-width: 1320px;
      margin: 0 auto;
      display: grid;
      gap: 18px;
      padding-bottom: 24px;
    }

    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .kpi-strip.agent-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .kpi-cell {
      padding: 13px 16px;
      display: grid;
      gap: 4px;
      text-decoration: none;
      color: inherit;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
      transition: background 0.14s ease;
    }
    .kpi-cell:last-child {
      border-inline-end: none;
    }
    .kpi-cell:hover {
      background: var(--smp-surface-soft);
    }
    .kpi-cell span {
      font-size: 0.76rem;
      color: var(--smp-muted);
      font-weight: 600;
    }
    .kpi-cell strong {
      font-size: 1.35rem;
      font-weight: 800;
      color: var(--smp-text);
      font-variant-numeric: tabular-nums;
    }
    .kpi-cell strong.warn {
      color: var(--smp-warning-deep, var(--smp-warning));
    }

    .groups-stack {
      display: grid;
      gap: 16px;
    }
    .group-panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .group-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .group-head h2 {
      margin: 0;
      font-size: 0.96rem;
      font-weight: 700;
      color: var(--smp-text);
    }
    .group-head p {
      margin: 2px 0 0;
      font-size: 0.8rem;
      color: var(--smp-muted);
    }
    .group-cta {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--smp-primary);
      text-decoration: none;
      white-space: nowrap;
      flex: 0 0 auto;
    }
    .group-cta:hover {
      text-decoration: underline;
    }

    .group-links {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .module-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      text-decoration: none;
      color: inherit;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
      border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      transition: background 0.14s ease;
      min-width: 0;
    }
    .module-row:nth-child(2n) {
      border-inline-end: none;
    }
    .module-row:hover {
      background: var(--smp-surface-soft);
    }
    .module-copy {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .module-copy strong {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--smp-text);
    }
    .module-copy small {
      font-size: 0.78rem;
      color: var(--smp-muted);
      line-height: 1.35;
    }
    .row-arrow {
      color: var(--smp-muted);
      font-size: 1.2rem;
      line-height: 1;
      flex: 0 0 auto;
    }
    :host-context(html[dir='rtl']) .row-arrow {
      transform: scaleX(-1);
    }

    @media (max-width: 900px) {
      .kpi-strip {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .kpi-cell:nth-child(2n) {
        border-inline-end: none;
      }
      .kpi-cell:nth-child(-n + 2) {
        border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
      }
      .group-links {
        grid-template-columns: 1fr;
      }
      .module-row {
        border-inline-end: none !important;
      }
    }
    @media (max-width: 560px) {
      .group-head {
        flex-direction: column;
      }
    }
  `],
})
export class WorkspaceEntreprisePage implements OnInit {
  private readonly session = inject(AuthSessionService);
  private readonly userContext = inject(UserContextService);
  private readonly hubService = inject(WorkspaceHubService);
  private readonly destroyRef = inject(DestroyRef);

  readonly summary = signal<WorkspaceHubSummary | null>(null);
  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');
  readonly saleRequiresSession = computed(
    () => this.session.role() === 'AGENT' && this.userContext.context().cash.status !== 'OUVERTE',
  );
  readonly saleRoute = computed(() =>
    this.saleRequiresSession() ? '/app/pos-management/daily-session' : '/app/invoices/sale',
  );

  private readonly groups: ModuleGroup[] = [
    {
      id: 'sales',
      titleKey: 'workspaces.entreprise.sections.sales_title',
      descKey: 'workspaces.entreprise.sections.sales_desc',
      primaryRoute: '/app/invoices/sale',
      primaryLabelKey: 'workspaces.entreprise.cta_new_sale',
      roles: ['ADMIN', 'AGENT'],
      items: [
        { labelKey: 'workspaces.entreprise.nav.sales', descKey: 'workspaces.entreprise.cards.sales', route: '/app/invoices/sale', roles: ['ADMIN', 'AGENT'] },
        { labelKey: 'workspaces.entreprise.nav.invoices', descKey: 'workspaces.entreprise.cards.invoices', route: '/app/invoices/history', roles: ['ADMIN', 'AGENT'] },
        { labelKey: 'workspaces.entreprise.nav.documents', descKey: 'workspaces.entreprise.cards.receipts', route: '/app/invoices/documents', roles: ['ADMIN', 'AGENT'] },
        { labelKey: 'nav.invoiceReturns', descKey: 'workspaces.entreprise.cards.returns', route: '/app/invoices/returns', roles: ['ADMIN', 'AGENT'] },
      ],
    },
    {
      id: 'purchases',
      titleKey: 'workspaces.entreprise.sections.purchases_title',
      descKey: 'workspaces.entreprise.sections.purchases_desc',
      primaryRoute: '/app/stock/receiving',
      primaryLabelKey: 'workspaces.entreprise.cta_new_purchase',
      roles: ['ADMIN'],
      items: [
        { labelKey: 'workspaces.entreprise.nav.purchases', descKey: 'workspaces.entreprise.cards.purchases', route: '/app/stock/receiving', roles: ['ADMIN'] },
        { labelKey: 'workspaces.entreprise.nav.suppliers', descKey: 'workspaces.entreprise.cards.suppliers', route: '/app/admin/suppliers', roles: ['ADMIN'] },
        { labelKey: 'commercial.purchases.new_invoice_btn', descKey: 'workspaces.entreprise.cards.purchase_invoice', route: '/app/invoices/purchase/create', roles: ['ADMIN'] },
        { labelKey: 'workspaces.entreprise.nav.customers', descKey: 'workspaces.entreprise.cards.customers', route: '/app/admin/customers', roles: ['ADMIN'] },
      ],
    },
    {
      id: 'company',
      titleKey: 'workspaces.entreprise.sections.company_title',
      descKey: 'workspaces.entreprise.sections.company_desc',
      roles: ['ADMIN'],
      items: [
        { labelKey: 'nav.adminServices', descKey: 'workspaces.entreprise.cards.services', route: '/app/admin/services', roles: ['ADMIN'] },
        { labelKey: 'workspaces.entreprise.nav.company', descKey: 'workspaces.entreprise.cards.company', route: '/app/settings/company', roles: ['ADMIN'] },
        { labelKey: 'nav.users', descKey: 'workspaces.entreprise.cards.users', route: '/app/users', roles: ['ADMIN'] },
        { labelKey: 'nav.company_stamp', descKey: 'workspaces.entreprise.cards.stamp', route: '/app/settings/stamp', roles: ['ADMIN'] },
        { labelKey: 'nav.company_peripherals', descKey: 'workspaces.entreprise.cards.peripherals', route: '/app/settings', roles: ['ADMIN'] },
      ],
    },
  ];

  readonly visibleGroups = computed(() => {
    const role = this.session.role();
    if (!role) return [];
    return this.groups
      .filter((g) => g.roles.includes(role))
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.roles.includes(role)),
      }));
  });

  ngOnInit(): void {
    this.hubService
      .getSummary()
      .pipe(catchError(() => of(null)), takeUntilDestroyed(this.destroyRef))
      .subscribe((data) => {
        if (data) this.summary.set(data);
      });
  }
}
