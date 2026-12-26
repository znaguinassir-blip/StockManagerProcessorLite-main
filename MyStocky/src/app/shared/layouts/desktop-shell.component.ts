import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { AfterViewInit, ChangeDetectionStrategy, Component, DestroyRef, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, filter, of } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SmpRole } from '../../core/models/smp.types';
import { ApiUrlService } from '../../core/services/api-url.service';
import { AuthRepository } from '../../core/repositories/auth.repository';
import { AuthSessionService } from '../../core/services/auth-session.service';
import { LocalConfigService } from '../../core/services/local-config.service';
import { ThemeService } from '../../core/services/theme.service';
import { ShellLayoutService } from '../../core/services/shell-layout.service';
import { UserContextService } from '../../core/services/user-context.service';
import { AgentDailySessionRepository } from '../../features/pos-management/data/agent-daily-session.repository';
import { LanguageSwitcherComponent } from '../ui/language-switcher.component';
import { SmpButtonComponent } from '../ui/smp-button.component';
import { SmpIconComponent } from '../ui/smp-icon.component';
import { routeTransition } from '../animations/dashboard.animations';
import { SmpEnumPipe } from '../pipes/smp-enum.pipe';
import { ToastContainerComponent } from '../ui/toast-container.component';
import {
  WorkspaceDefinition,
  WorkspaceNavItem,
  resolveWorkspaceForUrl,
  workspaceHomeRouteForRole,
  workspacesForRole,
} from '../../core/navigation/workspaces.config';
import { LocationStore } from '../../features/stock/stores/location.store';
import { DefaultLocationService } from '../../core/services/default-location.service';
import { EnterpriseConfigService } from '../../core/services/enterprise-config.service';

import { SmpCommandPaletteComponent } from '../../design-system';

export interface ShellNotificationItem {
  id?: string | number;
  title?: string;
  message?: string;
  createdAt?: string;
  read?: boolean;
  route?: string;
}

@Component({
  selector: 'app-desktop-shell',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    RouterOutlet,
    TranslatePipe,
    LanguageSwitcherComponent,
    SmpButtonComponent,
    SmpIconComponent,
    SmpEnumPipe,
    ToastContainerComponent,
    SmpCommandPaletteComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: [routeTransition],
  template: `
    <div class="shell" [class.collapsed]="effectiveCollapsed()" [class.mobile-open]="mobileNavOpen()" [attr.data-tier]="deviceTier()" [ngClass]="roleClass()">
      <div class="mobile-backdrop" *ngIf="mobileNavOpen()" (click)="mobileNavOpen.set(false)" aria-hidden="true"></div>

      <aside class="sidebar" [attr.aria-label]="'workspaces.hub.title' | translate">
        <div
          class="brand"
          [routerLink]="['/app/home']"
          [attr.aria-label]="'app.name' | translate"
          (mouseenter)="showTooltip($event, 'app.name')"
          (mouseleave)="hideTooltip()"
          (focusin)="showTooltip($event, 'app.name')"
          (focusout)="hideTooltip()"
          (click)="closeMobileNav(); hideTooltip()"
        >
          <img class="brand-mark" src="assets/icone_512.webp" alt="SMP Lite" />
          <div class="brand-copy">
            <strong>{{ 'app.name' | translate }}</strong>
            <span>{{ 'app.tagline' | translate }}</span>
          </div>
        </div>

        <nav class="nav" [attr.aria-label]="'workspaces.hub.title' | translate" (scroll)="hideTooltip()">
          <!-- Home mode: compact workspace switcher -->
          <ng-container *ngIf="!activeWorkspace()">
            <a
              [routerLink]="['/app/home']"
              class="nav-ws-link"
              [class.active]="isHomeActive()"
              [attr.aria-current]="isHomeActive() ? 'page' : null"
              [attr.aria-label]="effectiveCollapsed() ? ('workspaces.hub.home_nav' | translate) : null"
              (mouseenter)="showTooltip($event, 'workspaces.hub.home_nav')"
              (mouseleave)="hideTooltip()"
              (focus)="showTooltip($event, 'workspaces.hub.home_nav')"
              (blur)="hideTooltip()"
              (click)="closeMobileNav(); hideTooltip()"
            >
              <ng-container *ngTemplateOutlet="navIcon; context: { icon: 'DB' }" />
              <span class="nav-copy"><strong>{{ 'workspaces.hub.home_nav' | translate }}</strong></span>
            </a>

            <hr class="nav-divider" />

            <a
              *ngFor="let ws of availableWorkspaces(); trackBy: trackByWorkspace"
              [routerLink]="workspaceHome(ws)"
              class="nav-ws-link"
              [attr.aria-label]="effectiveCollapsed() ? (ws.labelKey | translate) : null"
              (mouseenter)="showTooltip($event, ws.labelKey)"
              (mouseleave)="hideTooltip()"
              (focus)="showTooltip($event, ws.labelKey)"
              (blur)="hideTooltip()"
              (click)="closeMobileNav(); hideTooltip()"
            >
              <ng-container *ngTemplateOutlet="navIcon; context: { icon: ws.icon }" />
              <span class="nav-copy"><strong>{{ ws.labelKey | translate }}</strong></span>
            </a>
          </ng-container>

          <!-- Workspace mode: back to hub + contextual secondary nav -->
          <ng-container *ngIf="activeWorkspace() as ws">
            <a
              [routerLink]="['/app/home']"
              class="nav-back-home"
              [attr.aria-label]="effectiveCollapsed() ? ('workspaces.hub.back_home' | translate) : null"
              (mouseenter)="showTooltip($event, 'workspaces.hub.back_home')"
              (mouseleave)="hideTooltip()"
              (focus)="showTooltip($event, 'workspaces.hub.back_home')"
              (blur)="hideTooltip()"
              (click)="closeMobileNav(); hideTooltip()"
            >
              <b class="ws-back-arrow" aria-hidden="true">
                <smp-icon name="arrow-left" size="sm" [rtlFlip]="true" />
              </b>
              <span class="nav-copy"><strong>{{ 'workspaces.hub.back_home' | translate }}</strong></span>
            </a>

            <div class="ws-context-card" [attr.data-tone]="ws.tone" *ngIf="!effectiveCollapsed()">
              <ng-container *ngTemplateOutlet="navIcon; context: { icon: ws.icon }" />
              <div class="ws-context-copy">
                <span class="ws-context-label">{{ 'workspaces.hub.active_space' | translate }}</span>
                <strong>{{ ws.labelKey | translate }}</strong>
              </div>
            </div>

            <hr class="nav-divider" />

            <ng-container *ngFor="let item of activeWorkspaceItems(); let i = index; trackBy: trackByWorkspaceItem">
              <div
                *ngIf="shouldShowGroupHeader(i, item) && !effectiveCollapsed()"
                class="nav-group-label"
                [class.first]="i === 0"
                role="presentation"
              >
                {{ item.groupKey! | translate }}
              </div>
              <hr
                *ngIf="shouldShowGroupHeader(i, item) && effectiveCollapsed() && i > 0"
                class="nav-divider nav-group-sep"
              />
              <a
                [routerLink]="item.route"
                class="nav-ws-item"
                [class.active]="isWorkspaceItemActive(item)"
                [attr.aria-current]="isWorkspaceItemActive(item) ? 'page' : null"
                [attr.aria-label]="effectiveCollapsed() ? (item.labelKey | translate) : null"
                (mouseenter)="showTooltip($event, item.labelKey)"
                (mouseleave)="hideTooltip()"
                (focus)="showTooltip($event, item.labelKey)"
                (blur)="hideTooltip()"
                (click)="closeMobileNav(); hideTooltip()"
              >
                <ng-container *ngTemplateOutlet="navIcon; context: { icon: item.icon }" />
                <span class="nav-copy"><strong>{{ item.labelKey | translate }}</strong></span>
              </a>
            </ng-container>
          </ng-container>
        </nav>

        <ng-template #navIcon let-icon="icon">
          <b aria-hidden="true">
            <smp-icon [name]="icon" size="sm" />
          </b>
        </ng-template>

        <div class="sidebar-footer">
          <div
            class="role-card"
            (mouseenter)="showRoleTooltip($event)"
            (mouseleave)="hideTooltip()"
          >
            <img [src]="persona().icon" class="role-icon" alt="" />
            <div class="role-copy">
              <strong>{{ (session.role() ?? 'AGENT') | smpEnum:'role' }}</strong>
              <span>{{ user()?.fullName || (persona().focusKey | translate) }}</span>
            </div>
          </div>
        </div>
      </aside>

      <div
        class="sidebar-tooltip"
        *ngIf="tooltip() as tip"
        [class.is-rtl]="tip.rtl"
        [style.top.px]="tip.top"
        [style.left.px]="tip.rtl ? null : tip.offset"
        [style.right.px]="tip.rtl ? tip.offset : null"
        role="tooltip"
      >
        {{ tip.text }}
      </div>

      <main class="main">
        <header class="topbar" [class.sidebar-is-collapsed]="effectiveCollapsed()">
          <div class="topbar-start">
            <button
              smpButton
              variant="icon"
              size="sm"
              class="sidebar-toggle-btn header-icon-btn"
              type="button"
              (click)="toggleSidebar()"
              [attr.aria-expanded]="!effectiveCollapsed()"
              [attr.aria-label]="(effectiveCollapsed() ? 'shell.sidebar_expand' : 'shell.sidebar_collapse') | translate"
              [title]="(effectiveCollapsed() ? 'shell.sidebar_expand' : 'shell.sidebar_collapse') | translate"
            >
              <smp-icon [name]="effectiveCollapsed() ? 'panel-left-open' : 'panel-left-close'" size="sm" [rtlFlip]="true" />
            </button>

            <button
              smpButton
              variant="icon"
              size="sm"
              class="mobile-menu header-icon-btn"
              type="button"
              (click)="toggleMobileNav()"
              [attr.aria-expanded]="mobileNavOpen()"
              [attr.aria-label]="'shell.mobile_menu' | translate"
            >
              <smp-icon name="menu" size="sm" />
            </button>

            <a class="mobile-brand-mark-link" [routerLink]="['/app/home']" [attr.aria-label]="'app.name' | translate">
              <img class="mobile-brand-mark" src="assets/icone_512.webp" alt="SMP Lite" />
            </a>

            <div class="breadcrumb-block">
              <nav class="breadcrumb" [attr.aria-label]="'shell.breadcrumb_aria' | translate">
                <a [routerLink]="['/app/home']" class="crumb-root">{{ 'app.name' | translate }}</a>
                <ng-container *ngIf="activeWorkspace() as ws">
                  <span class="crumb-sep" aria-hidden="true">/</span>
                  <a [routerLink]="workspaceHome(ws)" class="crumb-ws">{{ ws.labelKey | translate }}</a>
                </ng-container>
              </nav>
              <h1 class="page-heading">{{ activeTitle() | translate }}</h1>
              <span class="mobile-brand-title">{{ 'app.name' | translate }}</span>
            </div>
          </div>

          <button
            type="button"
            class="cmd-trigger"
            (click)="commandPaletteOpen.set(true)"
            [attr.aria-label]="'workspaces.palette.title' | translate"
          >
            <smp-icon name="search" size="xs" />
            <span class="cmd-trigger-label">{{ 'workspaces.shell.search_trigger' | translate }}</span>
            <kbd class="cmd-kbd">Ctrl K</kbd>
          </button>

          <div class="topbar-end">
            <a
              class="session-pill"
              [class.is-open]="context().cash.status === 'OUVERTE'"
              [class.is-required]="saleRequiresSession()"
              [routerLink]="session.role() === 'ADMIN' ? ['/app/pos-management/sessions'] : ['/app/pos-management/daily-session']"
              [title]="context().cash.status === 'OUVERTE' ? ('shell.session_open_short' | translate) : ('shell.session_none_short' | translate)"
            >
              <span class="session-dot" aria-hidden="true"></span>
              <span class="session-pill-label">
                {{ context().cash.status === 'OUVERTE'
                  ? ('shell.session_open_short' | translate)
                  : ('shell.session_none_short' | translate) }}
              </span>
            </a>

            <span class="topbar-sep sep-actions" aria-hidden="true"></span>

            <div class="quick-actions-desktop">
              <a
                smpButton
                [variant]="saleRequiresSession() ? 'warning' : 'primary'"
                size="sm"
                class="topbar-quick-btn"
                [routerLink]="saleShortcutRoute()"
              >
                <smp-icon name="plus" size="xs" [strokeWidth]="2.2" />
                <span>{{ saleShortcutLabelKey() | translate }}</span>
              </a>
              <a
                smpButton
                variant="secondary"
                size="sm"
                class="topbar-quick-btn"
                *ngIf="session.role() === 'ADMIN'"
                [routerLink]="['/app/stock/receiving/new']"
              >
                <smp-icon name="plus" size="xs" [strokeWidth]="2.2" />
                <span>{{ 'workspaces.shell.quick_purchase' | translate }}</span>
              </a>
            </div>

            <!-- Overflow actions menu on laptop / tablet / mobile -->
            <div class="menu-anchor actions-overflow-anchor" (click)="$event.stopPropagation()">
              <button
                smpButton
                [variant]="saleRequiresSession() ? 'warning' : 'secondary'"
                size="sm"
                class="topbar-quick-btn actions-trigger-btn"
                type="button"
                (click)="toggleMenu('actions')"
                [attr.aria-expanded]="openMenu() === 'actions'"
                [attr.aria-label]="'shell.more_actions' | translate"
                [title]="'shell.more_actions' | translate"
              >
                <smp-icon name="plus" size="xs" class="actions-plus-icon" [strokeWidth]="2.2" />
                <span class="actions-trigger-label">{{ 'shell.more_actions' | translate }}</span>
                <smp-icon name="chevron-down" size="xs" class="actions-chevron-icon" />
              </button>
              <div class="topbar-popover popover-actions" *ngIf="openMenu() === 'actions'" role="menu">
                <div class="popover-location-row" [class.unavailable]="locationContext().state !== 'ok'">
                  <smp-icon name="map-pin" size="xs" />
                  <ng-container *ngIf="locationContext().state === 'ok'">
                    <b>{{ locationContext().code }}</b>
                    <span>{{ locationContext().label }}</span>
                  </ng-container>
                  <ng-container *ngIf="locationContext().state !== 'ok'">
                    <span>{{ 'shell.location_unavailable' | translate }}</span>
                  </ng-container>
                </div>
                <a class="popover-item" role="menuitem" [routerLink]="saleShortcutRoute()" (click)="closeMenus()">
                  <span class="popover-item-main">
                    <smp-icon name="plus" size="xs" />
                    <strong>{{ saleShortcutLabelKey() | translate }}</strong>
                  </span>
                </a>
                <a class="popover-item" role="menuitem" *ngIf="session.role() === 'ADMIN'" [routerLink]="['/app/stock/receiving/new']" (click)="closeMenus()">
                  <span class="popover-item-main">
                    <smp-icon name="plus" size="xs" />
                    <span>{{ 'workspaces.shell.quick_purchase' | translate }}</span>
                  </span>
                </a>
                <a class="popover-item" role="menuitem" [routerLink]="['/app/pos-management/daily-session']" (click)="closeMenus()">
                  <span class="popover-item-main">
                    <smp-icon name="clock" size="xs" />
                    <span>{{ 'shell.session_open_cta' | translate }}</span>
                  </span>
                </a>
              </div>
            </div>

            <span class="topbar-sep sep-utils" aria-hidden="true"></span>

            <span class="location-pill" [class.unavailable]="locationContext().state !== 'ok'" [attr.aria-label]="'shell.location_aria' | translate" [title]="locationContext().state === 'ok' ? (locationContext().code + ' — ' + locationContext().label) : ('shell.location_unavailable' | translate)">
              <smp-icon name="map-pin" size="xs" class="loc-icon" />
              <ng-container *ngIf="locationContext().state === 'ok'">
                <b>{{ locationContext().code }}</b>
                <span class="loc-label">{{ locationContext().label }}</span>
              </ng-container>
              <ng-container *ngIf="locationContext().state !== 'ok'">
                <span class="loc-unavailable">{{ 'shell.location_unavailable' | translate }}</span>
              </ng-container>
            </span>

            <div class="menu-anchor" (click)="$event.stopPropagation()">
              <button
                smpButton
                variant="icon"
                size="sm"
                class="notif-btn header-icon-btn"
                type="button"
                (click)="toggleMenu('notifications')"
                [attr.aria-expanded]="openMenu() === 'notifications'"
                [attr.aria-label]="'shell.notifications' | translate"
                [title]="'shell.notifications' | translate"
              >
                <smp-icon name="bell" size="sm" />
                <span class="notif-count tabular" *ngIf="unreadNotificationsCount() > 0">{{ unreadNotificationsCount() }}</span>
              </button>
              <div class="topbar-popover popover-wide" *ngIf="openMenu() === 'notifications'" role="dialog" [attr.aria-label]="'shell.notifications' | translate">
                <div class="popover-head">
                  <strong>{{ 'shell.notifications' | translate }}</strong>
                </div>
                <div class="popover-body" *ngIf="notificationsLoading()">
                  <p class="popover-muted">{{ 'shell.notifications_loading' | translate }}</p>
                </div>
                <div class="popover-body" *ngIf="!notificationsLoading() && notifications().length === 0">
                  <p class="popover-muted">{{ 'shell.notifications_empty' | translate }}</p>
                </div>
                <div class="notif-list" *ngIf="!notificationsLoading() && notifications().length > 0">
                  <ng-container *ngFor="let item of notifications(); trackBy: trackByIndex">
                    <a
                      *ngIf="item.route; else plainNotif"
                      class="notif-item"
                      [routerLink]="item.route"
                      (click)="closeMenus()"
                    >
                      <strong>{{ item.title || ('shell.notifications' | translate) }}</strong>
                      <span *ngIf="item.message">{{ item.message }}</span>
                    </a>
                    <ng-template #plainNotif>
                      <div class="notif-item">
                        <strong>{{ item.title || ('shell.notifications' | translate) }}</strong>
                        <span *ngIf="item.message">{{ item.message }}</span>
                      </div>
                    </ng-template>
                  </ng-container>
                </div>
              </div>
            </div>

            <div class="header-prefs-desktop">
              <app-language-switcher />
              <button
                smpButton
                variant="icon"
                size="sm"
                class="header-icon-btn"
                type="button"
                (click)="theme.toggle()"
                [attr.aria-label]="'shell.toggle_theme' | translate"
                [title]="'shell.toggle_theme' | translate"
              >
                <smp-icon [name]="theme.effectiveTheme() === 'dark' ? 'sun' : 'moon'" size="sm" />
              </button>
            </div>

            <span class="topbar-sep sep-account" aria-hidden="true"></span>

            <div class="menu-anchor" (click)="$event.stopPropagation()">
              <button
                type="button"
                class="account-trigger"
                (click)="toggleMenu('account')"
                [attr.aria-expanded]="openMenu() === 'account'"
                [attr.aria-label]="'shell.account_menu' | translate"
              >
                <img [src]="persona().icon" class="account-avatar" alt="" />
                <span class="account-name">{{ user()?.fullName || ((session.role() ?? 'AGENT') | smpEnum:'role') }}</span>
                <smp-icon name="chevron-down" size="xs" class="account-chevron" />
              </button>
              <div class="topbar-popover popover-account" *ngIf="openMenu() === 'account'" role="menu">
                <div class="account-card-head">
                  <img [src]="persona().icon" class="account-head-avatar" alt="" />
                  <div class="account-head-copy">
                    <strong>{{ user()?.fullName || ((session.role() ?? 'AGENT') | smpEnum:'role') }}</strong>
                    <span>{{ (session.role() ?? 'AGENT') | smpEnum:'role' }}</span>
                  </div>
                </div>
                <div class="popover-prefs-mobile">
                  <app-language-switcher />
                  <button smpButton variant="secondary" size="sm" type="button" class="popover-theme-btn" (click)="theme.toggle()">
                    <smp-icon [name]="theme.effectiveTheme() === 'dark' ? 'sun' : 'moon'" size="xs" />
                    <span>{{ 'shell.toggle_theme' | translate }}</span>
                  </button>
                </div>
                <a class="popover-item" role="menuitem" [routerLink]="['/app/pos-management/daily-session']" (click)="closeMenus()">
                  <span class="popover-item-main">
                    <smp-icon name="clock" size="xs" />
                    <span>{{ 'shell.session_open_cta' | translate }}</span>
                  </span>
                </a>
                <a class="popover-item" role="menuitem" *ngIf="session.role() === 'ADMIN'" [routerLink]="['/app/settings/company']" (click)="closeMenus()">
                  <span class="popover-item-main">
                    <smp-icon name="settings" size="xs" />
                    <span>{{ 'shell.profile_settings' | translate }}</span>
                  </span>
                </a>
                <hr class="popover-divider" />
                <button class="popover-item popover-danger" role="menuitem" type="button" (click)="closeMenus(); logout()">
                  <span class="popover-item-main">
                    <smp-icon name="log-out" size="xs" [rtlFlip]="true" />
                    <span>{{ 'shell.logout' | translate }}</span>
                  </span>
                </button>
              </div>
            </div>
          </div>
        </header>

        <app-toast-container />

        <section #contentArea class="content">
          <div class="route-wrapper" [@routeTransition]="o.activatedRouteData['animation']">
            <router-outlet #o="outlet" />
          </div>
        </section>
      </main>

      <app-smp-command-palette
        [open]="commandPaletteOpen()"
        [role]="currentRole()"
        (close)="commandPaletteOpen.set(false)"
      />
    </div>
  `,
  styles: [
    `
      .shell {
        height: 100dvh;
        display: grid;
        grid-template-columns: var(--smp-density-sidebar-width) minmax(0, 1fr);
        background: var(--smp-bg);
        transition: grid-template-columns .18s ease;
        overflow: hidden;
      }
      .shell.collapsed {
        grid-template-columns: var(--smp-density-sidebar-collapsed-width) minmax(0, 1fr);
      }

      /* ── Zone 1: Unified Enterprise Sidebar ──────────────────────────────── */
      .sidebar {
        height: 100dvh;
        display: flex;
        flex-direction: column;
        padding: 0 0 10px;
        border-inline-end: 1px solid var(--smp-border);
        background: var(--smp-surface);
        overflow: hidden;
        min-height: 0;
        z-index: 360;
        box-sizing: border-box;
      }

      .brand {
        height: var(--smp-density-topbar-height);
        flex: 0 0 var(--smp-density-topbar-height);
        display: grid;
        grid-template-columns: 30px minmax(0, 1fr);
        gap: 10px;
        align-items: center;
        padding-inline: 12px;
        border-bottom: 1px solid var(--smp-border);
        cursor: pointer;
        box-sizing: border-box;
        transition: background var(--smp-transition-fast);
      }
      .brand:hover { background: var(--smp-surface-soft); }
      .collapsed .brand {
        grid-template-columns: 1fr;
        justify-items: center;
        padding-inline: 0;
      }
      .brand-mark { width: 30px; height: 30px; border-radius: var(--smp-radius-sm); object-fit: cover; background: var(--smp-surface-soft); border: 1px solid var(--smp-border-soft); }
      .brand-copy { min-width: 0; display: grid; }
      .brand-copy strong { color: var(--smp-text); font-size: .9rem; font-weight: 800; line-height: 1.15; letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .brand-copy span { color: var(--smp-muted); font-size: .67rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .collapsed .brand-copy,
      .collapsed .nav-copy,
      .collapsed .role-copy { display: none; }

      .nav {
        display: grid;
        gap: 2px;
        overflow-y: auto;
        overflow-x: hidden;
        align-content: start;
        padding: 10px 8px 6px;
        min-height: 0;
        flex: 1;
      }
      .collapsed .nav { padding: 10px 6px 6px; }
      .nav::-webkit-scrollbar { width: 4px; }
      .nav::-webkit-scrollbar-thumb { background: var(--smp-border-strong); border-radius: 999px; }

      .nav a {
        position: relative;
        display: grid;
        grid-template-columns: 28px minmax(0, 1fr);
        gap: 8px;
        align-items: center;
        height: 36px;
        padding-inline: 8px;
        border-radius: var(--smp-radius-sm);
        color: var(--smp-text-secondary);
        text-decoration: none;
        border: 1px solid transparent;
        font-size: .82rem;
        font-weight: 600;
        box-sizing: border-box;
        transition: background var(--smp-transition-fast), color var(--smp-transition-fast), border-color var(--smp-transition-fast);
      }
      .collapsed .nav a {
        grid-template-columns: 28px;
        justify-content: center;
        padding-inline: 0;
      }
      .nav a::before {
        content: '';
        position: absolute;
        inset-inline-start: 0;
        top: 8px;
        bottom: 8px;
        width: 3px;
        border-radius: 999px;
        background: transparent;
        transition: background var(--smp-transition-fast);
      }
      .nav b {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 7px;
        background: transparent;
        color: var(--smp-muted);
        transition: color var(--smp-transition-fast);
      }
      .nav-copy { display: flex; flex-direction: column; min-width: 0; }
      .nav-copy strong { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 600; line-height: 1.25; }
      .nav a:hover { background: var(--smp-surface-soft); color: var(--smp-text); }
      .nav a.active {
        background: var(--smp-role-soft, var(--smp-primary-soft));
        color: var(--smp-role-accent, var(--smp-primary));
        border-color: color-mix(in srgb, var(--smp-role-accent, var(--smp-primary)) 20%, transparent);
      }
      .nav a.active strong { font-weight: 700; }
      .nav a.active::before { background: var(--smp-role-accent, var(--smp-primary)); }
      .nav a.active b,
      .nav a:hover b { color: var(--smp-role-accent, var(--smp-primary)); }
      .nav a:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: -1px; }

      .nav-divider { margin: 7px 4px; border: none; border-top: 1px solid var(--smp-border-soft); }
      .nav-group-label {
        padding: 13px 10px 4px;
        font-size: .64rem;
        font-weight: 700;
        line-height: 1.25;
        letter-spacing: .06em;
        text-transform: uppercase;
        color: var(--smp-muted);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        user-select: none;
      }
      .nav-group-label.first { padding-top: 4px; }
      .nav-group-sep { margin: 8px 6px; }
      .nav a.nav-back-home {
        background: var(--smp-surface-soft);
        border-color: var(--smp-border);
        color: var(--smp-text);
        font-size: .79rem;
      }
      .nav a.nav-back-home:hover { background: var(--smp-surface-hover); border-color: var(--smp-border-strong); }

      .ws-context-card {
        display: grid;
        grid-template-columns: 28px minmax(0, 1fr);
        gap: 8px;
        align-items: center;
        padding: 8px 9px;
        margin-top: 6px;
        border-radius: var(--smp-radius-sm);
        border: 1px solid color-mix(in srgb, var(--smp-primary) 24%, var(--smp-border));
        background: color-mix(in srgb, var(--smp-primary) 8%, var(--smp-surface));
      }
      .ws-context-card b {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        border-radius: 7px;
        color: var(--smp-primary);
      }
      .ws-context-card[data-tone="success"] {
        border-color: var(--smp-success-border);
        background: var(--smp-success-soft);
      }
      .ws-context-card[data-tone="success"] b { color: var(--smp-success-text); }
      .ws-context-card[data-tone="warning"] {
        border-color: var(--smp-warning-border);
        background: var(--smp-warning-soft);
      }
      .ws-context-card[data-tone="warning"] b { color: var(--smp-warning-text); }
      .ws-context-card[data-tone="violet"] {
        border-color: color-mix(in srgb, var(--smp-violet) 30%, var(--smp-border));
        background: var(--smp-violet-soft);
      }
      .ws-context-card[data-tone="violet"] b { color: color-mix(in srgb, var(--smp-violet) 72%, var(--smp-text)); }
      .ws-context-card[data-tone="slate"] {
        border-color: var(--smp-border-strong);
        background: var(--smp-surface-soft);
      }
      .ws-context-card[data-tone="slate"] b { color: var(--smp-secondary); }
      .ws-context-copy { min-width: 0; display: grid; gap: 1px; }
      .ws-context-label { color: var(--smp-muted); font-size: .62rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; }
      .ws-context-copy strong { color: var(--smp-text); font-size: .82rem; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      .sidebar-footer {
        margin-top: auto;
        padding: 8px 8px 0;
        border-top: 1px solid var(--smp-border-soft);
      }
      .collapsed .sidebar-footer { padding: 8px 6px 0; }
      .role-card {
        display: grid;
        grid-template-columns: 28px minmax(0, 1fr);
        gap: 8px;
        align-items: center;
        padding: 7px 8px;
        border-radius: var(--smp-radius-sm);
        border: 1px solid var(--smp-border);
        background: var(--smp-surface-soft);
      }
      .collapsed .role-card {
        grid-template-columns: 1fr;
        justify-items: center;
        padding: 6px;
        border-color: transparent;
        background: transparent;
      }
      .collapsed .role-card:hover {
        background: var(--smp-surface-soft);
        border-color: var(--smp-border);
      }
      .role-icon { width: 26px; height: 26px; border-radius: 7px; object-fit: contain; }
      .role-copy { min-width: 0; display: grid; gap: 1px; }
      .role-copy strong { color: var(--smp-text); font-size: .76rem; font-weight: 700; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .role-copy span { color: var(--smp-muted); font-size: .69rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

      /* Fixed floating tooltip for collapsed sidebar — immune to nav overflow clipping */
      .sidebar-tooltip {
        position: fixed;
        transform: translateY(-50%);
        z-index: 500;
        padding: 5px 10px;
        border-radius: 7px;
        border: 1px solid var(--smp-border-strong);
        background: var(--smp-text);
        color: var(--smp-surface);
        font-size: .74rem;
        font-weight: 600;
        line-height: 1.25;
        white-space: nowrap;
        pointer-events: none;
        box-shadow: var(--smp-shadow-md);
      }

      /* ── Zone 2: Synchronized Sticky Topbar ─────────────────────────────── */
      .main { min-width: 0; height: 100dvh; overflow-y: auto; overflow-x: hidden; position: relative; display: flex; flex-direction: column; }
      .topbar {
        height: var(--smp-density-topbar-height);
        min-height: var(--smp-density-topbar-height);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        padding-inline: 14px;
        background: var(--smp-surface);
        border-bottom: 1px solid var(--smp-border);
        position: sticky;
        top: 0;
        z-index: 340;
        flex: 0 0 auto;
        width: 100%;
        box-sizing: border-box;
      }
      .topbar-start { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 0 1 auto; }
      .header-icon-btn {
        width: 32px;
        height: 32px;
        border-radius: var(--smp-radius-sm);
        flex: 0 0 auto;
      }
      .sidebar-toggle-btn { flex: 0 0 auto; }
      .mobile-menu { display: none; flex: 0 0 auto; }

      .breadcrumb-block { min-width: 0; display: grid; gap: 0; }
      .breadcrumb { display: flex; align-items: center; gap: 4px; font-size: .67rem; color: var(--smp-muted); line-height: 1.2; }
      .breadcrumb a { color: var(--smp-muted); text-decoration: none; font-weight: 600; white-space: nowrap; }
      .breadcrumb a:hover { color: var(--smp-primary); }
      .crumb-sep { opacity: .55; }
      .page-heading {
        margin: 0;
        font-size: .92rem;
        font-weight: 700;
        line-height: 1.22;
        letter-spacing: -0.02em;
        color: var(--smp-text);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .cmd-trigger {
        flex: 0 1 250px;
        min-width: 140px;
        height: 32px;
        display: flex;
        align-items: center;
        gap: 8px;
        padding-inline: 10px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-sm);
        background: var(--smp-surface-soft);
        color: var(--smp-muted);
        font: inherit;
        font-size: .77rem;
        cursor: pointer;
        box-sizing: border-box;
        transition: border-color var(--smp-transition-fast), background var(--smp-transition-fast), color var(--smp-transition-fast);
      }
      .cmd-trigger:hover { border-color: var(--smp-border-strong); background: var(--smp-surface-hover); color: var(--smp-text); }
      .cmd-trigger:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: 2px; }
      .cmd-trigger-label { flex: 1; text-align: start; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .cmd-kbd {
        padding: 2px 5px;
        border-radius: 5px;
        border: 1px solid var(--smp-border);
        background: var(--smp-surface);
        color: var(--smp-muted);
        font-family: inherit;
        font-size: .62rem;
        font-weight: 700;
        line-height: 1.1;
        white-space: nowrap;
      }

      .topbar-end { display: flex; align-items: center; gap: 6px; flex: 0 0 auto; min-width: 0; }
      .topbar-sep {
        width: 1px;
        height: 18px;
        background: var(--smp-border);
        margin-inline: 2px;
        flex: 0 0 auto;
      }
      .quick-actions-desktop { display: flex; align-items: center; gap: 6px; }
      .topbar-quick-btn {
        height: 32px;
        padding-inline: 10px;
        gap: 5px;
        font-size: .76rem;
        white-space: nowrap;
      }
      .actions-overflow-anchor { display: none; }
      .header-prefs-desktop { display: flex; align-items: center; gap: 6px; }

      .session-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 32px;
        padding-inline: 9px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-sm);
        background: var(--smp-surface-soft);
        color: var(--smp-text-secondary);
        font-size: .73rem;
        font-weight: 600;
        text-decoration: none;
        white-space: nowrap;
        box-sizing: border-box;
        transition: border-color var(--smp-transition-fast), color var(--smp-transition-fast);
      }
      .session-pill:hover { border-color: var(--smp-border-strong); color: var(--smp-text); }
      .session-pill.is-open {
        background: var(--smp-success-soft);
        border-color: var(--smp-success-border);
        color: var(--smp-success-text);
      }
      .session-pill.is-required {
        background: var(--smp-warning-soft);
        border-color: var(--smp-warning-border);
        color: var(--smp-warning-text);
      }
      .session-dot { width: 7px; height: 7px; border-radius: 999px; background: var(--smp-muted); flex-shrink: 0; }
      .session-pill.is-open .session-dot { background: var(--smp-success); }
      .session-pill.is-required .session-dot { background: var(--smp-warning); }

      .location-pill {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        height: 32px;
        padding-inline: 8px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-sm);
        font-size: .72rem;
        color: var(--smp-text-secondary);
        background: var(--smp-surface-soft);
        white-space: nowrap;
        box-sizing: border-box;
      }
      .loc-icon { color: var(--smp-muted); }
      .location-pill b { color: var(--smp-primary); font-weight: 700; }
      .location-pill.unavailable { border-style: dashed; opacity: .75; }

      .menu-anchor { position: relative; display: inline-flex; align-items: center; }
      .notif-btn { position: relative; }
      .notif-count {
        position: absolute;
        inset-block-start: -4px;
        inset-inline-end: -4px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        border-radius: 999px;
        background: var(--smp-danger);
        color: #fff;
        font-size: .62rem;
        font-weight: 800;
        display: grid;
        place-items: center;
        line-height: 1;
        border: 1.5px solid var(--smp-surface);
      }

      .account-trigger {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        height: 32px;
        padding-inline: 4px 8px;
        border: 1px solid var(--smp-border);
        border-radius: var(--smp-radius-sm);
        background: var(--smp-surface);
        color: var(--smp-text);
        font: inherit;
        font-size: .76rem;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
        box-sizing: border-box;
        transition: background var(--smp-transition-fast), border-color var(--smp-transition-fast);
      }
      .account-trigger:hover { background: var(--smp-surface-soft); border-color: var(--smp-border-strong); }
      .account-trigger:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: 2px; }
      .account-avatar { width: 22px; height: 22px; border-radius: 6px; object-fit: contain; }
      .account-name { max-width: 112px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .account-chevron { color: var(--smp-muted); }

      .topbar-popover {
        position: absolute;
        inset-block-start: calc(100% + 6px);
        inset-inline-end: 0;
        min-width: 204px;
        padding: 6px;
        border: 1px solid var(--smp-border-strong);
        border-radius: var(--smp-radius-md);
        background: var(--smp-surface);
        box-shadow: var(--smp-shadow-xl);
        display: grid;
        gap: 2px;
        z-index: 400;
      }
      .popover-wide { width: min(328px, 88vw); padding: 0; overflow: hidden; }
      .popover-account { min-width: 232px; }
      .popover-head { padding: 10px 12px; border-bottom: 1px solid var(--smp-border-soft); font-size: .8rem; color: var(--smp-text); }
      .popover-body { padding: 14px 12px; }
      .popover-muted { margin: 0; color: var(--smp-muted); font-size: .78rem; }
      .notif-list { display: grid; max-height: 280px; overflow-y: auto; }
      .notif-item {
        display: grid;
        gap: 2px;
        padding: 9px 12px;
        border-bottom: 1px solid var(--smp-border-soft);
        text-decoration: none;
        color: var(--smp-text);
        font-size: .78rem;
      }
      .notif-item:last-child { border-bottom: 0; }
      .notif-item:hover { background: var(--smp-surface-soft); }
      .notif-item span { color: var(--smp-muted); font-size: .73rem; }
      .account-card-head {
        display: flex;
        align-items: center;
        gap: 9px;
        padding: 8px 9px;
        margin-bottom: 4px;
        border-bottom: 1px solid var(--smp-border-soft);
      }
      .account-head-avatar { width: 30px; height: 30px; border-radius: 7px; object-fit: contain; background: var(--smp-surface-soft); border: 1px solid var(--smp-border); flex-shrink: 0; }
      .account-head-copy { min-width: 0; display: grid; gap: 1px; }
      .account-head-copy strong { font-size: .81rem; color: var(--smp-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .account-head-copy span { font-size: .7rem; color: var(--smp-muted); }
      .popover-prefs-mobile { display: none; gap: 6px; align-items: center; justify-content: space-between; padding: 6px 8px; border-bottom: 1px solid var(--smp-border-soft); margin-bottom: 4px; }
      .popover-theme-btn { gap: 5px; height: 32px; }
      .popover-divider { margin: 4px 2px; border: none; border-top: 1px solid var(--smp-border-soft); }
      .popover-item {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        width: 100%;
        height: 34px;
        padding-inline: 10px;
        border: 0;
        border-radius: 6px;
        background: transparent;
        color: var(--smp-text);
        text-decoration: none;
        font: inherit;
        font-size: .79rem;
        font-weight: 600;
        text-align: start;
        cursor: pointer;
        box-sizing: border-box;
        transition: background var(--smp-transition-fast), color var(--smp-transition-fast);
      }
      .popover-item-main {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
      }
      .popover-item:hover { background: var(--smp-surface-soft); }
      .popover-item:focus-visible { outline: 2px solid var(--smp-primary); outline-offset: -1px; }
      .popover-danger { color: var(--smp-danger); }
      .popover-danger:hover { background: var(--smp-danger-soft); }
      .tabular { font-variant-numeric: tabular-nums; }

      .mobile-brand-mark-link { display: none; align-items: center; flex: 0 0 auto; }
      .mobile-brand-mark { width: 26px; height: 26px; border-radius: 7px; object-fit: cover; border: 1px solid var(--smp-border-soft); background: var(--smp-surface-soft); }
      .mobile-brand-title { display: none; font-size: .88rem; font-weight: 800; color: var(--smp-text); letter-spacing: -0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .actions-plus-icon { display: none; }
      .popover-actions { min-width: 224px; }
      .popover-location-row {
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 7px 10px;
        margin-bottom: 4px;
        border-radius: 6px;
        background: var(--smp-surface-soft);
        border: 1px solid var(--smp-border-soft);
        color: var(--smp-text-secondary);
        font-size: .72rem;
        white-space: nowrap;
        overflow: hidden;
      }
      .popover-location-row b { color: var(--smp-primary); font-weight: 700; flex-shrink: 0; }
      .popover-location-row span { overflow: hidden; text-overflow: ellipsis; }
      .popover-location-row.unavailable { border-style: dashed; opacity: .8; }

      /* ── Zone 3: Workspace Canvas ────────────────────────────────────────── */
      .content { flex: 1; width: 100%; max-width: none; margin: 0; padding: 16px 20px 28px; min-width: 0; box-sizing: border-box; }
      .route-wrapper { min-width: 0; max-width: 100%; }
      .mobile-backdrop { display: none; }

      /* ── Tier 2: Laptop (1024px – 1599px) ──────────────────────────────────
         Keep Header airy & focused: Toggle/Title · Search · Session · Actions ▾ · Bell · Profile ▾ */
      @media (max-width: 1599px) {
        .topbar { padding-inline: 14px; gap: 10px; }
        .cmd-trigger { flex: 0 1 224px; min-width: 148px; }
        .quick-actions-desktop,
        .location-pill,
        .header-prefs-desktop,
        .sep-utils,
        .sep-account { display: none; }
        .actions-overflow-anchor { display: inline-flex; }
        .popover-prefs-mobile { display: flex; }
        .account-name { max-width: 104px; }
        .content { padding: 14px 16px 28px; }
      }

      @media (max-width: 1240px) {
        .cmd-kbd { display: none; }
        .cmd-trigger { flex: 0 1 176px; min-width: 128px; }
        .account-name { max-width: 84px; }
      }

      @media (max-width: 1180px) {
        .session-pill-label { display: none; }
        .session-pill { padding-inline: 8px; }
        .sep-actions { display: none; }
      }

      /* ── Tier 3: Tablet & Mobile (< 1024px) ────────────────────────────────
         Minimal bar + full-height overlay drawer sidebar (always expanded labels) */
      @media (max-width: 1023px) {
        .shell, .shell.collapsed { grid-template-columns: minmax(0, 1fr); }
        .sidebar-toggle-btn { display: none; }
        .sidebar {
          position: fixed;
          inset-block: 0;
          inset-inline-start: 0;
          width: min(276px, 84vw);
          transform: translateX(-105%);
          transition: transform .22s cubic-bezier(0.22, 1, 0.36, 1);
          box-shadow: var(--smp-shadow-xl);
        }
        .shell.mobile-open .sidebar { transform: translateX(0); }
        .mobile-backdrop { display: block; position: fixed; inset: 0; background: rgba(15, 23, 42, .44); z-index: 350; }
        .mobile-menu { display: inline-flex; }
        .mobile-brand-mark-link { display: inline-flex; }
        .topbar { padding-inline: 12px; gap: 8px; }
        .topbar-start { flex: 1 1 auto; gap: 8px; }
        .topbar-end { gap: 6px; }
        .session-pill,
        .sep-actions,
        .topbar-sep { display: none; }
        .cmd-trigger { flex: 0 0 32px; min-width: 32px; padding-inline: 0; justify-content: center; }
        .cmd-trigger-label, .cmd-kbd { display: none; }
        .content { padding: 12px 12px 24px; }
      }

      /* Phone (< 600px): ultra-clean icon bar with SMP Lite identity */
      @media (max-width: 599px) {
        .topbar { padding-inline: 10px; gap: 6px; }
        .topbar-start { gap: 6px; }
        .breadcrumb,
        .page-heading,
        .account-name,
        .account-chevron,
        .actions-trigger-label,
        .actions-chevron-icon { display: none; }
        .mobile-brand-title { display: block; }
        .actions-plus-icon { display: inline-flex; }
        .actions-trigger-btn { width: 32px; padding-inline: 0; justify-content: center; }
        .account-trigger { width: 32px; padding-inline: 0; justify-content: center; gap: 0; }
        .topbar-end { gap: 5px; }
        .content { padding: 10px 10px 22px; }
      }

      /* Logical CSS properties (border-inline-end, inset-inline-start, padding-inline) mirror automatically in RTL. */
      :host-context(html[dir="rtl"]) .nav-copy { text-align: start; }
      @media (max-width: 1023px) {
        :host-context(html[dir="rtl"]) .sidebar { transform: translateX(105%); }
        :host-context(html[dir="rtl"]) .shell.mobile-open .sidebar { transform: translateX(0); }
      }
    `,
  ],
})
export class DesktopShellComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiUrlService);
  private readonly shellLayout = inject(ShellLayoutService);
  private readonly localConfig = inject(LocalConfigService);
  private readonly auth = inject(AuthRepository);
  readonly session = inject(AuthSessionService);
  private readonly router = inject(Router);
  readonly theme = inject(ThemeService);
  readonly userContext = inject(UserContextService);
  private readonly translate = inject(TranslateService);
  private readonly dailySessionRepository = inject(AgentDailySessionRepository);
  private readonly destroyRef = inject(DestroyRef);
  private readonly locationStore = inject(LocationStore);
  private readonly defaultLocation = inject(DefaultLocationService);
  private readonly enterpriseConfig = inject(EnterpriseConfigService);

  readonly collapsed = this.shellLayout.sidebarCollapsed;
  readonly deviceTier = this.shellLayout.deviceTier;
  readonly effectiveCollapsed = computed(
    () => this.deviceTier() !== 'tablet' && this.collapsed(),
  );
  readonly mobileNavOpen = this.shellLayout.mobileNavOpen;
  @ViewChild('contentArea') private readonly contentArea?: ElementRef<HTMLElement>;
  private contentObserver: ResizeObserver | null = null;
  readonly commandPaletteOpen = signal(false);
  readonly openMenu = signal<'actions' | 'notifications' | 'account' | null>(null);
  readonly tooltip = signal<{ text: string; top: number; offset: number; rtl: boolean } | null>(null);
  readonly notifications = signal<ShellNotificationItem[]>([]);
  readonly notificationsLoading = signal(false);
  readonly unreadNotificationsCount = computed(() =>
    this.notifications().filter((n) => !n.read).length,
  );
  readonly currentUrl = signal(this.router.url);
  readonly trackByIndex = (i: number) => i;
  readonly trackByWorkspace = (_i: number, ws: WorkspaceDefinition) => ws.id;
  readonly trackByWorkspaceItem = (_i: number, item: WorkspaceNavItem) => item.id;
  readonly config = this.localConfig.config;
  readonly user = this.session.user;
  readonly context = this.userContext.context;
  readonly currentRole = computed<SmpRole | null>(() => this.session.role() as SmpRole | null);

  readonly availableWorkspaces = computed(() => workspacesForRole(this.session.role()));
  readonly activeWorkspace = computed(() => resolveWorkspaceForUrl(this.currentUrl()));
  readonly saleRequiresSession = computed(
    () => this.session.role() === 'AGENT' && this.userContext.context().cash.status !== 'OUVERTE',
  );
  readonly saleShortcutRoute = computed(() =>
    this.saleRequiresSession() ? ['/app/pos-management/daily-session'] : ['/app/invoices/sale'],
  );
  readonly saleShortcutLabelKey = computed(() =>
    this.saleRequiresSession() ? 'workspaces.shell.open_session_cta' : 'workspaces.shell.quick_sale',
  );

  workspaceHome(ws: WorkspaceDefinition): string {
    return workspaceHomeRouteForRole(ws, this.session.role());
  }

  readonly activeWorkspaceItems = computed(() => {
    const ws = this.activeWorkspace();
    const role = this.session.role() as SmpRole | null;
    if (!ws || !role) return [];
    return ws.navItems.filter(
      (item) => item.roles.includes(role) && this.enterpriseConfig.hasModule(item.requiredModule),
    );
  });

  readonly activeWorkspaceItem = computed(() => {
    const path = this.currentPath();
    const items = this.activeWorkspaceItems();
    const matches = items.filter((item) => this.workspaceItemMatches(path, item));
    return matches.sort((a, b) => this.workspaceItemMatchScore(path, b) - this.workspaceItemMatchScore(path, a))[0] ?? null;
  });

  readonly roleClass = computed(() => `smp-role-${this.userContext.roleTone()}`);
  readonly persona = this.userContext.rolePersona;

  readonly locationContext = computed<{ state: 'ok' | 'unavailable'; code?: string; label?: string; type?: string }>(() => {
    const def = this.defaultLocation.location();
    if (!def?.code) return { state: 'unavailable' };
    const match = this.locationStore.activeLocations().find((l) => l.code === def.code);
    if (!match) return { state: 'unavailable' };
    return { state: 'ok', code: match.code, label: match.label, type: match.type };
  });

  ngOnInit(): void {
    this.shellLayout.syncViewport();
    this.locationStore.loadActive();
    this.enterpriseConfig.ensureLoaded();
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((event) => {
      this.currentUrl.set(event.urlAfterRedirects);
      this.closeMenus();
      this.closeMobileNav();
    });
    this.loadBusinessContext();
    this.loadNotifications();
  }

  ngAfterViewInit(): void {
    const el = this.contentArea?.nativeElement;
    if (!el) return;
    this.shellLayout.setWorkspaceWidth(el.getBoundingClientRect().width);
    if (typeof ResizeObserver !== 'undefined') {
      this.contentObserver = new ResizeObserver((entries) => {
        const w = entries[0]?.contentRect?.width;
        if (typeof w === 'number' && w > 0) {
          this.shellLayout.setWorkspaceWidth(w);
        }
      });
      this.contentObserver.observe(el);
    }
  }

  ngOnDestroy(): void {
    this.contentObserver?.disconnect();
    this.contentObserver = null;
  }

  activeTitle(): string {
    if (this.isHomeActive()) return 'workspaces.hub.title';
    return this.activeWorkspaceItem()?.labelKey ?? this.activeWorkspace()?.labelKey ?? 'shell.console';
  }

  isHomeActive(): boolean {
    const path = this.currentPath();
    return path === '/app' || path === '/app/' || path === '/app/home' || path.startsWith('/app/home/');
  }

  isWorkspaceItemActive(item: WorkspaceNavItem): boolean {
    const active = this.activeWorkspaceItem();
    return !!active && active.id === item.id;
  }

  shouldShowGroupHeader(index: number, item: WorkspaceNavItem): boolean {
    if (!item.groupKey) return false;
    if (index === 0) return true;
    const prev = this.activeWorkspaceItems()[index - 1];
    return !prev || prev.groupKey !== item.groupKey;
  }

  sessionValue(): string {
    if (this.session.role() === 'ADMIN') {
      return `${this.context().pendingApprovals} ${this.translate.instant(this.context().pendingApprovals > 1 ? 'shell.pending_items' : 'shell.pending_item')}`;
    }
    const cash = this.context().cash;
    if (cash.registerName) {
      return this.translate.instant('shell.session_register');
    }
    return this.translate.instant('shell.status_' + cash.status.toLowerCase());
  }

  toggleSidebar(): void {
    this.tooltip.set(null);
    this.shellLayout.toggleSidebar();
  }

  showTooltip(event: Event, key: string): void {
    if (!this.effectiveCollapsed() || !key || typeof window === 'undefined') {
      return;
    }
    this.setTooltipFromTarget(event.currentTarget as HTMLElement | null, this.translate.instant(key));
  }

  showRoleTooltip(event: Event): void {
    if (!this.effectiveCollapsed() || typeof window === 'undefined') {
      return;
    }
    const label = this.user()?.fullName || this.translate.instant(this.persona().focusKey) || (this.session.role() ?? 'AGENT');
    this.setTooltipFromTarget(event.currentTarget as HTMLElement | null, label);
  }

  private setTooltipFromTarget(target: HTMLElement | null, text: string): void {
    if (!target || !text) return;
    const rect = target.getBoundingClientRect();
    const isRtl = document.documentElement.dir === 'rtl';
    this.tooltip.set({
      text,
      top: Math.round(rect.top + rect.height / 2),
      offset: Math.round(isRtl ? window.innerWidth - rect.left + 10 : rect.right + 10),
      rtl: isRtl,
    });
  }

  hideTooltip(): void {
    if (this.tooltip() !== null) {
      this.tooltip.set(null);
    }
  }

  @HostListener('window:resize')
  handleWindowResize(): void {
    this.hideTooltip();
    this.shellLayout.syncViewport(window.innerWidth);
  }

  toggleMobileNav(): void {
    this.tooltip.set(null);
    this.shellLayout.setMobileNavOpen(!this.mobileNavOpen());
  }

  closeMobileNav(): void {
    this.shellLayout.setMobileNavOpen(false);
  }

  toggleMenu(menu: 'actions' | 'notifications' | 'account'): void {
    this.hideTooltip();
    const next = this.openMenu() === menu ? null : menu;
    this.openMenu.set(next);
    if (next === 'notifications') {
      this.loadNotifications();
    }
  }

  closeMenus(): void {
    this.openMenu.set(null);
    this.hideTooltip();
  }

  @HostListener('document:click')
  handleDocumentClick(): void {
    if (this.openMenu() !== null) {
      this.openMenu.set(null);
    }
  }

  @HostListener('document:keydown', ['$event'])
  handleKeyboardShortcut(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.closeMenus();
      this.commandPaletteOpen.update((v) => !v);
      return;
    }

    if (event.key === 'Escape') {
      if (this.openMenu() !== null) {
        this.closeMenus();
        event.preventDefault();
        return;
      }
      if (this.commandPaletteOpen()) {
        this.commandPaletteOpen.set(false);
        event.preventDefault();
        return;
      }
      if (this.mobileNavOpen()) {
        this.mobileNavOpen.set(false);
        event.preventDefault();
        return;
      }
      const closeButtons = Array.from(document.querySelectorAll<HTMLElement>(
        '.modal-overlay, .close-btn, [appConfirmModalClose], .cancel-btn'
      ));
      for (const btn of closeButtons) {
        if (isVisible(btn)) {
          btn.click();
          event.preventDefault();
          break;
        }
      }
      return;
    }

    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      const form = document.querySelector<HTMLFormElement>('form:not([hidden])');
      if (form) {
        form.requestSubmit();
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'F2') {
      const searchInput = document.querySelector<HTMLInputElement>(
        'input[type="text"][placeholder*="cherche" i], ' +
        'input[type="text"][placeholder*="search" i], ' +
        'input[placeholder*="بحث" i], ' +
        '.product-search input, ' +
        '.search-input input'
      );
      if (searchInput) {
        searchInput.focus();
        searchInput.select();
        event.preventDefault();
      }
      return;
    }

    if (event.key === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && isNotInInput(event)) {
      void this.router.navigate(this.saleShortcutRoute());
      event.preventDefault();
      return;
    }
  }

  logout(): void {
    this.auth.logout();
    void this.router.navigate(['/login']);
  }

  private loadBusinessContext(): void {
    if (this.session.role() === 'AGENT') {
      this.dailySessionRepository
        .getCurrentSession()
        .pipe(takeUntilDestroyed(this.destroyRef), catchError(() => of(null)))
        .subscribe((dailySession) => {
          this.userContext.updateContext({
            cash: dailySession
              ? { status: 'OUVERTE', sessionId: dailySession.id, registerName: 'shell.session_register', openedAt: dailySession.openedAt ?? undefined }
              : { status: 'AUCUNE' },
            dailySales: dailySession?.salesInvoiceCount ?? 0,
            dailyPayments: dailySession?.paymentCount ?? 0,
          });
        });
      return;
    }

    if (this.session.role() === 'ADMIN') {
      this.userContext.updateContext({ pendingApprovals: 0 });
    }
  }

  private loadNotifications(): void {
    this.notificationsLoading.set(true);
    this.http
      .get<ShellNotificationItem[] | { content?: ShellNotificationItem[] }>(this.api.url('/notifications'))
      .pipe(catchError(() => of([] as ShellNotificationItem[])), takeUntilDestroyed(this.destroyRef))
      .subscribe((payload) => {
        const list = Array.isArray(payload) ? payload : (Array.isArray(payload?.content) ? payload.content : []);
        this.notifications.set(list);
        this.notificationsLoading.set(false);
      });
  }

  private currentPath(): string {
    return this.currentUrl().split(/[?#]/)[0] || '/';
  }

  private workspaceItemMatches(path: string, item: WorkspaceNavItem): boolean {
    if (path === item.route) return true;
    if (!item.exact && path.startsWith(`${item.route}/`)) return true;
    if (item.matchPrefixes?.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return true;
    return false;
  }

  private workspaceItemMatchScore(path: string, item: WorkspaceNavItem): number {
    if (path === item.route) return 10000 + item.route.length;
    let best = 0;
    if (!item.exact && path.startsWith(`${item.route}/`)) best = Math.max(best, item.route.length);
    for (const prefix of item.matchPrefixes ?? []) {
      if (path === prefix || path.startsWith(`${prefix}/`)) {
        best = Math.max(best, prefix.length);
      }
    }
    return best;
  }
}

function isVisible(el: HTMLElement): boolean {
  return el.offsetParent !== null && getComputedStyle(el).display !== 'none';
}

function isNotInInput(event: KeyboardEvent): boolean {
  const tag = (event.target as HTMLElement)?.tagName;
  return tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT';
}
