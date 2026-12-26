import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthSessionService } from '../../../../core/services/auth-session.service';
import { StockBalanceStore } from '../../stores/stock-balance.store';
import { PageHeaderComponent } from '../../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../../shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '../../../../shared/ui/error-state.component';
import { EmptyStateComponent } from '../../../../shared/ui/empty-state.component';
import { SmpButtonComponent } from '../../../../shared/ui/smp-button.component';

@Component({
  selector: 'app-stock-dashboard-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    SkeletonListComponent,
    ErrorStateComponent,
    EmptyStateComponent,
    SmpButtonComponent,
  ],
  template: `
    <app-page-header
      [eyebrow]="(isAdmin() ? 'stock.dashboard.eyebrow_admin' : 'stock.dashboard.eyebrow_agent') | translate"
      [title]="'stock.dashboard.title' | translate"
      [description]="(isAdmin() ? 'stock.dashboard.desc_admin' : 'stock.dashboard.desc_agent') | translate"
    >
      <div class="header-action-group">
        <a smpButton variant="secondary" size="sm" routerLink="/app/stock/audit">
          {{ 'stock_audit.title' | translate }}
        </a>
        <a *ngIf="isAdmin()" smpButton variant="secondary" size="sm" routerLink="/app/stock/adjustment">
          {{ 'stock_adjustment.title' | translate }}
        </a>
        <button
          smpButton
          variant="icon"
          size="sm"
          type="button"
          [loading]="store.loading()"
          [disabled]="store.loading()"
          [attr.aria-label]="'stock.dashboard.refresh' | translate"
          [title]="'stock.dashboard.refresh' | translate"
          (click)="store.refresh()"
        >
          <svg *ngIf="!store.loading()" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="15" height="15" aria-hidden="true">
            <polyline points="23 4 23 10 17 10"></polyline>
            <polyline points="1 20 1 14 7 14"></polyline>
            <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
          </svg>
        </button>
        <a *ngIf="isAdmin()" smpButton variant="primary" size="sm" routerLink="/app/stock/entry">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" width="14" height="14" aria-hidden="true">
            <line x1="12" y1="5" x2="12" y2="19"></line>
            <line x1="5" y1="12" x2="19" y2="12"></line>
          </svg>
          <span>{{ 'stock.dashboard.primary_entry_cta' | translate }}</span>
        </a>
        <a *ngIf="!isAdmin()" smpButton variant="primary" size="sm" routerLink="/app/stock/exit">
          <span>{{ 'stock.dashboard.primary_exit_cta' | translate }}</span>
        </a>
      </div>
    </app-page-header>

    <app-skeleton-list *ngIf="store.loading()" [rows]="4" />

    <app-error-state
      *ngIf="!store.loading() && store.error()"
      [title]="'stock.dashboard.empty_loc_title' | translate"
      [description]="store.error()!"
      [retryLabel]="'error.retry_btn' | translate"
      (retry)="store.load()"
    />

    <ng-container *ngIf="!store.loading() && !store.error()">
      <app-error-state
        *ngIf="store.summaryError() as msg"
        [title]="'error.default_title' | translate"
        [description]="msg"
        [retryLabel]="'error.retry_btn' | translate"
        (retry)="store.load()"
      />

      <app-empty-state
        *ngIf="!store.summaryError() && !store.summary()"
        icon="LOC"
        [title]="'stock.dashboard.empty_loc_title' | translate"
        [description]="'stock.dashboard.empty_loc_desc' | translate"
      />

      <ng-container *ngIf="!store.summaryError() && store.summary() as s">
        <section
          class="kpi-strip"
          [class.has-valuation]="s.totalValuationPurchase != null"
          [attr.aria-label]="'stock.dashboard.summary_aria' | translate"
        >
          <a class="kpi-cell" routerLink="/app/products">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_products' | translate }}</span>
            <strong class="kpi-value">{{ s.totalProducts }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_products_hint' | translate }}</small>
          </a>

          <a class="kpi-cell" routerLink="/app/stock/audit">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_total_qty' | translate }}</span>
            <strong class="kpi-value">{{ s.totalQuantity }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_total_qty_hint' | translate }}</small>
          </a>

          <a class="kpi-cell" [routerLink]="isAdmin() ? '/app/stock/locations' : '/app/stock/organization'">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_locations' | translate }}</span>
            <strong class="kpi-value">{{ s.locationsCount }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_locations_hint' | translate }}</small>
          </a>

          <a class="kpi-cell" [class.tone-warning]="(s.lowStockCount ?? 0) > 0" routerLink="/app/products">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_low_stock' | translate }}</span>
            <strong class="kpi-value">{{ s.lowStockCount ?? 0 }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_low_stock_hint' | translate }}</small>
          </a>

          <a class="kpi-cell" [class.tone-danger]="(s.outOfStockCount ?? 0) > 0" routerLink="/app/products">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_out_of_stock' | translate }}</span>
            <strong class="kpi-value">{{ s.outOfStockCount ?? 0 }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_out_of_stock_hint' | translate }}</small>
          </a>

          <a *ngIf="s.totalValuationPurchase != null" class="kpi-cell" routerLink="/app/stock/audit">
            <span class="kpi-label">{{ 'stock.dashboard.kpi_valuation' | translate }}</span>
            <strong class="kpi-value kpi-value-sm">{{ formatCurrency(s.totalValuationPurchase, s.currency) }}</strong>
            <small class="kpi-hint">{{ 'stock.dashboard.kpi_valuation_hint' | translate }}</small>
          </a>
        </section>

        <div class="dashboard-grid">
          <div class="primary-column">
            <section class="panel" aria-labelledby="stock-recent-movements-title">
              <div class="panel-header">
                <div class="panel-heading">
                  <h2 id="stock-recent-movements-title">{{ 'stock.dashboard.recent_movements_title' | translate }}</h2>
                  <p class="panel-meta" *ngIf="s.totalMovements != null || s.adjustmentsCount != null; else scopeFallback">
                    <span>{{ s.totalMovements ?? 0 }} {{ 'stock.dashboard.flow_movements' | translate | lowercase }}</span>
                    <span aria-hidden="true">·</span>
                    <span>{{ s.adjustmentsCount ?? 0 }} {{ 'stock.dashboard.flow_adjustments' | translate | lowercase }}</span>
                  </p>
                  <ng-template #scopeFallback>
                    <p class="panel-meta">{{ 'stock.dashboard.scope_hint' | translate }}</p>
                  </ng-template>
                </div>
                <a smpButton variant="link" size="sm" routerLink="/app/stock/audit">
                  {{ 'stock.dashboard.view_all_audit' | translate }}
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
              </div>

              <div class="table-wrap" *ngIf="s.recentMovements?.length; else emptyMovements">
                <table class="data-table">
                  <thead>
                    <tr>
                      <th>{{ 'stock_audit.col_date' | translate }}</th>
                      <th>{{ 'stock_audit.col_type' | translate }}</th>
                      <th>{{ 'stock_audit.col_product' | translate }}</th>
                      <th class="num">{{ 'stock_audit.col_delta' | translate }}</th>
                      <th class="num">{{ 'stock_audit.col_balances' | translate }}</th>
                      <th>{{ 'stock_audit.col_user' | translate }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (m of s.recentMovements; track m.id) {
                      <tr>
                        <td class="cell-nowrap cell-muted">{{ m.createdAt ? (m.createdAt | date:'short') : '—' }}</td>
                        <td class="cell-nowrap">
                          <span class="mov-status" [attr.data-type]="movementTone(m.type)">{{ movementTypeLabel(m.type) }}</span>
                        </td>
                        <td class="cell-product">
                          <strong>{{ m.productName }}</strong>
                          <span class="cell-sku" *ngIf="m.sku"> · {{ m.sku }}</span>
                        </td>
                        <td class="cell-nowrap num">
                          <strong>{{ m.quantite }}</strong>
                          <span class="cell-muted" *ngIf="m.unite"> {{ m.unite }}</span>
                        </td>
                        <td class="cell-nowrap num">
                          <ng-container *ngIf="!m.isHistoricalPartial; else partialTag">
                            <span class="cell-muted">{{ m.previousBalance }}</span>
                            <span aria-hidden="true"> → </span>
                            <strong>{{ m.newBalance }}</strong>
                          </ng-container>
                          <ng-template #partialTag>
                            <span class="cell-muted">{{ 'stock_audit.partial_badge' | translate }}</span>
                          </ng-template>
                        </td>
                        <td class="cell-nowrap cell-muted">{{ m.performedBy || '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>

              <ng-template #emptyMovements>
                <div class="panel-empty">
                  <strong>{{ 'stock.dashboard.recent_empty_title' | translate }}</strong>
                  <p>{{ 'stock.dashboard.recent_empty_desc' | translate }}</p>
                  <div class="panel-empty-actions">
                    <a *ngIf="isAdmin()" smpButton variant="secondary" size="sm" routerLink="/app/stock/entry">
                      {{ 'stock.dashboard.primary_entry_cta' | translate }}
                    </a>
                    <a *ngIf="!isAdmin()" smpButton variant="secondary" size="sm" routerLink="/app/stock/exit">
                      {{ 'stock.dashboard.primary_exit_cta' | translate }}
                    </a>
                  </div>
                </div>
              </ng-template>
            </section>

            <section class="panel locations-section" aria-labelledby="stock-location-summary-title">
              <div class="panel-header">
                <div class="panel-heading">
                  <h2 id="stock-location-summary-title">{{ 'stock.dashboard.location_title' | translate }}</h2>
                  <p class="panel-meta">{{ store.perLocation().length }} {{ 'stock.dashboard.summary_locations' | translate | lowercase }}</p>
                </div>
                <a smpButton variant="link" size="sm" [routerLink]="isAdmin() ? '/app/stock/locations' : '/app/stock/organization'">
                  {{ 'nav.stockLocations' | translate }}
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
              </div>

              <app-error-state
                *ngIf="store.perLocationError() as perr"
                [title]="'error.default_title' | translate"
                [description]="perr"
                [retryLabel]="'error.retry_btn' | translate"
                (retry)="store.load()"
              />

              <div class="location-grid" *ngIf="!store.perLocationError()">
                <a class="loc-card" *ngFor="let loc of store.perLocation()" [routerLink]="['/app/stock/locations', loc.locationCode]">
                  <div class="loc-head">
                    <strong>{{ loc.locationCode }}</strong>
                    <span class="loc-qty">{{ loc.totalQuantity }}</span>
                  </div>
                  <div class="loc-meta">
                    <span>{{ loc.productCount }} {{ 'stock.dashboard.loc_products_suffix' | translate }}</span>
                    <ng-container *ngIf="loc.lastMovement">
                      <span aria-hidden="true">·</span>
                      <span>{{ loc.lastMovement | date:'short' }}</span>
                    </ng-container>
                  </div>
                </a>
                <div class="loc-empty" *ngIf="!store.perLocation().length">
                  {{ 'stock.dashboard.empty_loc_desc' | translate }}
                </div>
              </div>
            </section>
          </div>

          <aside class="rail-column">
            <section class="panel alerts-panel" aria-labelledby="stock-alerts-title">
              <div class="panel-header">
                <div class="panel-heading">
                  <h2 id="stock-alerts-title">{{ 'stock.dashboard.alerts_title' | translate }}</h2>
                  <p class="panel-meta">{{ 'stock.dashboard.alerts_subtitle' | translate }}</p>
                </div>
              </div>

              <div class="alerts-body" *ngIf="(s.lowStockCount ?? 0) > 0 || (s.outOfStockCount ?? 0) > 0; else healthyAlerts">
                <a class="alert-row" [class.has-alert]="(s.outOfStockCount ?? 0) > 0" data-tone="danger" routerLink="/app/products">
                  <span class="alert-label">{{ 'stock.dashboard.alerts_out_label' | translate }}</span>
                  <strong class="alert-count">{{ s.outOfStockCount ?? 0 }}</strong>
                </a>
                <a class="alert-row" [class.has-alert]="(s.lowStockCount ?? 0) > 0" data-tone="warning" routerLink="/app/products">
                  <span class="alert-label">{{ 'stock.dashboard.alerts_low_label' | translate }}</span>
                  <strong class="alert-count">{{ s.lowStockCount ?? 0 }}</strong>
                </a>
                <div class="alerts-actions">
                  <a smpButton variant="secondary" size="sm" routerLink="/app/products">
                    {{ 'stock.dashboard.alerts_action_catalog' | translate }}
                  </a>
                  <a *ngIf="isAdmin()" smpButton variant="outline" size="sm" routerLink="/app/stock/receiving">
                    {{ 'stock.dashboard.alerts_action_receiving' | translate }}
                  </a>
                  <a *ngIf="!isAdmin()" smpButton variant="outline" size="sm" routerLink="/app/stock/inventory">
                    {{ 'stock.dashboard.alerts_action_inventory' | translate }}
                  </a>
                </div>
              </div>

              <ng-template #healthyAlerts>
                <div class="alerts-healthy">
                  <strong>{{ 'stock.dashboard.alerts_healthy_title' | translate }}</strong>
                  <p>{{ 'stock.dashboard.alerts_healthy_desc' | translate }}</p>
                </div>
              </ng-template>
            </section>

            <section class="panel actions-section" aria-labelledby="stock-quick-actions-title">
              <div class="panel-header">
                <div class="panel-heading">
                  <h2 id="stock-quick-actions-title">{{ 'stock.dashboard.actions_aria' | translate }}</h2>
                </div>
              </div>

              <nav class="action-list" *ngIf="isAdmin(); else agentActions" [attr.aria-label]="'stock.dashboard.actions_aria' | translate">
                <a class="quick-action" data-stock-action="entry" routerLink="/app/stock/entry">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_in_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_in_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="exit" routerLink="/app/stock/exit">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_out_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_out_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="adjustment" routerLink="/app/stock/adjustment">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_adjustment_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_adjustment_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="transfer" routerLink="/app/stock/transfers">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_transfer_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_transfer_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="inventory" routerLink="/app/stock/inventory">
                  <div class="qa-copy">
                    <strong>{{ 'nav.stock_inventory_sessions' | translate }}</strong>
                    <span>{{ 'nav.stock_inventory_sessions_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="audit" routerLink="/app/stock/audit">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_audit_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_audit_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="locations" routerLink="/app/stock/locations">
                  <div class="qa-copy">
                    <strong>{{ 'nav.stock_locations_config' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_locations_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
                <a class="quick-action" data-stock-action="catalog" routerLink="/app/products">
                  <div class="qa-copy">
                    <strong>{{ 'stock.dashboard.action_products_label' | translate }}</strong>
                    <span>{{ 'stock.dashboard.action_products_desc' | translate }}</span>
                  </div>
                  <span class="dir-chevron" aria-hidden="true">›</span>
                </a>
              </nav>

              <ng-template #agentActions>
                <nav class="action-list" [attr.aria-label]="'stock.dashboard.actions_aria' | translate">
                  <a class="quick-action" data-stock-action="exit" routerLink="/app/stock/exit">
                    <div class="qa-copy">
                      <strong>{{ 'stock.dashboard.action_out_label' | translate }}</strong>
                      <span>{{ 'stock.dashboard.action_agent_exit_desc' | translate }}</span>
                    </div>
                    <span class="dir-chevron" aria-hidden="true">›</span>
                  </a>
                  <a class="quick-action" data-stock-action="inventory" routerLink="/app/stock/inventory">
                    <div class="qa-copy">
                      <strong>{{ 'nav.stock_inventory_sessions' | translate }}</strong>
                      <span>{{ 'stock.dashboard.action_agent_inventory_desc' | translate }}</span>
                    </div>
                    <span class="dir-chevron" aria-hidden="true">›</span>
                  </a>
                  <a class="quick-action" data-stock-action="audit" routerLink="/app/stock/audit">
                    <div class="qa-copy">
                      <strong>{{ 'stock.dashboard.action_audit_label' | translate }}</strong>
                      <span>{{ 'stock.dashboard.action_audit_desc' | translate }}</span>
                    </div>
                    <span class="dir-chevron" aria-hidden="true">›</span>
                  </a>
                  <a class="quick-action" data-stock-action="locations" routerLink="/app/stock/organization">
                    <div class="qa-copy">
                      <strong>{{ 'nav.stock_organization' | translate }}</strong>
                      <span>{{ 'stock.dashboard.action_agent_locations_desc' | translate }}</span>
                    </div>
                    <span class="dir-chevron" aria-hidden="true">›</span>
                  </a>
                  <a class="quick-action" data-stock-action="catalog" routerLink="/app/products">
                    <div class="qa-copy">
                      <strong>{{ 'stock.dashboard.action_products_label' | translate }}</strong>
                      <span>{{ 'stock.dashboard.action_products_desc' | translate }}</span>
                    </div>
                    <span class="dir-chevron" aria-hidden="true">›</span>
                  </a>
                </nav>
              </ng-template>
            </section>
          </aside>
        </div>
      </ng-container>
    </ng-container>
  `,
  styles: [`
    :host {
      display: block;
    }

    .header-action-group {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }

    /* ── Unified Hairline KPI Strip ─────────────────────────────────────── */
    .kpi-strip {
      display: grid;
      grid-template-columns: repeat(5, minmax(0, 1fr));
      margin-bottom: var(--smp-space-4);
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
    }
    .kpi-strip.has-valuation {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .kpi-cell {
      display: grid;
      align-content: start;
      gap: 4px;
      padding: 14px 16px;
      min-width: 0;
      text-decoration: none;
      color: inherit;
      border-inline-end: 1px solid var(--smp-border-soft);
      transition: background 140ms ease;
    }
    .kpi-cell:last-child {
      border-inline-end: none;
    }
    .kpi-cell:hover {
      background: var(--smp-surface-soft);
    }
    .kpi-cell:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
    }
    .kpi-label {
      color: var(--smp-muted);
      font-size: var(--smp-text-xs);
      font-weight: 600;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .kpi-value {
      font-size: clamp(1.35rem, 1.9vw, 1.7rem);
      font-weight: 700;
      letter-spacing: -0.03em;
      line-height: 1.1;
      color: var(--smp-text);
      font-variant-numeric: tabular-nums;
    }
    .kpi-value-sm {
      font-size: clamp(1.05rem, 1.35vw, 1.25rem);
      line-height: 1.3;
    }
    .kpi-hint {
      color: var(--smp-muted);
      font-size: 0.72rem;
      line-height: 1.3;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .kpi-cell.tone-warning .kpi-value {
      color: var(--smp-warning-deep, var(--smp-warning));
    }
    .kpi-cell.tone-danger .kpi-value {
      color: var(--smp-danger);
    }

    /* ── Balanced 2-Column Workspace ────────────────────────────────────── */
    .dashboard-grid {
      display: grid;
      grid-template-columns: minmax(0, 1.65fr) minmax(290px, 1fr);
      gap: var(--smp-space-4);
      align-items: start;
    }
    .primary-column,
    .rail-column {
      display: grid;
      gap: var(--smp-space-4);
      min-width: 0;
    }

    .panel {
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-md);
      background: var(--smp-surface);
      overflow: hidden;
      min-width: 0;
    }
    .panel-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 14px 16px;
      border-bottom: 1px solid var(--smp-border-soft);
    }
    .panel-heading {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .panel-heading h2 {
      margin: 0;
      font-size: var(--smp-text-md, 0.96rem);
      font-weight: 700;
      letter-spacing: -0.015em;
      color: var(--smp-text);
      line-height: 1.3;
    }
    .panel-meta {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      margin: 0;
      font-size: var(--smp-text-xs);
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }

    /* ── Dense Recent Movements Table ───────────────────────────────────── */
    .table-wrap {
      overflow-x: auto;
    }
    .data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--smp-text-sm);
    }
    .data-table th {
      text-align: start;
      padding: 9px 14px;
      font-size: 0.72rem;
      font-weight: 600;
      color: var(--smp-muted);
      border-bottom: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      white-space: nowrap;
    }
    .data-table td {
      padding: 10px 14px;
      border-bottom: 1px solid var(--smp-border-soft);
      vertical-align: middle;
      color: var(--smp-text);
    }
    .data-table tbody tr:last-child td {
      border-bottom: none;
    }
    .data-table tbody tr:hover td {
      background: var(--smp-surface-soft);
    }
    .data-table .num {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    .cell-nowrap {
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .cell-muted {
      color: var(--smp-muted);
    }
    .cell-product {
      min-width: 160px;
    }
    .cell-sku {
      color: var(--smp-muted);
      font-size: var(--smp-text-xs);
    }
    .mov-status {
      font-size: var(--smp-text-xs);
      font-weight: 700;
      color: var(--smp-text-secondary);
    }
    .mov-status[data-type="in"] { color: var(--smp-success-deep, var(--smp-success)); }
    .mov-status[data-type="out"] { color: var(--smp-danger); }
    .mov-status[data-type="adj"] { color: var(--smp-warning-deep, var(--smp-warning)); }
    .mov-status[data-type="transfer"] { color: var(--smp-violet); }

    .panel-empty {
      display: grid;
      justify-items: start;
      gap: 6px;
      padding: 24px 16px;
    }
    .panel-empty strong {
      font-size: var(--smp-text-sm);
      color: var(--smp-text);
    }
    .panel-empty p {
      margin: 0;
      max-width: 52ch;
      font-size: var(--smp-text-xs);
      color: var(--smp-muted);
      line-height: 1.5;
    }
    .panel-empty-actions {
      margin-top: 6px;
    }

    /* ── Location Distribution Grid ─────────────────────────────────────── */
    .location-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: 10px;
      padding: 14px 16px;
    }
    .loc-card {
      display: grid;
      align-content: start;
      gap: 6px;
      min-width: 0;
      padding: 12px 14px;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-sm);
      background: var(--smp-surface);
      text-decoration: none;
      color: inherit;
      transition: border-color 140ms ease, background 140ms ease;
    }
    .loc-card:hover {
      border-color: var(--smp-primary);
      background: var(--smp-surface-soft);
    }
    .loc-card:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: 2px;
    }
    .loc-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 8px;
    }
    .loc-head strong {
      font-size: var(--smp-text-sm);
      font-weight: 700;
      color: var(--smp-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .loc-qty {
      font-size: 1rem;
      font-weight: 700;
      color: var(--smp-primary);
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .loc-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 5px;
      font-size: 0.72rem;
      color: var(--smp-muted);
      font-variant-numeric: tabular-nums;
    }
    .loc-empty {
      grid-column: 1 / -1;
      padding: 16px;
      border: 1px dashed var(--smp-border);
      border-radius: var(--smp-radius-sm);
      color: var(--smp-muted);
      font-size: var(--smp-text-sm);
    }

    /* ── Alerts Rail Panel ──────────────────────────────────────────────── */
    .alerts-body {
      display: grid;
    }
    .alert-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid var(--smp-border-soft);
      text-decoration: none;
      color: var(--smp-text);
      transition: background 140ms ease;
    }
    .alert-row:hover {
      background: var(--smp-surface-soft);
    }
    .alert-row:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
    }
    .alert-label {
      font-size: var(--smp-text-sm);
      color: var(--smp-text-secondary);
      font-weight: 500;
    }
    .alert-count {
      font-size: 1.05rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      color: var(--smp-muted);
    }
    .alert-row.has-alert[data-tone="danger"] .alert-count { color: var(--smp-danger); }
    .alert-row.has-alert[data-tone="danger"] .alert-label { color: var(--smp-text); font-weight: 600; }
    .alert-row.has-alert[data-tone="warning"] .alert-count { color: var(--smp-warning-deep, var(--smp-warning)); }
    .alert-row.has-alert[data-tone="warning"] .alert-label { color: var(--smp-text); font-weight: 600; }
    .alerts-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 12px 16px;
    }
    .alerts-healthy {
      display: grid;
      gap: 4px;
      padding: 16px;
    }
    .alerts-healthy strong {
      font-size: var(--smp-text-sm);
      color: var(--smp-success-deep, var(--smp-success));
    }
    .alerts-healthy p {
      margin: 0;
      font-size: var(--smp-text-xs);
      color: var(--smp-muted);
      line-height: 1.45;
    }

    /* ── Compact Quick Actions List ─────────────────────────────────────── */
    .action-list {
      display: grid;
    }
    .quick-action {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 12px;
      padding: 11px 16px;
      border-bottom: 1px solid var(--smp-border-soft);
      text-decoration: none;
      color: var(--smp-text);
      transition: background 140ms ease;
    }
    .quick-action:last-child {
      border-bottom: none;
    }
    .quick-action:hover {
      background: var(--smp-surface-soft);
    }
    .quick-action:focus-visible {
      outline: 2px solid var(--smp-focus-ring, var(--smp-primary));
      outline-offset: -2px;
    }
    .qa-copy {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .qa-copy strong {
      font-size: var(--smp-text-sm);
      font-weight: 600;
      color: var(--smp-text);
      line-height: 1.3;
    }
    .qa-copy span {
      font-size: 0.74rem;
      color: var(--smp-muted);
      line-height: 1.35;
      overflow-wrap: anywhere;
    }
    .dir-chevron {
      display: inline-block;
      color: var(--smp-muted);
      font-size: 1.15rem;
      line-height: 1;
      transition: transform 140ms ease, color 140ms ease;
    }
    .quick-action:hover .dir-chevron {
      color: var(--smp-primary);
      transform: translateX(2px);
    }
    :host-context(html[dir="rtl"]) .dir-chevron {
      transform: scaleX(-1);
    }
    :host-context(html[dir="rtl"]) .quick-action:hover .dir-chevron {
      transform: scaleX(-1) translateX(2px);
    }

    /* ── Responsive Breakpoints (1920, 1366, tablet, mobile) ────────────── */
    @media (max-width: 1200px) {
      .kpi-strip,
      .kpi-strip.has-valuation {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
      .kpi-cell {
        border-bottom: 1px solid var(--smp-border-soft);
      }
      .kpi-cell:nth-child(3n) {
        border-inline-end: none;
      }
    }
    @media (max-width: 1080px) {
      .dashboard-grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @media (max-width: 640px) {
      .header-action-group {
        justify-content: flex-start;
      }
      .kpi-strip,
      .kpi-strip.has-valuation {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      .kpi-cell:nth-child(3n) {
        border-inline-end: 1px solid var(--smp-border-soft);
      }
      .kpi-cell:nth-child(2n) {
        border-inline-end: none;
      }
      .panel-header {
        flex-wrap: wrap;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .kpi-cell, .loc-card, .alert-row, .quick-action, .dir-chevron {
        transition: none;
      }
    }
  `],
})
export class DashboardPage implements OnInit {
  readonly store = inject(StockBalanceStore);
  private readonly session = inject(AuthSessionService);
  private readonly translate = inject(TranslateService);
  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');

  ngOnInit(): void {
    this.store.load();
  }

  formatCurrency(value: number, currency?: string): string {
    const num = Number(value || 0).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
    return `${num} ${currency || 'TND'}`;
  }

  movementTone(type?: string): string {
    const t = String(type || '').toUpperCase();
    if (['IN', 'ENTREE', 'INITIALIZATION'].includes(t)) return 'in';
    if (['OUT', 'SORTIE'].includes(t)) return 'out';
    if (t === 'ADJUSTMENT') return 'adj';
    if (['TRANSFER', 'TRANSFERT'].includes(t)) return 'transfer';
    return 'default';
  }

  movementTypeLabel(type?: string): string {
    const t = String(type || '').toUpperCase();
    const key = `stock_audit.type_${t.toLowerCase()}`;
    const label = this.translate.instant(key);
    return label !== key ? label : (type || '—');
  }
}
