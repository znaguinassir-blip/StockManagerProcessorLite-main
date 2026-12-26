import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { LocationStore } from '../../../features/stock/stores/location.store';
import { isStockAssignableLocation, LocationTreeNode } from '../../../features/stock/models/location.model';
import { locationNameKey, locationNodeIcon } from '../../../features/stock/models/stock.model';
import {
  getLocationTierLabel,
  getLocationIcon,
  resolveTreePath,
  treePathBreadcrumb,
  treePathLabel,
  getSearchText,
} from '../../../features/stock/utils/location-path';
import { SmpIconComponent } from '../../ui/smp-icon.component';

interface FlatNodeEntry {
  node: LocationTreeNode;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  pathNodes: LocationTreeNode[];
  pathLabel: string;
  breadcrumb: string;
}

@Component({
  selector: 'app-location-selector',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, FormsModule, TranslatePipe, SmpIconComponent],
  template: `
    <div class="ls-root" [class.dropdown-open]="showDropdown" [class.ls-disabled]="disabled">
      <!-- Closed Trigger: Full Canonical Breadcrumb with Icons -->
      <div
        #triggerPill
        class="ls-pill"
        (click)="!disabled && toggleDropdown()"
        [class.active]="!!selectedCode"
        [class.open]="showDropdown"
        [class.disabled]="disabled"
        role="combobox"
        [attr.aria-expanded]="showDropdown"
        aria-haspopup="listbox"
        [attr.aria-label]="ariaLabel || ('stock.organization.select_location' | translate)"
        [attr.aria-activedescendant]="focusedIndex >= 0 ? 'ls-option-' + focusedIndex : null"
        (keydown)="!disabled && onPillKeydown($event)"
        [attr.aria-disabled]="disabled"
        tabindex="0"
        [attr.title]="fullBreadcrumbLabel()">
        <span class="ls-pill-content">
          <span class="ls-pill-icon" *ngIf="selectedCode; else placeholderIcon">
            <img *ngIf="activeIconAsset()" [src]="activeIconAsset()!" class="domain-icon domain-icon-xs" alt="" aria-hidden="true" />
            <smp-icon *ngIf="!activeIconAsset()" name="map-pin" size="xs" />
          </span>
          <ng-template #placeholderIcon>
            <span class="ls-pill-icon muted" aria-hidden="true">
              <smp-icon name="map-pin" size="xs" />
            </span>
          </ng-template>
          <span class="ls-pill-text" [class.placeholder]="!selectedCode">{{ displayLabel() }}</span>
        </span>
        <span class="ls-pill-actions">
          <button
            *ngIf="selectedCode"
            type="button"
            class="ls-clear"
            [attr.aria-label]="'common.clear' | translate"
            (click)="$event.stopPropagation(); clearSelection()">
            <smp-icon name="x" size="xs" />
          </button>
          <span class="ls-chevron" [class.rotated]="showDropdown" aria-hidden="true">
            <smp-icon name="chevron-down" size="xs" />
          </span>
        </span>
      </div>

      <!-- Dropdown Panel -->
      <div *ngIf="showDropdown" class="ls-dropdown" (keydown)="onDropdownKeydown($event)">
        <div class="ls-search-box" (click)="$event.stopPropagation()">
          <span class="ls-search-icon" aria-hidden="true">
            <smp-icon name="search" size="xs" />
          </span>
          <input
            #searchInput
            type="text"
            class="ls-search-input"
            [placeholder]="'stock.organization.search_ph' | translate"
            [ngModel]="searchQuery()"
            (ngModelChange)="onSearchChange($event)"
            (keydown)="onSearchKeydown($event)"
            role="searchbox"
            [attr.aria-label]="'stock.organization.search_ph' | translate"
          />
          <button
            *ngIf="searchQuery()"
            type="button"
            class="ls-search-clear"
            [attr.aria-label]="'common.clear' | translate"
            (click)="searchQuery.set(''); searchInput.focus()">
            <smp-icon name="x" size="xs" />
          </button>
        </div>

        <div *ngIf="loading()" class="ls-loading">{{ 'stock.location.loading' | translate }}</div>
        <div *ngIf="!loading() && error()" class="ls-error">
          <span>{{ error() }}</span>
          <button type="button" class="ls-retry" (click)="loadTree()">{{ 'common.retry' | translate }}</button>
        </div>
        <div *ngIf="!loading() && !error() && flattenedTree().length > 0 && !hasSelectableLocation()" class="ls-empty ls-selection-hint">
          {{ 'stock.location.no_selectable_locations' | translate }}
        </div>
        <div *ngIf="!loading() && !error() && (isSearchActive() ? matchingSearchResults().length === 0 : flattenedTree().length === 0)" class="ls-empty">
          {{ 'stock.location.no_locations' | translate }}
        </div>

        <div class="ls-tree-container" *ngIf="!loading() && !error()">
          <!-- MODE 1: NAVIGATION (TREE WITH EXPAND/COLLAPSE) -->
          <div *ngIf="!isSearchActive()" class="ls-tree" role="listbox" [attr.aria-label]="'stock.location.select_location' | translate">
            <div
              *ngFor="let entry of visibleTreeEntries(); let i = index; trackBy: trackByCode"
              class="ls-node"
              [class.selected]="selectedCode === entry.node.code"
              [class.focused]="focusedIndex === i"
              [class.ls-non-selectable]="!isSelectable(entry.node)"
              [class.ls-root-node]="entry.depth === 0"
              [style.paddingInlineStart.px]="8 + entry.depth * 18"
              [id]="'ls-option-' + i"
              role="option"
              [attr.aria-selected]="selectedCode === entry.node.code"
              (click)="isSelectable(entry.node) && selectLocation(entry.node)"
            >
              <button
                type="button"
                class="ls-toggle-btn"
                [class.invisible]="!entry.hasChildren"
                [class.expanded]="expandedIds().has(entry.node.id)"
                (click)="$event.stopPropagation(); toggleNode(entry.node.id)"
                [attr.aria-label]="expandedIds().has(entry.node.id) ? 'Collapse' : 'Expand'"
              >
                <smp-icon name="chevron-right" size="xs" [rtlFlip]="true" />
              </button>
              <span class="ls-tier-icon">
                <img *ngIf="getNodeIconAsset(entry.node, entry.depth) as icon" [src]="icon" class="domain-icon domain-icon-xs" alt="" aria-hidden="true" />
                <smp-icon *ngIf="!getNodeIconAsset(entry.node, entry.depth)" [name]="entry.depth === 0 ? 'warehouse' : 'map-pin'" size="xs" />
              </span>
              <span class="ls-label">{{ entry.node.label || entry.node.code }}</span>
              <span class="ls-tier-tag" [attr.data-depth]="entry.depth">
                {{ getTierName(entry.depth) }}
              </span>
              <span class="ls-stock-badge" [class.empty]="getStock(entry.node) === 0" *ngIf="getStock(entry.node) != null">
                {{ getStock(entry.node) }}
              </span>
            </div>
          </div>

          <!-- MODE 2: SEARCH (PATH-AWARE FULL CANONICAL PATHS) -->
          <div *ngIf="isSearchActive()" class="ls-search-results" role="listbox">
            <div
              *ngFor="let entry of matchingSearchResults(); let i = index; trackBy: trackByCode"
              class="ls-search-item"
              [class.selected]="selectedCode === entry.node.code"
              [class.focused]="focusedIndex === i"
              [class.ls-non-selectable]="!isSelectable(entry.node)"
              [id]="'ls-option-' + i"
              [attr.aria-label]="entry.pathLabel"
              role="option"
              [attr.aria-selected]="selectedCode === entry.node.code"
              (click)="isSelectable(entry.node) && selectLocation(entry.node)"
            >
              <div class="ls-search-breadcrumb" [attr.aria-label]="entry.pathLabel">
                <ng-container *ngFor="let pathNode of entry.pathNodes; let pathIndex = index; let last = last">
                  <img *ngIf="getNodeIconAsset(pathNode, pathIndex) as icon" [src]="icon" class="domain-icon domain-icon-xs" alt="" aria-hidden="true" />
                  <smp-icon *ngIf="!getNodeIconAsset(pathNode, pathIndex)" [name]="pathIndex === 0 ? 'warehouse' : 'map-pin'" size="xs" />
                  <span>{{ pathNode.label || pathNode.code }}</span>
                  <smp-icon *ngIf="!last" name="chevron-right" size="xs" [rtlFlip]="true" class="ls-crumb-sep" />
                </ng-container>
              </div>
              <span class="ls-tier-tag" [attr.data-depth]="entry.depth">
                {{ getTierName(entry.depth) }}
              </span>
              <span class="ls-stock-badge" [class.empty]="getStock(entry.node) === 0" *ngIf="getStock(entry.node) != null">
                {{ getStock(entry.node) }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host { display: block; width: 100%; min-width: 0; }
    .ls-root { position: relative; width: 100%; min-width: 0; }
    .ls-root.dropdown-open { z-index: 320; }
    .ls-root.ls-disabled { pointer-events: none; opacity: 0.55; }

    .ls-pill {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 0 10px 0 12px;
      border-radius: var(--smp-radius-sm, 8px);
      border: 1px solid var(--smp-border);
      background: var(--smp-bg-input, var(--smp-surface));
      cursor: pointer;
      font-size: var(--smp-text-base);
      height: var(--smp-density-control-height, 36px);
      min-height: var(--smp-density-control-height, 36px);
      transition: border-color var(--smp-transition-fast), box-shadow var(--smp-transition-fast), background var(--smp-transition-fast);
    }
    :host-context(html[dir="rtl"]) .ls-pill {
      padding: 0 12px 0 10px;
    }
    .ls-pill.disabled { cursor: not-allowed; opacity: 0.65; }
    .ls-pill:hover { border-color: var(--smp-border-strong); }
    .ls-pill:focus-visible,
    .ls-pill.open {
      outline: none;
      border-color: var(--smp-primary);
      box-shadow: 0 0 0 3px var(--smp-primary-alpha, var(--smp-primary-soft));
    }
    .ls-pill.active {
      border-color: color-mix(in srgb, var(--smp-primary) 45%, var(--smp-border));
      background: var(--smp-surface);
    }

    .ls-pill-content {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
      flex: 1;
    }
    .ls-pill-icon {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      color: var(--smp-primary-light, var(--smp-primary));
    }
    .ls-pill-icon.muted { color: var(--smp-muted); }
    .ls-pill-text {
      font-weight: 600;
      color: var(--smp-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ls-pill-text.placeholder {
      color: var(--smp-muted);
      font-weight: 500;
    }
    .ls-pill-actions {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }
    .ls-clear {
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      border: 0;
      border-radius: 5px;
      background: transparent;
      cursor: pointer;
      color: var(--smp-muted);
      padding: 0;
    }
    .ls-clear:hover { color: var(--smp-danger); background: var(--smp-danger-soft); }
    .ls-chevron {
      display: grid;
      place-items: center;
      color: var(--smp-muted);
      transition: transform 150ms ease;
    }
    .ls-chevron.rotated { transform: rotate(180deg); }

    .ls-dropdown {
      position: absolute;
      top: calc(100% + 4px);
      inset-inline: 0;
      z-index: 320;
      background: var(--smp-surface-raised, var(--smp-surface));
      border: 1px solid var(--smp-border-strong, var(--smp-border));
      border-radius: var(--smp-radius-md, 10px);
      padding: 6px;
      box-shadow: var(--smp-shadow-lg, 0 14px 32px rgba(15, 23, 42, 0.14));
      max-height: 310px;
      display: flex;
      flex-direction: column;
      min-width: min(280px, 100%);
    }

    .ls-search-box {
      position: relative;
      display: flex;
      align-items: center;
      padding: 2px 2px 6px 2px;
      border-bottom: 1px solid var(--smp-border-soft);
    }
    .ls-search-icon {
      position: absolute;
      inset-inline-start: 10px;
      display: grid;
      place-items: center;
      color: var(--smp-muted);
      pointer-events: none;
    }
    .ls-search-input {
      width: 100%;
      height: 34px;
      padding-block: 0;
      padding-inline: 30px 28px;
      border-radius: var(--smp-radius-sm, 8px);
      border: 1px solid var(--smp-border);
      background: var(--smp-surface-soft);
      color: var(--smp-text);
      font-size: var(--smp-text-sm);
      outline: none;
    }
    .ls-search-input::placeholder { color: var(--smp-muted); }
    .ls-search-input:focus {
      border-color: var(--smp-primary);
      background: var(--smp-bg-input, var(--smp-surface));
    }
    .ls-search-clear {
      position: absolute;
      inset-inline-end: 8px;
      display: grid;
      place-items: center;
      width: 20px;
      height: 20px;
      padding: 0;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--smp-muted);
      cursor: pointer;
    }
    .ls-search-clear:hover { color: var(--smp-text); background: var(--smp-surface-hover); }

    .ls-tree-container {
      overflow-y: auto;
      max-height: 248px;
      padding-top: 4px;
    }
    .ls-loading, .ls-empty, .ls-error {
      padding: 12px;
      font-size: var(--smp-text-sm);
      color: var(--smp-muted);
      text-align: center;
    }
    .ls-error {
      display: grid;
      gap: 8px;
      color: var(--smp-danger);
      background: var(--smp-danger-soft);
      border-radius: var(--smp-radius-sm, 8px);
    }
    .ls-retry {
      justify-self: center;
      border: 1px solid var(--smp-border);
      border-radius: var(--smp-radius-xs, 6px);
      padding: 5px 12px;
      background: var(--smp-surface);
      color: var(--smp-text);
      font-weight: 600;
      font-size: var(--smp-text-xs);
      cursor: pointer;
    }

    .ls-tree { display: grid; gap: 2px; }
    .ls-node {
      display: flex;
      align-items: center;
      gap: 7px;
      min-height: 36px;
      padding: 4px 8px;
      border-radius: var(--smp-radius-xs, 6px);
      border: 1px solid transparent;
      cursor: pointer;
      color: var(--smp-text);
      transition: background var(--smp-transition-fast), border-color var(--smp-transition-fast);
    }
    .ls-node:hover,
    .ls-node.focused { background: var(--smp-surface-hover, var(--smp-surface-soft)); }
    .ls-node.selected {
      background: var(--smp-primary-soft);
      border-color: color-mix(in srgb, var(--smp-primary) 45%, var(--smp-border));
    }
    .ls-root-node { font-weight: 700; }
    .ls-non-selectable { opacity: 0.65; cursor: default; }
    .ls-non-selectable .ls-toggle-btn { cursor: pointer; }

    .ls-toggle-btn {
      width: 20px;
      height: 20px;
      display: grid;
      place-items: center;
      background: none;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      color: var(--smp-muted);
      padding: 0;
      flex-shrink: 0;
      transition: transform 140ms ease, background var(--smp-transition-fast);
    }
    .ls-toggle-btn:hover { background: var(--smp-surface-soft); color: var(--smp-text); }
    .ls-toggle-btn.expanded { transform: rotate(90deg); }
    :host-context(html[dir="rtl"]) .ls-toggle-btn.expanded { transform: rotate(-90deg); }
    .ls-toggle-btn.invisible { visibility: hidden; }

    .ls-tier-icon {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      color: var(--smp-muted);
    }
    .ls-label {
      flex: 1;
      min-width: 0;
      font-size: var(--smp-text-sm);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .ls-tier-tag {
      font-size: 0.62rem;
      font-weight: 650;
      padding: 2px 6px;
      border-radius: 4px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      flex-shrink: 0;
      background: var(--smp-surface-soft);
      color: var(--smp-muted);
      border: 1px solid var(--smp-border-soft);
    }
    .ls-tier-tag[data-depth="0"] {
      background: var(--smp-info-soft);
      color: var(--smp-info-text, var(--smp-info));
      border-color: transparent;
    }
    .ls-tier-tag[data-depth="1"] {
      background: var(--smp-success-soft);
      color: var(--smp-success-text, var(--smp-success));
      border-color: transparent;
    }
    .ls-tier-tag[data-depth="2"] {
      background: var(--smp-violet-soft);
      color: var(--smp-violet);
      border-color: transparent;
    }

    .ls-stock-badge {
      font-size: 0.7rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      padding: 2px 7px;
      border-radius: 4px;
      background: var(--smp-warning-soft);
      color: var(--smp-warning-text, var(--smp-warning));
      flex-shrink: 0;
      white-space: nowrap;
    }
    .ls-stock-badge.empty {
      background: var(--smp-muted-soft, var(--smp-surface-soft));
      color: var(--smp-muted);
    }

    .ls-search-results { display: grid; gap: 3px; }
    .ls-search-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 38px;
      padding: 6px 10px;
      border-radius: var(--smp-radius-xs, 6px);
      cursor: pointer;
      background: var(--smp-surface);
      border: 1px solid var(--smp-border-soft);
      transition: background var(--smp-transition-fast), border-color var(--smp-transition-fast);
    }
    .ls-search-item:hover,
    .ls-search-item.focused {
      background: var(--smp-surface-hover, var(--smp-surface-soft));
      border-color: var(--smp-border-strong);
    }
    .ls-search-item.selected {
      background: var(--smp-primary-soft);
      border-color: var(--smp-primary);
    }
    .ls-search-breadcrumb {
      display: flex;
      align-items: center;
      gap: 5px;
      min-width: 0;
      flex: 1;
      font-size: var(--smp-text-sm);
      font-weight: 600;
      color: var(--smp-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .ls-crumb-sep { color: var(--smp-muted); flex-shrink: 0; }
  `],
})
export class LocationSelectorComponent {
  private readonly hostRef = inject(ElementRef<HTMLElement>);
  private readonly locationStore = inject(LocationStore);
  @ViewChild('searchInput') private readonly searchInput?: ElementRef<HTMLInputElement>;
  @ViewChild('triggerPill') private readonly triggerPill?: ElementRef<HTMLElement>;

  private readonly _selectedCode = signal<string | null | undefined>(null);

  @Input()
  set selectedCode(val: string | null | undefined) {
    this._selectedCode.set(val);
  }
  get selectedCode(): string | null | undefined {
    return this._selectedCode();
  }

  @Input() selectedLabel: string | null = null;
  @Input() ariaLabel = '';
  @Input() placeholder = '';
  @Input() excludeCodes: string[] = [];
  @Input() selectableKind = '';
  @Input() selectableKinds: string[] = [];
  @Input() disabled = false;

  private readonly _stockMap = signal<Record<string, number> | null>(null);
  @Input()
  set stockMap(val: Record<string, number> | null) {
    this._stockMap.set(val);
  }
  get stockMap(): Record<string, number> | null {
    return this._stockMap();
  }

  @Output() locationSelected = new EventEmitter<{ code: string; label: string }>();

  readonly tree = this.locationStore.tree;
  readonly loading = this.locationStore.loading;
  readonly error = this.locationStore.error;
  readonly searchQuery = signal<string>('');
  readonly expandedIds = signal<Set<string>>(new Set());

  showDropdown = false;
  focusedIndex = -1;

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.showDropdown) return;
    const target = event.target as Node | null;
    if (target && !this.hostRef.nativeElement.contains(target)) {
      this.closeDropdown(false);
    }
  }

  readonly isSearchActive = computed(() => !!this.searchQuery().trim());

  readonly filteredTree = computed(() => this.filterTree(this.tree()));

  readonly flattenedTree = computed(() => {
    const list: FlatNodeEntry[] = [];
    const collect = (nodes: LocationTreeNode[], depth: number, parentPath: LocationTreeNode[]) => {
      for (const node of nodes) {
        const pathNodes = [...parentPath, node];
        const pathLabel = treePathLabel(node.code, this.tree());
        const breadcrumb = treePathBreadcrumb(node.code, this.tree());
        const hasChildren = !!(node.children && node.children.length > 0);
        list.push({
          node,
          depth,
          hasChildren,
          expanded: this.expandedIds().has(node.id),
          pathNodes,
          pathLabel,
          breadcrumb,
        });
        if (hasChildren) {
          collect(node.children!, depth + 1, pathNodes);
        }
      }
    };
    collect(this.filteredTree(), 0, []);
    return list;
  });

  readonly hasSelectableLocation = computed(() =>
    this.flattenedTree().some((entry) => this.isSelectable(entry.node)),
  );

  readonly visibleTreeEntries = computed(() => {
    const expanded = this.expandedIds();
    const result: FlatNodeEntry[] = [];
    const traverse = (nodes: LocationTreeNode[], depth: number, parentPath: LocationTreeNode[]) => {
      for (const node of nodes) {
        const pathNodes = [...parentPath, node];
        const pathLabel = treePathLabel(node.code, this.tree());
        const breadcrumb = treePathBreadcrumb(node.code, this.tree());
        const hasChildren = !!(node.children && node.children.length > 0);
        result.push({
          node,
          depth,
          hasChildren,
          expanded: expanded.has(node.id),
          pathNodes,
          pathLabel,
          breadcrumb,
        });
        if (hasChildren && expanded.has(node.id)) {
          traverse(node.children!, depth + 1, pathNodes);
        }
      }
    };
    traverse(this.filteredTree(), 0, []);
    return result;
  });

  readonly matchingSearchResults = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    if (!q) return this.flattenedTree();
    return this.flattenedTree().filter((entry) => {
      const fullSearchText = getSearchText(entry.node, entry.pathNodes);
      return fullSearchText.includes(q);
    });
  });

  readonly displayLabel = computed(() => {
    const code = this._selectedCode();
    if (!code) {
      return this.placeholder || 'Sélectionner un emplacement';
    }
    if (this.selectedLabel) {
      return this.selectedLabel;
    }
    const nodes = this.tree();
    if (nodes && nodes.length > 0) {
      const label = treePathLabel(code, nodes);
      if (label && label !== code) return label;
    }
    return code;
  });

  readonly activeIcon = computed(() => {
    const code = this._selectedCode();
    if (!code) return '';
    const nodes = this.tree();
    const path = resolveTreePath(code, nodes);
    if (path.length > 0) {
      const target = path[path.length - 1];
      return getLocationIcon(target.type, path.length - 1);
    }
    return '';
  });

  readonly activeIconAsset = computed(() => {
    const code = this._selectedCode();
    if (!code) return null;
    const path = resolveTreePath(code, this.tree());
    if (!path.length) return null;
    const target = path[path.length - 1];
    return locationNodeIcon(target.type, target.kind, path.length - 1);
  });

  readonly fullBreadcrumbLabel = computed(() => {
    const code = this._selectedCode();
    if (!code) return '';
    const nodes = this.tree();
    if (nodes && nodes.length > 0) {
      return treePathLabel(code, nodes);
    }
    return code;
  });

  readonly trackByCode = (_index: number, entry: FlatNodeEntry) => entry.node.code;

  typeLabelKey(type?: string): string {
    return locationNameKey(type);
  }

  getNodeIcon(node: LocationTreeNode, depth: number): string {
    return getLocationIcon(node.type, depth);
  }

  getNodeIconAsset(node: LocationTreeNode, depth: number): string | null {
    return locationNodeIcon(node.type, node.kind, depth);
  }

  getTierName(depth: number): string {
    return getLocationTierLabel(depth);
  }

  ngOnInit(): void {
    this.loadTree();
  }

  onSearchChange(value: string): void {
    this.searchQuery.set(value);
    this.focusedIndex = -1;
  }

  private filterTree(nodes: LocationTreeNode[]): LocationTreeNode[] {
    const exclude = new Set(this.excludeCodes.map((code) => String(code || '').trim()).filter(Boolean));
    const filterNode = (node: LocationTreeNode): LocationTreeNode | null => {
      const children = (node.children || [])
        .map(filterNode)
        .filter((child): child is LocationTreeNode => child !== null);
      if (exclude.has(String(node.code || '').trim()) && children.length === 0) {
        return null;
      }
      return { ...node, children };
    };
    return nodes.map(filterNode).filter((node): node is LocationTreeNode => node !== null);
  }

  loadTree(): void {
    this.locationStore.loadTree();
    this.expandRoots();
  }

  private expandRoots(): void {
    const roots = this.tree();
    const set = new Set(this.expandedIds());
    roots.forEach((r) => set.add(r.id));
    this.expandedIds.set(set);
  }

  toggleNode(nodeId: string): void {
    const set = new Set(this.expandedIds());
    if (set.has(nodeId)) set.delete(nodeId);
    else set.add(nodeId);
    this.expandedIds.set(set);
  }

  toggleDropdown(): void {
    if (this.showDropdown) {
      this.closeDropdown(false);
      return;
    }
    this.showDropdown = true;
    this.searchQuery.set('');
    this.focusedIndex = -1;
    setTimeout(() => this.searchInput?.nativeElement.focus());
    if (!this.tree().length) {
      this.loadTree();
    } else {
      this.expandRoots();
    }
  }

  private closeDropdown(returnFocus: boolean): void {
    this.showDropdown = false;
    this.focusedIndex = -1;
    if (returnFocus) {
      this.triggerPill?.nativeElement.focus();
    }
  }

  selectLocation(node: LocationTreeNode): void {
    this.selectedCode = node.code;
    this.selectedLabel = node.label || node.code;
    this.closeDropdown(true);
    this.locationSelected.emit({ code: node.code, label: node.label || node.code });
  }

  isSelectable(node: LocationTreeNode): boolean {
    if (this.selectableKinds.length > 0) {
      return !!node.kind && this.selectableKinds.includes(node.kind);
    }
    if (!this.selectableKind) return isStockAssignableLocation(node);
    return node.kind === this.selectableKind || (!node.kind && !node.children?.length);
  }

  getStock(node: LocationTreeNode): number | null {
    const stockMap = this._stockMap();
    return stockMap ? stockMap[node.code] ?? 0 : null;
  }

  onPillKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.toggleDropdown();
    } else if (event.key === 'Escape' && this.showDropdown) {
      event.preventDefault();
      this.closeDropdown(true);
    }
  }

  onDropdownKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.closeDropdown(true);
    }
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const entries = this.isSearchActive() ? this.matchingSearchResults() : this.visibleTreeEntries();
    if (!entries.length && event.key !== 'Escape') return;

    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        this.focusedIndex = Math.min(this.focusedIndex + 1, entries.length - 1);
        this.scrollOptionIntoView();
        break;
      case 'ArrowUp':
        event.preventDefault();
        this.focusedIndex = Math.max(this.focusedIndex - 1, 0);
        this.scrollOptionIntoView();
        break;
      case 'Enter':
        event.preventDefault();
        if (this.focusedIndex >= 0 && this.focusedIndex < entries.length) {
          const entry = entries[this.focusedIndex];
          if (this.isSelectable(entry.node)) {
            this.selectLocation(entry.node);
          }
        }
        break;
      case 'Escape':
        event.preventDefault();
        this.closeDropdown(true);
        break;
    }
  }

  private scrollOptionIntoView(): void {
    if (this.focusedIndex < 0) return;
    const el = this.hostRef.nativeElement.querySelector(`#ls-option-${this.focusedIndex}`) as HTMLElement | null;
    el?.scrollIntoView({ block: 'nearest' });
  }

  clearSelection(): void {
    this.selectedCode = null;
    this.selectedLabel = null;
    this.locationSelected.emit({ code: '', label: '' });
  }
}
