import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';

@Component({
  selector: 'app-stock',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe, PageHeaderComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stock-page">
      <app-page-header
        [eyebrow]="'nav.stock' | translate"
        [title]="'nav.stock' | translate"
        [description]="'nav.stock_desc' | translate"
        [hasActions]="true"
      >
        <a *ngIf="isAdmin()" class="smp-action-primary" routerLink="/app/stock/entry">
          {{ 'stock.dashboard.primary_entry_cta' | translate }}
        </a>
        <a *ngIf="!isAdmin()" class="smp-action-primary" routerLink="/app/stock/exit">
          {{ 'stock.dashboard.primary_exit_cta' | translate }}
        </a>
      </app-page-header>

      <nav class="stock-cards" [attr.aria-label]="'nav.stock' | translate">
        <a class="stock-card" data-tone="dashboard" routerLink="/app/stock/dashboard">
          <div class="card-copy">
            <strong>{{ 'stock.dashboard.title' | translate }}</strong>
            <small>{{ isAdmin() ? ('stock.dashboard.desc_admin' | translate) : ('stock.dashboard.desc_agent' | translate) }}</small>
          </div>
          <span class="card-arrow" aria-hidden="true">›</span>
        </a>

        <a class="stock-card" data-tone="overview" routerLink="/app/stock-info">
          <div class="card-copy">
            <strong>{{ 'nav.stockInfo' | translate }}</strong>
            <small>{{ 'nav.stockInfo_desc' | translate }}</small>
          </div>
          <span class="card-arrow" aria-hidden="true">›</span>
        </a>

        <a class="stock-card" data-tone="locations" [routerLink]="isAdmin() ? '/app/stock/locations' : '/app/stock/organization'">
          <div class="card-copy">
            <strong>{{ 'nav.stockLocations' | translate }}</strong>
            <small>{{ 'nav.stockLocations_desc' | translate }}</small>
          </div>
          <span class="card-arrow" aria-hidden="true">›</span>
        </a>

        <a class="stock-card" data-tone="movements" routerLink="/app/causal/timeline">
          <div class="card-copy">
            <strong>{{ 'nav.stock_movements' | translate }}</strong>
            <small>{{ 'nav.stockMovements_desc' | translate }}</small>
          </div>
          <span class="card-arrow" aria-hidden="true">›</span>
        </a>
      </nav>

      <section class="stock-ops-bar" [attr.aria-label]="'stock.dashboard.actions_aria' | translate">
        <h2>{{ 'stock.dashboard.actions_aria' | translate }}</h2>
        <div class="ops-links">
          <a *ngIf="isAdmin()" routerLink="/app/stock/entry">{{ 'stock.dashboard.action_in_label' | translate }}</a>
          <a routerLink="/app/stock/exit">{{ 'stock.dashboard.action_out_label' | translate }}</a>
          <a *ngIf="isAdmin()" routerLink="/app/stock/adjustment">{{ 'stock.dashboard.action_adjustment_label' | translate }}</a>
          <a *ngIf="isAdmin()" routerLink="/app/stock/transfers">{{ 'stock.dashboard.action_transfer_label' | translate }}</a>
          <a routerLink="/app/stock/inventory">{{ 'nav.stock_inventory_sessions' | translate }}</a>
          <a routerLink="/app/stock/audit">{{ 'stock.dashboard.action_audit_label' | translate }}</a>
          <a routerLink="/app/products">{{ 'stock.dashboard.action_products_label' | translate }}</a>
        </div>
      </section>
    </div>
  `,
  styles: [
    `
      .stock-page {
        width: min(100% - 32px, 1120px);
        margin-inline: auto;
        padding-block: 8px 32px;
        display: grid;
        gap: 16px;
      }
      .stock-cards {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-md);
        background: var(--smp-surface);
        overflow: hidden;
      }
      .stock-card {
        display: grid;
        grid-template-columns: minmax(0, 1fr) 20px;
        align-items: center;
        gap: var(--smp-space-3);
        min-height: 92px;
        padding: 16px 18px;
        color: var(--smp-text);
        text-decoration: none;
        border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
        border-bottom: 1px solid var(--smp-border-soft, var(--smp-border));
        transition: background 140ms ease;
      }
      .stock-card:nth-child(2n) { border-inline-end: none; }
      .stock-card:nth-last-child(-n + 2) { border-bottom: none; }
      .stock-card:hover { background: var(--smp-surface-soft); }
      .stock-card:focus-visible { outline: 2px solid var(--smp-focus-ring, var(--smp-primary)); outline-offset: -2px; }
      .card-copy { display: grid; gap: 4px; min-width: 0; }
      .stock-card strong { font-size: var(--smp-text-md); font-weight: 700; line-height: 1.3; overflow-wrap: anywhere; }
      .stock-card small { color: var(--smp-muted); font-size: var(--smp-text-sm); line-height: 1.45; overflow-wrap: anywhere; }
      .card-arrow { display: inline-block; color: var(--smp-muted); font-size: 1.35rem; line-height: 1; text-align: end; transition: transform 140ms ease, color 140ms ease; }
      .stock-card:hover .card-arrow { color: var(--smp-primary); transform: translateX(2px); }
      :host-context(html[dir="rtl"]) .card-arrow { transform: scaleX(-1); }
      :host-context(html[dir="rtl"]) .stock-card:hover .card-arrow { transform: scaleX(-1) translateX(2px); }

      .stock-ops-bar {
        display: grid;
        gap: 10px;
        padding: 14px 18px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-md);
        background: var(--smp-surface);
      }
      .stock-ops-bar h2 {
        margin: 0;
        font-size: 0.84rem;
        font-weight: 700;
        color: var(--smp-muted);
      }
      .ops-links {
        display: flex;
        flex-wrap: wrap;
        gap: 8px 18px;
      }
      .ops-links a {
        font-size: 0.86rem;
        font-weight: 600;
        color: var(--smp-primary);
        text-decoration: none;
        white-space: nowrap;
      }
      .ops-links a:hover {
        text-decoration: underline;
      }

      @media (max-width: 640px) {
        .stock-page { width: min(100% - 24px, 1120px); }
        .stock-cards { grid-template-columns: minmax(0, 1fr); }
        .stock-card {
          min-height: 80px;
          border-inline-end: none !important;
          border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)) !important;
        }
        .stock-card:last-child { border-bottom: none !important; }
      }
      @media (prefers-reduced-motion: reduce) {
        .stock-card, .card-arrow { transition: none; }
      }
    `,
  ],
})
export class StockPage {
  private readonly session = inject(AuthSessionService);
  readonly isAdmin = computed(() => (this.session.role() ?? 'ADMIN') === 'ADMIN');
}
