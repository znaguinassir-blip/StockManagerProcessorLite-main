import { Injectable, computed, signal } from '@angular/core';

const SIDEBAR_COLLAPSED_KEY = 'smp.sidebar.collapsed';

export type ShellDeviceTier = 'desktop' | 'laptop' | 'tablet';

export const SHELL_DESKTOP_MIN = 1600;
export const SHELL_LAPTOP_MIN = 1024;

/**
 * Shared Design System layout state connecting the shell sidebar,
 * device tier, real measured workspace width, and reusable adaptive side panels
 * (such as the shopping cart, inspector drawers, or filter rails).
 */
@Injectable({ providedIn: 'root' })
export class ShellLayoutService {
  readonly deviceTier = signal<ShellDeviceTier>(this.detectDeviceTier());
  readonly sidebarCollapsed = signal<boolean>(this.readInitialCollapsed());
  readonly sidebarOpen = computed(() => !this.sidebarCollapsed());
  readonly mobileNavOpen = signal<boolean>(false);
  readonly workspaceWidth = signal<number>(0);

  setSidebarCollapsed(collapsed: boolean, persist = true): void {
    this.sidebarCollapsed.set(collapsed);
    if (!persist) return;
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed));
    } catch {
      /* ignore storage errors */
    }
  }

  toggleSidebar(): void {
    this.setSidebarCollapsed(!this.sidebarCollapsed(), true);
  }

  syncCollapsedFromStorage(): void {
    this.syncViewport();
  }

  syncViewport(width?: number): void {
    const tier = this.detectDeviceTier(width);
    const prevTier = this.deviceTier();
    this.deviceTier.set(tier);

    // Auto-close overlay drawer when leaving tablet/mobile tier
    if (tier !== 'tablet' && this.mobileNavOpen()) {
      this.mobileNavOpen.set(false);
    }

    // Apply device-appropriate default only when user has not saved an explicit preference
    const stored = this.readStoredPreference();
    if (stored !== null) {
      this.sidebarCollapsed.set(stored);
      return;
    }

    if (tier === 'laptop') {
      this.sidebarCollapsed.set(true);
    } else if (tier === 'desktop' && prevTier !== 'desktop') {
      this.sidebarCollapsed.set(false);
    } else if (tier === 'desktop') {
      this.sidebarCollapsed.set(false);
    }
  }

  setMobileNavOpen(open: boolean): void {
    this.mobileNavOpen.set(open);
  }

  setWorkspaceWidth(width: number): void {
    if (Number.isFinite(width) && width >= 0) {
      this.workspaceWidth.set(Math.round(width));
    }
  }

  /**
   * Computes whether a side panel (e.g. cart) can be docked side-by-side
   * inside the actual workspace container without squeezing the main content.
   * Factors in both real container width (from ResizeObserver) AND sidebar state.
   */
  canDockSidePanel(
    containerWidth: number,
    options?: {
      panelWidth?: number;
      minMainWidthCollapsed?: number;
      minMainWidthOpen?: number;
      gap?: number;
    },
  ): boolean {
    if (this.deviceTier() === 'tablet') return false;
    const width = containerWidth > 0 ? containerWidth : this.workspaceWidth();
    if (width <= 0) return false;
    const panelWidth = options?.panelWidth ?? 320;
    const gap = options?.gap ?? 14;
    const minMain = this.sidebarCollapsed()
      ? (options?.minMainWidthCollapsed ?? 740)
      : (options?.minMainWidthOpen ?? 880);
    return width >= panelWidth + gap + minMain;
  }

  private detectDeviceTier(explicitWidth?: number): ShellDeviceTier {
    const w = explicitWidth ?? (typeof window !== 'undefined' ? window.innerWidth : SHELL_DESKTOP_MIN);
    if (w >= SHELL_DESKTOP_MIN) return 'desktop';
    if (w >= SHELL_LAPTOP_MIN) return 'laptop';
    return 'tablet';
  }

  private readInitialCollapsed(): boolean {
    const stored = this.readStoredPreference();
    if (stored !== null) return stored;
    return this.detectDeviceTier() === 'laptop';
  }

  private readStoredPreference(): boolean | null {
    try {
      const raw = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (raw === 'true') return true;
      if (raw === 'false') return false;
      return null;
    } catch {
      return null;
    }
  }
}
