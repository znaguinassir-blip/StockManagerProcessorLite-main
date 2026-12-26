import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { EmptyStateComponent } from '../../../shared/ui/empty-state.component';
import { ErrorStateComponent } from '../../../shared/ui/error-state.component';
import { PageHeaderComponent } from '../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../shared/ui/skeleton-list.component';
import { SmpButtonComponent } from '../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../shared/ui/smp-icon.component';
import { DefaultLocationService } from '../../../core/services/default-location.service';
import { LocationTreeNode } from '../models/location.model';
import { StockLocationSummary, locationNameKey, locationTypeIcon } from '../models/stock.model';
import { LocationStore } from '../stores/location.store';
import { resolveLocationPath } from '../utils/location-path';

@Component({
  selector: 'app-stock-location-list-page',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, RouterLink, EmptyStateComponent, ErrorStateComponent, PageHeaderComponent, SkeletonListComponent, SmpButtonComponent, SmpIconComponent, TranslatePipe],
  template: `
    <app-page-header
      [eyebrow]="'stock.location_config.list_pill' | translate"
      [title]="'stock.location_config.list_title' | translate"
      [description]="'stock.location_config.page_desc_list' | translate"
    >
      <a smpButton variant="secondary" size="sm" routerLink="/app/stock/organization">
        <smp-icon name="building-2" size="xs" />
        <span>{{ 'stock.organization.title' | translate }}</span>
      </a>
      <button smpButton variant="secondary" size="sm" type="button" (click)="load()">
        <smp-icon name="refresh-cw" size="xs" />
        <span>{{ 'stock.location_config.refresh' | translate }}</span>
      </button>
      <a smpButton variant="primary" size="sm" routerLink="/app/stock/locations/new">
        <smp-icon name="plus" size="xs" />
        <span>{{ 'stock.location_config.new_btn' | translate }}</span>
      </a>
    </app-page-header>

    <app-skeleton-list *ngIf="locationStore.loading()" [rows]="5" />

    <section class="locations-list-page" *ngIf="!locationStore.loading()">
      <article class="smp-card locations-list-card">
        <div class="list-toolbar">
          <p class="stock-scope-note" role="note">
            <smp-icon class="scope-icon" name="info" size="xs" />
            <span>{{ 'stock.location_config.stock_scope_hint' | translate }}</span>
          </p>
        </div>

        <p class="success" *ngIf="success()">{{ success() }}</p>

        <div class="default-location-state missing" *ngIf="defaultLocation.status() === 'not-configured'" role="status">
          <div>
            <strong>{{ 'stock.location_config.default_location_missing_title' | translate }}</strong>
            <p>{{ 'stock.location_config.default_location_missing_desc' | translate }}</p>
          </div>
        </div>
        <div class="default-location-state error" *ngIf="defaultLocation.status() === 'error'" role="alert">
          <div>
            <strong>{{ 'stock.location_config.default_location_error_title' | translate }}</strong>
            <p>{{ 'stock.location_config.default_location_error_desc' | translate }}</p>
          </div>
          <button smpButton variant="secondary" type="button" (click)="defaultLocation.load()">{{ 'common.retry' | translate }}</button>
        </div>

        <app-error-state *ngIf="locationStore.error() as loadError" [title]="'common.error' | translate" [description]="loadError" [retryLabel]="'common.retry' | translate" (retry)="load()" />
        @if (!locationStore.error() && treeRoots().length) {
          <div class="location-tree">
            @for (root of treeRoots(); track root.code) {
              <ng-container *ngTemplateOutlet="locBranch; context: { $implicit: root, level: 0 }"></ng-container>
            }
          </div>
        } @else if (!locationStore.error()) {
          <app-empty-state icon="LOC" [title]="'stock.location_config.empty_title' | translate" [description]="'stock.location_config.empty_desc' | translate" />
          <div class="empty-cta">
            <a smpButton variant="primary" size="sm" routerLink="/app/stock/locations/new">
              <smp-icon name="plus" size="xs" />
              <span>{{ 'stock.location_config.new_btn' | translate }}</span>
            </a>
          </div>
        }
      </article>
    </section>

    <ng-template #locBranch let-node let-level="level">
      <div class="loc-row" [class.child]="level > 0" [class.root]="level === 0" [style.--lvl]="level" [attr.data-kind]="node.kind || 'UNKNOWN'" [ngClass]="rowTone(node)">
        <a class="loc-main" [routerLink]="['/app/stock/locations', node.code]">
          <img [src]="locationTypeIcon(node.type)" class="type-icon-sm" alt="" />
          <span class="loc-name">
            <span class="loc-label">{{ displayLabel(node) }}</span>
            <span class="loc-meta">
              <span class="loc-path" *ngIf="locationPathDisplay(node.code)">{{ locationPathDisplay(node.code) }}</span>
              <span class="tier-chip" [attr.data-kind]="node.kind || 'UNKNOWN'">{{ tierLabel(node) }}</span>
              <span class="type-chip">{{ typeLabel(node.type) }}</span>
              <span class="status-chip" [class.on]="node.active">{{ (node.active ? 'stock.location_config.status_active' : 'stock.location_config.status_inactive') | translate }}</span>
              <span class="system-chip" *ngIf="node.type === 'STORE' || node.type === 'HOME'">{{ 'stock.location_config.system_badge' | translate }}</span>
            </span>
          </span>
        </a>
        <div class="loc-stock" *ngIf="nodeQty(node) as qty">
          <span class="loc-stock-label">{{ 'stock.location_config.stock_own_label' | translate }}</span>
          <strong class="loc-stock-value">{{ qty }}</strong>
        </div>
        <details class="loc-actions">
          <summary [attr.aria-label]="'stock.location_config.actions_aria' | translate:{label: displayLabel(node)}" [title]="'stock.location_config.actions_aria' | translate:{label: displayLabel(node)}">
            <smp-icon name="more-horizontal" size="sm" />
          </summary>
          <div class="loc-action-menu">
            <a [routerLink]="['/app/stock/locations', node.code]">
              <smp-icon name="eye" size="xs" />
              <span>{{ 'stock.location_config.view_btn' | translate }}</span>
            </a>
            <a [routerLink]="['/app/stock/locations', node.code, 'config']">
              <smp-icon name="pencil" size="xs" />
              <span>{{ 'stock.location_config.edit_btn' | translate }}</span>
            </a>
          </div>
        </details>
      </div>
      @if (node.children.length) {
        @for (child of node.children; track child.code) {
          <ng-container *ngTemplateOutlet="locBranch; context: { $implicit: child, level: level + 1 }"></ng-container>
        }
      }
    </ng-template>
  `,
  styles: [`
    :host { display:block; width:100%; }
    .locations-list-page { display:grid; grid-template-columns:minmax(0,1fr); gap:var(--smp-space-4); align-items:start; }
    .smp-card { padding:var(--smp-space-5); border-radius:var(--smp-radius-md,8px); border:1px solid var(--smp-border); background:var(--smp-surface); }
    .list-toolbar { margin-bottom:14px; }
    p { margin:0; color:var(--smp-muted); line-height:1.5; }
    .stock-scope-note { display:flex; align-items:flex-start; gap:8px; padding:9px 12px; border:1px solid var(--smp-border); border-radius:var(--smp-radius-sm,6px); background:var(--smp-surface-soft); font-size:var(--smp-text-sm); color:var(--smp-text-secondary); }
    .scope-icon { flex:0 0 auto; margin-top:2px; color:var(--smp-primary); }
    .empty-cta { display:flex; justify-content:center; padding-top:14px; }
    .location-tree { display:grid; gap:6px; }
    .loc-row { position:relative; display:grid; grid-template-columns:minmax(0,1fr) minmax(116px,auto) auto; grid-template-areas:'main stock actions'; gap:var(--smp-space-3); align-items:center; min-width:0; border:1px solid var(--smp-border); border-radius:var(--smp-radius-sm,6px); padding:10px 12px; background:var(--smp-surface); transition:border-color .14s ease,background .14s ease; }
    .loc-row.child { margin-inline-start:calc(var(--lvl, 0) * var(--tree-indent, 24px)); background:var(--smp-surface-soft); }
    .loc-row.child::before { content:''; position:absolute; top:-7px; bottom:50%; inset-inline-start:calc(var(--lvl, 0) * var(--tree-indent, 24px) - 13px); width:1px; background:var(--smp-border); }
    .loc-row:hover { border-color:color-mix(in srgb,var(--smp-primary) 45%,var(--smp-border)); }
    .loc-row.root { background:var(--smp-surface); }
    .loc-row.root .loc-label { font-size:.96rem; }
    .loc-main { grid-area:main; display:grid; grid-template-columns:auto minmax(0,1fr); gap:10px; align-items:center; min-width:0; color:inherit; text-decoration:none; }
    .loc-name { display:grid; gap:3px; min-width:0; }
    .loc-label { font-weight:700; color:var(--smp-text); overflow-wrap:anywhere; }
    .loc-meta { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
    .loc-path { font-size:var(--smp-text-xs); color:var(--smp-muted); }
    .tier-chip, .type-chip, .status-chip, .system-chip { display:inline-flex; align-items:center; min-height:20px; padding:1px 6px; font-size:.68rem; font-weight:700; border-radius:4px; white-space:nowrap; }
    .tier-chip { color:var(--smp-primary); background:var(--smp-primary-soft); }
    .tier-chip[data-kind="DEPARTMENT"] { color:var(--smp-success); background:var(--smp-success-soft); }
    .tier-chip[data-kind="STORAGE_AREA"] { color:var(--smp-violet); background:var(--smp-violet-soft); }
    .type-chip { color:var(--smp-muted); background:var(--smp-surface); border:1px solid var(--smp-border); }
    .status-chip { color:var(--smp-danger); background:var(--smp-danger-soft); }
    .status-chip.on { color:var(--smp-success); background:var(--smp-success-soft); }
    .system-chip { color:var(--smp-text-secondary); background:var(--smp-surface-soft); border:1px solid var(--smp-border); }
    .type-icon-sm { width:22px; height:22px; object-fit:contain; }
    .loc-stock { grid-area:stock; display:grid; justify-items:end; gap:1px; min-width:116px; max-width:220px; padding:5px 10px; border:1px solid var(--smp-border); border-radius:var(--smp-radius-sm,6px); background:var(--smp-surface); }
    .loc-stock-label { color:var(--smp-muted); font-size:.64rem; font-weight:650; line-height:1.2; text-align:end; }
    .loc-stock-value { color:var(--smp-text); font-size:.82rem; font-weight:750; line-height:1.35; font-variant-numeric:tabular-nums; text-align:end; overflow-wrap:anywhere; }
    .loc-row.inactive .loc-label { color:var(--smp-muted); }
    .loc-actions { grid-area:actions; position:relative; justify-self:end; }
    .loc-actions summary { list-style:none; display:grid; place-items:center; width:34px; height:34px; border:1px solid var(--smp-border); border-radius:var(--smp-radius-sm,6px); background:var(--smp-surface); color:var(--smp-text-secondary); cursor:pointer; }
    .loc-actions summary::-webkit-details-marker { display:none; }
    .loc-actions summary:hover, .loc-actions[open] summary { border-color:var(--smp-primary); background:var(--smp-primary-soft); color:var(--smp-primary); }
    .loc-action-menu { position:absolute; z-index:5; inset-block-start:calc(100% + 4px); inset-inline-end:0; display:grid; min-width:152px; padding:4px; border:1px solid var(--smp-border); border-radius:var(--smp-radius-sm,6px); background:var(--smp-surface); box-shadow:0 4px 12px rgba(15,23,42,.08); }
    .loc-action-menu a { display:flex; align-items:center; gap:8px; min-height:36px; padding:6px 10px; border-radius:4px; color:var(--smp-text); font-size:.8rem; font-weight:600; text-decoration:none; }
    .loc-action-menu a:hover { color:var(--smp-primary); background:var(--smp-primary-soft); }
    .loc-row:focus-within { border-color:var(--smp-primary); }
    .success { color:var(--smp-success); font-weight:700; margin:0 0 12px; }
    .default-location-state { display:flex; align-items:center; justify-content:space-between; gap:12px; margin:0 0 12px; padding:12px 14px; border:1px solid color-mix(in srgb,var(--smp-warning) 40%,var(--smp-border)); border-radius:var(--smp-radius-sm,6px); background:var(--smp-warning-soft); color:var(--smp-text); }
    .default-location-state.error { border-color:color-mix(in srgb,var(--smp-danger) 40%,var(--smp-border)); background:var(--smp-danger-soft); }
    .default-location-state strong { display:block; font-size:.86rem; }
    .default-location-state p { margin:3px 0 0; font-size:.8rem; }
    @media(max-width:640px) {
      :host { --tree-indent: 14px; }
      .loc-row { grid-template-columns:minmax(0,1fr) minmax(100px,auto); grid-template-areas:'main stock' 'main actions'; align-items:start; gap:8px; padding:10px; }
      .loc-main { align-self:stretch; }
      .loc-stock { min-width:100px; max-width:150px; justify-self:end; }
      .loc-actions { justify-self:end; }
      .loc-path { overflow-wrap:anywhere; }
      .loc-label { white-space:normal; }
    }
    :focus-visible { outline:2px solid var(--smp-primary); outline-offset:2px; border-radius:4px; }
  `],
})
export class StockLocationListPage implements OnInit {
  readonly locationStore = inject(LocationStore);
  readonly defaultLocation = inject(DefaultLocationService);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  readonly success = signal<string | null>(null);
  protected readonly locationTypeIcon = locationTypeIcon;
  readonly treeRoots = computed(() => this.locationStore.tree());
  readonly metaByCode = computed(() => {
    const map = new Map<string, StockLocationSummary>();
    for (const location of this.locationStore.activeLocations()) {
      map.set((location.code || '').trim().toUpperCase(), location);
    }
    return map;
  });

  ngOnInit(): void {
    const routerWithNavigation = this.router as Router & {
      getCurrentNavigation?: () => { extras?: { state?: { locationCreatedMessage?: string } } } | null;
    };
    const navigationState = routerWithNavigation.getCurrentNavigation?.()?.extras?.state;
    const state = history.state as { locationCreatedMessage?: string } | null;
    const message = navigationState?.['locationCreatedMessage'] ?? state?.locationCreatedMessage;
    if (message) this.success.set(message);
    this.load();
  }

  load(): void {
    this.locationStore.loadActive();
    this.locationStore.loadTree();
  }

  typeLabel(type?: string): string {
    const key = locationNameKey(type);
    return key ? this.translate.instant(key) : '';
  }

  tierLabel(node: LocationTreeNode): string {
    if (node.kind === 'ROOT' || node.type === 'STORE') {
      return node.type === 'STORE' ? this.translate.instant('stock.location_config.tier_site') : this.typeLabel(node.type);
    }
    if (node.kind === 'DEPARTMENT') return this.translate.instant('stock.location_config.tier_zone');
    if (node.kind === 'STORAGE_AREA') return this.translate.instant('stock.location_config.tier_storage_area');
    return this.typeLabel(node.type);
  }

  locationDisplayName(location: StockLocationSummary | null | undefined): string {
    if (!location) return '';
    if (location.label?.trim()) return location.label;
    const key = locationNameKey(location.type);
    return key ? this.translate.instant(key) : this.translate.instant('stock.location_config.location_unknown_label');
  }

  displayLabel(node: LocationTreeNode): string {
    if (node.label?.trim()) return node.label;
    const key = locationNameKey(node.type);
    return key ? this.translate.instant(key) : this.translate.instant('stock.location_config.location_unknown_label');
  }

  locationPathDisplay(code: string): string {
    const path = resolveLocationPath(code, this.locationStore.activeLocations());
    if (path.length <= 1) return '';
    return path.map((location) => this.locationDisplayName(location as StockLocationSummary)).join(' / ');
  }

  nodeQty(node: LocationTreeNode): string | null {
    const meta = this.metaByCode().get((node.code || '').trim().toUpperCase());
    const quantity = meta?.quantitySummary ?? meta?.totalQuantity;
    return quantity != null ? String(quantity) : null;
  }

  rowTone(node: LocationTreeNode): string {
    if (!node.active) return 'inactive';
    const meta = this.metaByCode().get((node.code || '').trim().toUpperCase());
    if (meta && !meta.configured) return 'audit';
    return 'active';
  }
}
