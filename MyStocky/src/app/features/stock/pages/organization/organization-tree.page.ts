import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LocationStore } from '../../stores/location.store';
import { CreateLocationCommand, LocationKind, LocationTreeNode, childKindsFor } from '../../models/location.model';
import { locationTypeIcon } from '../../models/stock.model';
import { AuthSessionService } from '../../../../core/services/auth-session.service';
import { PageHeaderComponent } from '../../../../shared/ui/page-header.component';
import { SkeletonListComponent } from '../../../../shared/ui/skeleton-list.component';
import { ErrorStateComponent } from '../../../../shared/ui/error-state.component';
import { EmptyStateComponent } from '../../../../shared/ui/empty-state.component';
import { ToastService } from '../../../../core/services/toast.service';
import { resolveTreePath, treePathLabel, MAX_LOCATION_DEPTH } from '../../utils/location-path';
import { LocationCreateModalComponent } from '../../components/location-create-modal/location-create-modal.component';
import { LocationArchiveModalComponent } from '../../components/location-archive-modal/location-archive-modal.component';
import { SmpButtonComponent } from '../../../../shared/ui/smp-button.component';
import { SmpIconComponent } from '../../../../shared/ui/smp-icon.component';

interface FlatNode {
  node: LocationTreeNode;
  depth: number;
  expanded: boolean;
  hasChildren: boolean;
  visible: boolean;
  pathLabel?: string;
}

function flattenTree(nodes: LocationTreeNode[], depth: number, expanded: Set<string>, parentPath: string = ''): FlatNode[] {
  const result: FlatNode[] = [];
  for (const node of nodes) {
    const currentLabel = node.label || node.code;
    const pathLabel = parentPath ? `${parentPath} / ${currentLabel}` : currentLabel;
    const nodeExpanded = expanded.has(node.id);
    const hasChildren = !!(node.children && node.children.length > 0);
    result.push({ node, depth, expanded: nodeExpanded, hasChildren, visible: true, pathLabel });
    if (hasChildren && nodeExpanded) {
      result.push(...flattenTree(node.children!, depth + 1, expanded, pathLabel));
    }
  }
  return result;
}

@Component({
  selector: 'app-organization-tree',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    CommonModule, FormsModule, RouterLink, TranslatePipe,
    PageHeaderComponent, SkeletonListComponent,
    ErrorStateComponent, EmptyStateComponent,
    LocationCreateModalComponent, LocationArchiveModalComponent, SmpButtonComponent, SmpIconComponent,
  ],
  template: `
    <app-page-header
      [title]="'stock.organization.title' | translate"
      [subtitle]="'stock.organization.subtitle' | translate"
      [description]="'stock.organization.desc' | translate"
    >
      <a smpButton variant="secondary" size="sm" routerLink="/app/stock/locations">
        <smp-icon name="warehouse" size="xs" />
        <span>{{ 'nav.stock_locations_config' | translate }}</span>
      </a>
      <button smpButton variant="primary" size="sm" type="button" *ngIf="isAdmin()" (click)="openCreateModal(null)">
        <smp-icon name="plus" size="xs" />
        <span>{{ 'stock.organization.create_location_title' | translate }}</span>
      </button>
    </app-page-header>

    @if (locationStore.loading()) {
      <app-skeleton-list variant="table-row" [rows]="5" />
    } @else if (locationStore.error()) {
      <app-error-state
        [title]="'stock.organization.error_title' | translate"
        [description]="locationStore.error()!"
        [retryLabel]="'stock.organization.retry' | translate"
        (retry)="retry()"
      />
    } @else if (locationStore.tree().length === 0) {
      <app-empty-state
        icon="LOC"
        [title]="'stock.organization.empty_title' | translate"
        [description]="'stock.organization.empty_desc' | translate"
      />
    } @else {
      <!-- Master-Detail Layout -->
      <div class="org-layout">
        <!-- Left Panel: Interactive Tree -->
        <div class="org-panel org-tree-panel">
          <div class="panel-header">
            <div class="search-bar">
              <smp-icon class="search-icon" name="search" size="xs" />
              <input
                type="text"
                class="smp-input search-input"
                [placeholder]="'stock.organization.search_ph' | translate"
                [attr.aria-label]="'stock.organization.search_ph' | translate"
                [ngModel]="searchQuery()"
                (ngModelChange)="searchQuery.set($event)"
              />
            </div>
            <div class="tree-controls">
              <button smpButton variant="secondary" size="sm" type="button" (click)="expandAll()">{{ 'stock.organization.expand_all' | translate }}</button>
              <button smpButton variant="secondary" size="sm" type="button" (click)="collapseAll()">{{ 'stock.organization.collapse_all' | translate }}</button>
            </div>
          </div>

          <div class="tree-container" role="list" [attr.aria-label]="'stock.organization.title' | translate">
            @for (fn of visibleFlatNodes(); track fn.node.id) {
              <div
                class="org-node"
                role="listitem"
                [class.selected]="selectedNode()?.id === fn.node.id"
                [style.paddingInlineStart.px]="8 + fn.depth * 20"
              >
                <button type="button" class="node-select" [attr.aria-pressed]="selectedNode()?.id === fn.node.id" (click)="selectNode(fn.node)">
                  <img class="node-icon" [src]="getNodeIcon(fn.node, fn.depth)" alt="" />
                  <span class="node-content">
                    <span class="org-label">{{ fn.node.label || fn.node.code }}</span>
                    <span *ngIf="searchQuery().trim() && fn.depth > 0" class="node-path-hint">{{ fn.pathLabel }}</span>
                  </span>
                  <span *ngIf="fn.node.children.length" class="child-count-badge">{{ fn.node.children.length }}</span>
                  <span class="tier-pill" [attr.data-depth]="fn.depth">{{ getTierLabel(fn.depth) }}</span>
                </button>
                <button *ngIf="fn.hasChildren" type="button" class="toggle-btn"
                  [attr.aria-expanded]="fn.expanded"
                  [attr.aria-label]="(fn.expanded ? 'stock.organization.collapse_node' : 'stock.organization.expand_node') | translate:{label: fn.node.label || fn.node.code}"
                  [title]="(fn.expanded ? 'stock.organization.collapse_node' : 'stock.organization.expand_node') | translate:{label: fn.node.label || fn.node.code}"
                  (click)="toggleNode(fn)">
                  <smp-icon class="toggle-chevron" [class.expanded]="fn.expanded" name="chevron-right" size="xs" [rtlFlip]="true" />
                </button>
              </div>
            }
          </div>
        </div>

        <!-- Right Panel: Rich Details -->
        <div class="org-panel org-detail-panel">
          @if (!selectedNode()) {
            <div class="detail-empty">
              <img class="empty-icon" src="assets/files/magasin.svg" alt="" aria-hidden="true" />
              <p class="empty-text">{{ 'stock.organization.select_node_hint' | translate }}</p>
            </div>
          } @else {
            <div class="detail-content">
              <!-- Detail Header -->
              <div class="detail-header">
                <div class="detail-title-wrap">
                  <img class="detail-icon" [src]="getNodeIcon(selectedNode()!, selectedDepth())" alt="" />
                  <div>
                    <h3 class="detail-name">{{ selectedNode()!.label || selectedNode()!.code }}</h3>
                    <span class="detail-badge" [attr.data-depth]="selectedDepth()">
                      {{ getTierLabel(selectedDepth()) }} ({{ 'stock.organization.depth_of' | translate:{level: selectedDepth() + 1} }})
                    </span>
                  </div>
                </div>
              </div>

              <!-- Parent and Contains Hierarchy Relationships -->
              <div class="relations-grid">
                <div class="relation-card">
                  <span class="relation-lbl">{{ 'stock.organization.parent_section' | translate }}</span>
                  <span class="relation-val">{{ selectedParentBreadcrumb() }}</span>
                </div>
                <div class="relation-card">
                  <span class="relation-lbl">{{ 'stock.organization.children_section' | translate }}</span>
                  <span class="relation-val">{{ selectedContainsSummary() }}</span>
                </div>
              </div>

              <!-- Breadcrumb Path -->
              <div class="detail-section">
                <label class="section-label">{{ 'stock.organization.breadcrumb' | translate }}</label>
                <div class="breadcrumb-box">
                  {{ selectedBreadcrumb() }}
                </div>
              </div>

              <!-- Metrics Cards -->
              <div class="metrics-grid">
                <div class="metric-card">
                  <span class="metric-val">{{ selectedStats()?.totalQuantity ?? 0 }}</span>
                  <span class="metric-lbl">{{ 'stock.organization.units_in_stock' | translate }}</span>
                </div>
                <div class="metric-card">
                  <span class="metric-val">{{ selectedStats()?.productCount ?? 0 }}</span>
                  <span class="metric-lbl">{{ 'stock.organization.distinct_products' | translate }}</span>
                </div>
                <div class="metric-card">
                  <span class="metric-val">{{ selectedNode()!.children.length }}</span>
                  <span class="metric-lbl">{{ directChildrenLabel() }}</span>
                </div>
              </div>

              <!-- Hierarchy Rules & Safety Indicator -->
              <div class="rules-card" [class.max-depth-warning]="selectedDepth() >= 2">
                <smp-icon class="rule-icon" [name]="selectedDepth() >= 2 ? 'lock' : 'info'" size="sm" />
                <div class="rule-text">
                  <span *ngIf="selectedDepth() < 2" [innerHTML]="'stock.organization.depth_remaining' | translate:{count: 2 - selectedDepth()}"></span>
                  <span *ngIf="selectedDepth() >= 2">
                    <strong>{{ 'stock.organization.target_tier' | translate }} : {{ getTierLabel(selectedDepth()) }}</strong><br />
                    {{ 'stock.organization.depth_leaf_notice' | translate }}
                  </span>
                </div>
              </div>

              <!-- Contextual Action Bar -->
              <div class="detail-actions" *ngIf="isAdmin()">
                <button smpButton variant="primary" size="sm" type="button"
                  [disabled]="selectedDepth() >= 2"
                  (click)="openCreateModal(selectedNode()!.code)"
                >
                  <smp-icon name="plus" size="xs" />
                  <span>{{ 'stock.organization.action_add_child' | translate }}</span>
                </button>
                <button smpButton variant="danger" size="sm" type="button"
                  (click)="openArchiveModal()"
                >
                  <smp-icon name="archive" size="xs" />
                  <span>{{ 'stock.organization.action_archive' | translate }}</span>
                </button>
              </div>
            </div>
          }
        </div>
      </div>
    }

    <!-- Guided Creation Modal -->
    <app-location-create-modal
      *ngIf="showCreateModal()"
      [tree]="locationStore.tree()"
      [presetParentCode]="presetParentCode()"
      [policy]="locationStore.policy()"
      [saving]="locationStore.saving()"
      (close)="closeCreateModal()"
      (createLocation)="handleCreateLocation($event)"
    />

    <!-- Contextual Safety Archive Modal -->
    <app-location-archive-modal
      *ngIf="showArchiveModal()"
      [locationCode]="selectedNode()!.code"
      [locationLabel]="selectedNode()!.label || selectedNode()!.code"
      [breadcrumb]="selectedBreadcrumb()"
      [totalQuantity]="selectedStats()?.totalQuantity ?? 0"
      [productCount]="selectedStats()?.productCount ?? 0"
      [childrenCount]="selectedNode()!.children.length"
      [saving]="locationStore.saving()"
      (close)="closeArchiveModal()"
      (confirmArchive)="handleConfirmArchive()"
    />
  `,
  styles: [`
    :host{display:block;min-width:0}
    .org-layout{display:grid;grid-template-columns:minmax(300px,360px) minmax(0,1fr);gap:var(--smp-space-4);align-items:start}
    .org-panel{min-width:0;background:var(--smp-surface);border:1px solid var(--smp-border);border-radius:var(--smp-radius-md,8px);display:flex;flex-direction:column;overflow:hidden}
    .panel-header{padding:var(--smp-space-3) var(--smp-space-4);border-bottom:1px solid var(--smp-border);display:grid;gap:var(--smp-space-2);background:var(--smp-surface-soft)}
    .search-bar{position:relative;min-width:0;display:flex;align-items:center}
    .search-icon{position:absolute;inset-inline-start:10px;color:var(--smp-muted);pointer-events:none}
    .search-input{width:100%;height:36px;padding-inline-start:32px;padding-inline-end:10px;font-size:var(--smp-text-sm);border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);background:var(--smp-surface);color:var(--smp-text)}
    .tree-controls{display:flex;flex-wrap:wrap;gap:6px}
    .tree-container{padding:var(--smp-space-2);overflow-y:auto;max-height:680px;display:flex;flex-direction:column;gap:2px}
    .org-node{display:grid;grid-template-columns:minmax(0,1fr) 32px;align-items:center;gap:4px;min-width:0;padding-block:2px;border-radius:var(--smp-radius-sm,6px)}
    .org-node:hover{background:var(--smp-surface-soft)}
    .org-node.selected{background:var(--smp-primary-soft)}
    .node-select{display:grid;grid-template-columns:28px minmax(0,1fr) auto auto;align-items:center;gap:var(--smp-space-2);min-width:0;min-height:40px;padding:6px 8px;border:1px solid transparent;border-radius:var(--smp-radius-sm,6px);background:transparent;color:var(--smp-text);text-align:start;cursor:pointer}
    .org-node.selected .node-select{border-color:color-mix(in srgb,var(--smp-primary) 35%,var(--smp-border));background:var(--smp-surface)}
    .node-select:focus-visible,.toggle-btn:focus-visible{outline:2px solid var(--smp-primary);outline-offset:1px}
    .toggle-btn{width:30px;height:30px;display:grid;place-items:center;border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);background:var(--smp-surface);color:var(--smp-muted);cursor:pointer;transition:border-color .14s ease,color .14s ease,background .14s ease}
    .toggle-btn:hover{border-color:var(--smp-primary);background:var(--smp-primary-soft);color:var(--smp-primary)}
    .toggle-chevron{transition:transform .15s ease}
    .toggle-chevron.expanded{transform:rotate(90deg)}
    .node-icon{width:24px;height:24px;object-fit:contain;flex-shrink:0}
    .node-content{display:grid;gap:2px;min-width:0}
    .org-label{font-size:var(--smp-text-sm);font-weight:700;color:var(--smp-text);overflow-wrap:anywhere}
    .node-path-hint{font-size:var(--smp-text-xs);color:var(--smp-muted);overflow-wrap:anywhere}
    .child-count-badge{min-width:22px;padding:2px 6px;border:1px solid var(--smp-border);border-radius:4px;background:var(--smp-surface-soft);color:var(--smp-text-secondary);font-size:var(--smp-text-xs);font-weight:700;text-align:center;font-variant-numeric:tabular-nums}
    .tier-pill{padding:2px 6px;border-radius:4px;font-size:var(--smp-text-xs);font-weight:700;white-space:nowrap}
    .tier-pill[data-depth="0"],.detail-badge[data-depth="0"]{background:var(--smp-primary-soft);color:var(--smp-primary)}
    .tier-pill[data-depth="1"],.detail-badge[data-depth="1"]{background:var(--smp-success-soft);color:var(--smp-success)}
    .tier-pill[data-depth="2"],.detail-badge[data-depth="2"]{background:var(--smp-warning-soft);color:var(--smp-warning)}
    .org-detail-panel{padding:var(--smp-space-5)}
    .detail-empty{min-height:320px;display:flex;flex-direction:column;align-items:center;justify-content:center;color:var(--smp-muted);gap:var(--smp-space-3);text-align:center}
    .empty-icon{display:grid;place-items:center;width:48px;height:48px;padding:8px;border-radius:var(--smp-radius-md,8px);background:var(--smp-surface-soft);border:1px solid var(--smp-border);object-fit:contain}
    .empty-text{max-width:34ch;font-size:var(--smp-text-sm);font-weight:600;line-height:1.5}
    .detail-content{display:grid;gap:var(--smp-space-4)}
    .detail-header{display:flex;align-items:flex-start;justify-content:space-between;padding-bottom:var(--smp-space-3);border-bottom:1px solid var(--smp-border-soft)}
    .detail-title-wrap{display:flex;align-items:center;gap:var(--smp-space-3);min-width:0}
    .detail-icon{width:38px;height:38px;object-fit:contain;flex:0 0 38px}
    .detail-name{margin:0;font-size:var(--smp-text-lg,1.1rem);font-weight:750;color:var(--smp-text);overflow-wrap:anywhere;letter-spacing:-0.01em}
    .detail-badge{display:inline-flex;font-size:var(--smp-text-xs);font-weight:700;padding:2px 7px;border-radius:4px;margin-top:4px}
    .relations-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--smp-space-2)}
    .relation-card{min-width:0;background:var(--smp-surface-soft);border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);padding:var(--smp-space-3);display:grid;gap:3px}
    .relation-lbl{font-size:var(--smp-text-xs);font-weight:700;color:var(--smp-muted)}
    .relation-val{font-size:var(--smp-text-sm);font-weight:650;color:var(--smp-text);overflow-wrap:anywhere}
    .section-label{display:block;font-size:var(--smp-text-xs);font-weight:700;color:var(--smp-muted);margin-bottom:5px}
    .breadcrumb-box{background:var(--smp-surface-soft);border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);padding:9px 12px;font-size:var(--smp-text-sm);font-weight:600;color:var(--smp-text);overflow-wrap:anywhere}
    .metrics-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);background:var(--smp-surface);overflow:hidden}
    .metric-card{min-width:0;padding:12px 14px;display:flex;flex-direction:column;align-items:flex-start;text-align:start;border-inline-end:1px solid var(--smp-border)}
    .metric-card:last-child{border-inline-end:0}
    .metric-val{font-size:1.25rem;font-weight:750;color:var(--smp-text);font-variant-numeric:tabular-nums;overflow-wrap:anywhere;line-height:1.2}
    .metric-lbl{font-size:var(--smp-text-xs);color:var(--smp-muted);font-weight:600;margin-top:3px}
    .rules-card{display:flex;align-items:flex-start;gap:10px;background:var(--smp-surface-soft);border:1px solid var(--smp-border);border-radius:var(--smp-radius-sm,6px);padding:10px 12px;color:var(--smp-text-secondary);font-size:var(--smp-text-sm);line-height:1.45}
    .rules-card.max-depth-warning{background:var(--smp-warning-soft);border-color:color-mix(in srgb,var(--smp-warning) 35%,var(--smp-border));color:var(--smp-text)}
    .rule-icon{flex:0 0 auto;margin-top:2px;color:var(--smp-primary)}
    .rules-card.max-depth-warning .rule-icon{color:var(--smp-warning)}
    .detail-actions{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding-top:var(--smp-space-3);border-top:1px solid var(--smp-border)}
    @media(max-width:900px){.org-layout{grid-template-columns:minmax(0,1fr)}.tree-container{max-height:420px}}
    @media(max-width:640px){
      .org-detail-panel{padding:var(--smp-space-4)}
      .relations-grid{grid-template-columns:minmax(0,1fr)}
      .metrics-grid{grid-template-columns:1fr}
      .metric-card{border-inline-end:0;border-bottom:1px solid var(--smp-border)}
      .metric-card:last-child{border-bottom:0}
      .node-select{grid-template-columns:24px minmax(0,1fr) auto;gap:6px;padding-inline:6px}
      .tier-pill{grid-column:2;justify-self:start}
      .node-icon{width:22px;height:22px}
      .detail-actions button{flex:1 1 100%}
    }
  `],
})
export class OrganizationTreePage {
  readonly locationStore = inject(LocationStore);
  private readonly translate = inject(TranslateService);
  private readonly toast = inject(ToastService);
  private readonly session = inject(AuthSessionService);
  private readonly router = inject(Router);

  readonly isAdmin = computed(() => (this.session.role() ?? 'ADMIN') === 'ADMIN');
  readonly selectedNode = signal<LocationTreeNode | null>(null);
  readonly searchQuery = signal<string>('');
  readonly expanded = signal<Set<string>>(new Set());

  readonly showCreateModal = signal<boolean>(false);
  readonly presetParentCode = signal<string | null>(null);
  readonly showArchiveModal = signal<boolean>(false);

  readonly allFlatNodes = computed(() => {
    const nodes = this.locationStore.tree();
    return flattenTree(nodes, 0, this.expanded());
  });

  readonly visibleFlatNodes = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const all = this.allFlatNodes();
    if (!q) return all;
    return all.filter(
      (fn) =>
        (fn.node.label && fn.node.label.toLowerCase().includes(q)) ||
        (fn.node.code && fn.node.code.toLowerCase().includes(q)) ||
        (fn.pathLabel && fn.pathLabel.toLowerCase().includes(q))
    );
  });

  readonly selectedDepth = computed(() => {
    const sel = this.selectedNode();
    if (!sel) return 0;
    const path = resolveTreePath(sel.code, this.locationStore.tree());
    return Math.max(0, path.length - 1);
  });

  readonly selectedBreadcrumb = computed(() => {
    const sel = this.selectedNode();
    if (!sel) return '';
    return treePathLabel(sel.code, this.locationStore.tree());
  });

  readonly selectedParentBreadcrumb = computed(() => {
    const sel = this.selectedNode();
    if (!sel) return '';
    const path = resolveTreePath(sel.code, this.locationStore.tree());
    if (path.length <= 1) {
      return this.translate.instant('stock.organization.parent_none');
    }
    const parentNode = path[path.length - 2];
    return treePathLabel(parentNode.code, this.locationStore.tree());
  });

  readonly selectedContainsSummary = computed(() => {
    const sel = this.selectedNode();
    if (!sel) return '';
    const count = sel.children?.length ?? 0;
    const depth = this.selectedDepth();
    if (depth >= 2) {
      return this.translate.instant('stock.organization.children_none');
    }
    if (depth === 0) {
      return this.translate.instant('stock.organization.children_zones', { count });
    }
    return this.translate.instant('stock.organization.children_locations', { count });
  });

  readonly directChildrenLabel = computed(() => {
    const depth = this.selectedDepth();
    if (depth === 0) return this.translate.instant('stock.organization.direct_zones');
    if (depth === 1) return this.translate.instant('stock.organization.direct_locations');
    return this.translate.instant('stock.organization.sub_locations');
  });

  readonly selectedStats = computed(() => {
    const sel = this.selectedNode();
    if (!sel) return null;
    const active = this.locationStore.activeLocations();
    return active.find((l) => String(l.code).toUpperCase() === String(sel.code).toUpperCase()) || null;
  });
  constructor() {
    this.locationStore.loadTree();
    this.locationStore.loadActive();
    this.locationStore.loadPolicy();
    this.expandRoots();
  }

  private expandRoots(): void {
    const roots = this.locationStore.tree();
    const set = new Set<string>();
    roots.forEach((r) => set.add(r.id));
    this.expanded.set(set);
    if (roots.length > 0 && !this.selectedNode()) {
      this.selectedNode.set(roots[0]);
    }
  }

  retry(): void {
    this.locationStore.loadTree();
    this.locationStore.loadActive();
  }

  expandAll(): void {
    const set = new Set<string>();
    const collectAll = (nodes: LocationTreeNode[]) => {
      for (const n of nodes) {
        set.add(n.id);
        if (n.children) collectAll(n.children);
      }
    };
    collectAll(this.locationStore.tree());
    this.expanded.set(set);
  }

  collapseAll(): void {
    this.expanded.set(new Set());
  }

  toggleNode(fn: FlatNode): void {
    const set = new Set(this.expanded());
    if (set.has(fn.node.id)) set.delete(fn.node.id);
    else set.add(fn.node.id);
    this.expanded.set(set);
  }

  selectNode(node: LocationTreeNode): void {
    this.selectedNode.set(node);
  }

  getNodeIcon(node: LocationTreeNode, _depth: number): string {
    return locationTypeIcon(node.type, node.kind);
  }

  getTierLabel(depth: number): string {
    const key = depth === 0 ? 'kind_root' : depth === 1 ? 'kind_department' : 'kind_storage';
    return this.translate.instant(`stock.organization.${key}`);
  }

  openCreateModal(parentCode: string | null): void {
    this.presetParentCode.set(parentCode);
    this.showCreateModal.set(true);
  }

  closeCreateModal(): void {
    this.showCreateModal.set(false);
    this.presetParentCode.set(null);
  }

  handleCreateLocation(command: CreateLocationCommand): void {
    this.locationStore.create(command).subscribe({
      next: (created) => {
        this.closeCreateModal();
        this.toast.success(this.translate.instant('stock.organization.create_success', { label: command.label }));
        void this.router.navigate(['/app/stock/locations', created.code, 'config']);
      },
      error: () => this.toast.error(this.locationStore.actionError() ?? this.translate.instant('stock.organization.create_error')),
    });
  }

  openArchiveModal(): void {
    if (!this.selectedNode()) return;
    this.showArchiveModal.set(true);
  }

  closeArchiveModal(): void {
    this.showArchiveModal.set(false);
  }

  handleConfirmArchive(): void {
    const sel = this.selectedNode();
    if (!sel) return;
    this.locationStore.archive(sel.code).subscribe({
      next: () => {
        this.closeArchiveModal();
        this.selectedNode.set(null);
        this.toast.success(this.translate.instant('stock.organization.archive_success'));
      },
      error: (err) => {
        this.toast.error(err?.message || this.locationStore.actionError() || this.translate.instant('stock.organization.archive_error'));
      },
    });
  }
}
