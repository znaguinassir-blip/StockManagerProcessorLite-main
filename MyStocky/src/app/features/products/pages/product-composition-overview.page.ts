import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, finalize, of } from 'rxjs';
import { AuthSessionService } from '../../../core/services/auth-session.service';
import { CompanyService } from '../../../core/services/company.service';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { ProductRepository } from '../data/product.repository';
import { ProductSummary, UnitConversionRule, toUiUnit, unitLabel } from '../models/product.model';
import { ProductCompositionService } from '../services/product-composition.service';

@Component({
  selector: 'app-product-composition-overview-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    TranslatePipe,
    PageHeaderComponent,
    SkeletonListComponent,
    EmptyStateComponent,
    SmpButtonComponent,
  ],
  template: `
    <app-page-header
      [eyebrow]="'workspaces.composition.eyebrow' | translate"
      [title]="'workspaces.composition.title' | translate"
      [description]="'workspaces.composition.desc' | translate"
    >
      <a smpButton variant="secondary" size="sm" routerLink="/app/products/universal">
        {{ 'workspaces.stock.nav.universalCatalog' | translate }}
      </a>
      <a smpButton variant="secondary" size="sm" routerLink="/app/products/brands">
        {{ 'workspaces.stock.nav.brands' | translate }}
      </a>
    </app-page-header>

    <!-- PRECISION & HISTORY RULE NOTICE -->
    <section class="concept-banner" role="note">
      <div class="concept-icon" aria-hidden="true">⇄</div>
      <div class="concept-copy">
        <strong>{{ 'workspaces.composition.history_rule_title' | translate }}</strong>
        <span>{{ 'workspaces.composition.history_rule_body' | translate }}</span>
      </div>
    </section>

    <!-- UNIFIED HAIRLINE KPI STRIP -->
    <section class="kpi-strip">
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.composition.kpi_total' | translate }}</span>
        <strong class="kpi-value tabular">{{ products().length }}</strong>
      </article>
      <article class="kpi-tile tone-primary">
        <span class="kpi-label">{{ 'workspaces.composition.kpi_multi' | translate }}</span>
        <strong class="kpi-value tabular">{{ multiCount() }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.composition.kpi_simple' | translate }}</span>
        <strong class="kpi-value tabular">{{ simpleCount() }}</strong>
      </article>
      <article class="kpi-tile">
        <span class="kpi-label">{{ 'workspaces.composition.kpi_rules' | translate }}</span>
        <strong class="kpi-value tabular">{{ totalRulesCount() }}</strong>
      </article>
    </section>

    <!-- UNIFIED SEARCH & SEGMENTED FILTER BAR -->
    <section class="comp-toolbar">
      <div class="search-wrap">
        <svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15" aria-hidden="true">
          <circle cx="11" cy="11" r="8" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </svg>
        <input
          type="search"
          class="comp-search"
          [ngModel]="search()"
          (ngModelChange)="search.set($event)"
          [placeholder]="'workspaces.composition.search_ph' | translate"
          [attr.aria-label]="'workspaces.composition.search_ph' | translate"
        />
      </div>
      <div class="filter-toggle" role="group">
        <button type="button" [class.active]="filter() === 'ALL'" (click)="filter.set('ALL')">
          {{ 'workspaces.composition.filter_all' | translate }} ({{ products().length }})
        </button>
        <button type="button" [class.active]="filter() === 'MULTI'" (click)="filter.set('MULTI')">
          {{ 'workspaces.composition.filter_multi' | translate }} ({{ multiCount() }})
        </button>
        <button type="button" [class.active]="filter() === 'SIMPLE'" (click)="filter.set('SIMPLE')">
          {{ 'workspaces.composition.filter_simple' | translate }} ({{ simpleCount() }})
        </button>
      </div>
    </section>

    <app-skeleton-list *ngIf="loading()" [rows]="5" />

    <!-- COMPOSITION CARDS -->
    <section class="comp-grid" *ngIf="!loading() && filteredProducts().length">
      <article class="comp-card" *ngFor="let p of filteredProducts(); trackBy: trackById">
        <header class="comp-card-head">
          <div class="head-copy">
            <div class="head-meta">
              <span class="sku-text mono">{{ p.reference || p.id }}</span>
              <span class="cat-text" *ngIf="p.category">· {{ p.category }}</span>
            </div>
            <h3>{{ p.designation }}</h3>
          </div>
          <div class="head-actions">
            <a smpButton variant="secondary" size="sm" [routerLink]="['/app/products', p.id]">
              {{ 'workspaces.composition.view_product' | translate }}
            </a>
            <a
              *ngIf="isAdmin()"
              smpButton
              variant="secondary"
              size="sm"
              [routerLink]="['/app/products', p.id, 'units']"
            >
              {{ 'workspaces.composition.configure_btn' | translate }}
            </a>
          </div>
        </header>

        <!-- UNIFIED HAIRLINE EQUIVALENCE STRIP -->
        <div class="equiv-strip">
          <div class="eq-cell is-base">
            <span class="eq-label">{{ 'workspaces.composition.base_unit_label' | translate }}</span>
            <strong class="eq-value">{{ baseUnitLabel(p) }}</strong>
            <small>{{ 'workspaces.composition.stock_unit_hint' | translate }}</small>
          </div>

          <div class="eq-cell" *ngFor="let rule of orderedRules(p)">
            <span class="eq-label">{{ ruleLabel(rule.fromUnit) }}</span>
            <strong class="eq-value tabular" dir="ltr">×{{ formatQty(rule.factor) }}</strong>
            <small>{{ equivalenceLine(rule, p) }}</small>
          </div>

          <div class="eq-cell is-stock">
            <span class="eq-label">{{ 'workspaces.composition.stock_label' | translate }}</span>
            <strong class="eq-value tabular">{{ formatQty(p.stockTotal ?? 0) }} {{ baseUnitLabel(p) }}</strong>
            <small *ngIf="stockEquivalence(p) as eq">{{ eq }}</small>
          </div>
        </div>

        <!-- COMPACT FOOTER MATRIX -->
        <footer class="comp-card-foot">
          <div class="foot-row">
            <span class="foot-lbl">{{ 'workspaces.composition.allowed_sales' | translate }}</span>
            <span class="foot-val">{{ formatUnitList(salesUnits(p)) }}</span>
          </div>
          <div class="foot-row" *ngIf="availableUnits(p).length">
            <span class="foot-lbl">{{ 'workspaces.composition.price_matrix_label' | translate }}</span>
            <div class="price-list tabular">
              <span class="price-entry" *ngFor="let u of availableUnits(p)">
                <strong>{{ labelFor(u) }}</strong>
                <span>{{ formatPrice(purchasePrice(p, u)) }} <small>{{ 'workspaces.composition.buy_short' | translate }}</small></span>
                <span *ngIf="salePrice(p, u) !== null">· {{ formatPrice(salePrice(p, u)) }} <small>{{ 'workspaces.composition.sale_short' | translate }}</small></span>
              </span>
            </div>
          </div>
        </footer>
      </article>
    </section>

    <app-empty-state
      *ngIf="!loading() && !filteredProducts().length"
      icon="PR"
      [title]="'workspaces.composition.empty_title' | translate"
      [description]="'workspaces.composition.empty_desc' | translate"
    />
  `,
  styles: [`
    :host { display: grid; gap: 14px; }

    .concept-banner {
      display: flex; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 10px 14px;
      border-radius: var(--smp-radius-md); border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
    }
    .concept-icon {
      width: 24px; height: 24px; border-radius: 50%; flex-shrink: 0;
      display: grid; place-items: center;
      background: var(--smp-primary-soft); color: var(--smp-primary);
      font-weight: 700; font-size: 0.78rem;
    }
    .concept-copy { flex: 1; min-width: 220px; display: flex; flex-direction: column; gap: 1px; font-size: 0.78rem; }
    .concept-copy strong { color: var(--smp-text); font-weight: 600; }
    .concept-copy span { color: var(--smp-muted); line-height: 1.4; }

    .kpi-strip {
      display: grid; grid-template-columns: repeat(4, minmax(0, 1fr));
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-md);
      background: var(--smp-surface); overflow: hidden;
    }
    .kpi-tile {
      display: grid; align-content: start; gap: 3px;
      padding: 12px 16px; min-width: 0;
      border-inline-end: 1px solid var(--smp-border-soft, var(--smp-border));
    }
    .kpi-tile:last-child { border-inline-end: none; }
    .kpi-tile.tone-primary .kpi-value { color: var(--smp-primary); }
    .kpi-label { font-size: 0.72rem; font-weight: 600; color: var(--smp-muted); line-height: 1.3; }
    .kpi-value { font-size: 1.35rem; font-weight: 700; color: var(--smp-text); line-height: 1.15; letter-spacing: -0.02em; }

    .comp-toolbar {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px;
      padding: 10px 14px; border: 1px solid var(--smp-border); border-radius: var(--smp-radius-md);
      background: var(--smp-surface-soft);
    }
    .search-wrap { position: relative; flex: 1 1 260px; min-width: 200px; }
    .search-icon { position: absolute; inset-inline-start: 10px; top: 50%; transform: translateY(-50%); color: var(--smp-muted); pointer-events: none; }
    .comp-search {
      box-sizing: border-box; width: 100%; height: 36px;
      padding-inline-start: 32px; padding-inline-end: 10px;
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface); color: var(--smp-text);
      font: inherit; font-size: 0.82rem; font-weight: 500; outline: none;
    }
    .comp-search:focus { border-color: var(--smp-primary); box-shadow: 0 0 0 2px var(--smp-primary-soft); }

    .filter-toggle {
      display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 2px;
      border-radius: var(--smp-radius-sm); border: 1px solid var(--smp-border);
      background: var(--smp-surface);
    }
    .filter-toggle button {
      height: 30px; padding: 0 11px; border: 0; border-radius: 6px;
      background: transparent; color: var(--smp-muted);
      font: inherit; font-size: 0.75rem; font-weight: 600; cursor: pointer; white-space: nowrap;
    }
    .filter-toggle button:hover:not(.active) { color: var(--smp-text); background: var(--smp-surface-soft); }
    .filter-toggle button.active { background: var(--smp-primary); color: #fff; }

    .comp-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(460px, 1fr)); gap: 14px; }
    .comp-card {
      display: grid; gap: 12px; padding: 16px;
      border-radius: var(--smp-radius-md); border: 1px solid var(--smp-border);
      background: var(--smp-surface);
    }
    .comp-card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .head-copy { min-width: 0; flex: 1; }
    .head-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 0.74rem; color: var(--smp-muted); }
    .sku-text { font-weight: 600; color: var(--smp-primary); }
    .head-copy h3 { margin: 2px 0 0; font-size: 0.98rem; font-weight: 700; color: var(--smp-text); }
    .head-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

    .equiv-strip {
      display: grid; grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
      border: 1px solid var(--smp-border); border-radius: var(--smp-radius-sm);
      background: var(--smp-surface-soft); overflow: hidden;
    }
    .eq-cell {
      display: grid; align-content: start; gap: 2px;
      padding: 10px 12px; min-width: 0;
      border-inline-end: 1px solid var(--smp-border);
    }
    .eq-cell:last-child { border-inline-end: none; }
    .eq-label { font-size: 0.7rem; font-weight: 500; color: var(--smp-muted); }
    .eq-value { font-size: 1rem; font-weight: 700; color: var(--smp-text); }
    .eq-cell.is-base .eq-value { color: var(--smp-primary); }
    .eq-cell.is-stock .eq-value { color: var(--smp-success-deep, var(--smp-success)); }
    .eq-cell small { font-size: 0.72rem; color: var(--smp-muted); line-height: 1.3; }

    .comp-card-foot {
      display: grid; gap: 8px; padding-top: 10px;
      border-top: 1px solid var(--smp-border-soft, var(--smp-border));
      font-size: 0.78rem;
    }
    .foot-row { display: grid; grid-template-columns: 160px minmax(0, 1fr); gap: 8px; align-items: baseline; }
    .foot-lbl { font-weight: 500; color: var(--smp-muted); font-size: 0.74rem; }
    .foot-val { font-weight: 600; color: var(--smp-text); }
    .price-list { display: flex; flex-wrap: wrap; gap: 8px 14px; }
    .price-entry { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: 4px; color: var(--smp-text-secondary); font-size: 0.76rem; }
    .price-entry strong { color: var(--smp-text); font-weight: 600; }
    .price-entry small { color: var(--smp-muted); }

    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .tabular { font-variant-numeric: tabular-nums; }

    @media (max-width: 820px) {
      .kpi-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .kpi-tile:nth-child(2n) { border-inline-end: none; }
      .kpi-tile:nth-child(-n+2) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .comp-grid { grid-template-columns: 1fr; }
      .foot-row { grid-template-columns: 1fr; gap: 2px; }
    }
    @media (max-width: 560px) {
      .kpi-strip { grid-template-columns: 1fr; }
      .kpi-tile { border-inline-end: none; }
      .kpi-tile:not(:last-child) { border-bottom: 1px solid var(--smp-border-soft, var(--smp-border)); }
      .equiv-strip { grid-template-columns: 1fr; }
      .eq-cell { border-inline-end: none; }
      .eq-cell:not(:last-child) { border-bottom: 1px solid var(--smp-border); }
    }
  `],
})
export class ProductCompositionOverviewPage implements OnInit {
  private readonly repo = inject(ProductRepository);
  private readonly session = inject(AuthSessionService);
  private readonly composition = inject(ProductCompositionService);
  private readonly company = inject(CompanyService);

  readonly isAdmin = computed(() => this.session.role() === 'ADMIN');
  readonly products = signal<ProductSummary[]>([]);
  readonly loading = signal(false);
  readonly search = signal('');
  readonly filter = signal<'ALL' | 'MULTI' | 'SIMPLE'>('ALL');

  readonly multiCount = computed(() =>
    this.products().filter((p) => (p.unitHierarchy?.rules?.length ?? 0) > 0).length
  );
  readonly simpleCount = computed(() =>
    this.products().filter((p) => (p.unitHierarchy?.rules?.length ?? 0) === 0).length
  );
  readonly totalRulesCount = computed(() =>
    this.products().reduce((sum, p) => sum + (p.unitHierarchy?.rules?.length ?? 0), 0)
  );

  readonly filteredProducts = computed(() => {
    const q = this.search().trim().toLowerCase();
    const f = this.filter();
    return this.products().filter((p) => {
      const hasRules = (p.unitHierarchy?.rules?.length ?? 0) > 0;
      if (f === 'MULTI' && !hasRules) return false;
      if (f === 'SIMPLE' && hasRules) return false;
      if (!q) return true;
      return `${p.designation} ${p.reference ?? ''} ${p.category ?? ''}`.toLowerCase().includes(q);
    });
  });

  readonly trackById = (_i: number, p: ProductSummary) => p.id;

  ngOnInit(): void {
    this.loading.set(true);
    this.repo.search('', 0, 100).pipe(
      catchError(() => of({ content: [] as ProductSummary[], totalElements: 0, totalPages: 0, number: 0, size: 100 })),
      finalize(() => this.loading.set(false)),
    ).subscribe((res) => this.products.set(res.content ?? []));
  }

  baseUnitLabel(p: ProductSummary): string {
    return p.unitHierarchy?.baseUnitLabel || unitLabel(p.unitHierarchy?.baseUnit ?? p.unit);
  }

  labelFor(u: string): string {
    return unitLabel(u);
  }

  ruleLabel(u: string): string {
    return unitLabel(u);
  }

  formatUnitList(units: string[]): string {
    return units.map((u) => unitLabel(u)).join(', ');
  }

  orderedRules(p: ProductSummary): UnitConversionRule[] {
    const base = p.unitHierarchy?.baseUnit ?? 'piece';
    return this.composition.orderRulesForDisplay(p.unitHierarchy?.rules ?? [], base).slice().reverse();
  }

  equivalenceLine(rule: UnitConversionRule, p: ProductSummary): string {
    const base = p.unitHierarchy?.baseUnit ?? 'piece';
    const baseLbl = this.baseUnitLabel(p);
    const baseEq = toUiUnit(rule.toUnit) !== toUiUnit(base) && rule.factorToBase
      ? ` (= ${this.formatQty(rule.factorToBase)} ${baseLbl})`
      : '';
    return `1 ${unitLabel(rule.fromUnit)} = ${this.formatQty(rule.factor)} ${unitLabel(rule.toUnit)}${baseEq}`;
  }

  stockEquivalence(p: ProductSummary): string | null {
    const total = Number(p.stockTotal ?? 0);
    const rules = p.unitHierarchy?.rules ?? [];
    if (!rules.length) return null;
    const base = p.unitHierarchy?.baseUnit ?? 'piece';
    const parts: string[] = [];
    for (const r of rules) {
      const factor = this.composition.getBaseFactor(rules, r.fromUnit, base);
      if (factor && factor > 1) {
        parts.push(`${this.formatQty(total / factor)} ${unitLabel(r.fromUnit)}`);
      }
    }
    return parts.length ? `≈ ${parts.join(' · ')}` : null;
  }

  availableUnits(p: ProductSummary): string[] {
    return p.unitHierarchy?.availableUnits ?? [p.unitHierarchy?.baseUnit ?? 'piece'];
  }

  salesUnits(p: ProductSummary): string[] {
    return p.unitHierarchy?.salesAllowedUnits ?? this.availableUnits(p);
  }

  purchasePrice(p: ProductSummary, unit: string): number | null {
    const prices = p.unitHierarchy?.purchasePrices ?? {};
    const key = Object.keys(prices).find((k) => toUiUnit(k) === toUiUnit(unit));
    if (!key) return unit.toLowerCase() === (p.unitHierarchy?.baseUnit ?? 'piece').toLowerCase() ? (p.purchasePrice ?? null) : null;
    const v = Number(prices[key]);
    return Number.isFinite(v) ? v : null;
  }

  salePrice(p: ProductSummary, unit: string): number | null {
    const prices = p.unitHierarchy?.salePrices ?? {};
    const key = Object.keys(prices).find((k) => toUiUnit(k) === toUiUnit(unit));
    if (!key) return unit.toLowerCase() === (p.unitHierarchy?.baseUnit ?? 'piece').toLowerCase() ? (p.salePrice ?? null) : null;
    const v = Number(prices[key]);
    return Number.isFinite(v) ? v : null;
  }

  formatQty(v: number): string {
    const rounded = Math.round(v * 1e6) / 1e6;
    return Number.isInteger(rounded) ? String(rounded) : String(rounded);
  }

  formatPrice(v: number | null): string {
    if (v == null) return '—';
    return this.company.format(v);
  }
}
