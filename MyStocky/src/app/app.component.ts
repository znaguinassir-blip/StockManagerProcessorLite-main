import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal, Renderer2, OnInit, NgZone, Injector } from '@angular/core';
import { RouterOutlet, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { IonApp } from '@ionic/angular/standalone';
import { firstValueFrom } from 'rxjs';
import { SplashScreenComponent } from './shared/ui/splash-screen.component';
import { TranslationService } from './core/services/translation.service';
import { ThemeService } from './core/services/theme.service';
import { BackendHealthService } from './core/services/backend-health.service';
import { StartupDiagnosticService } from './core/services/startup-diagnostic.service';
import { DefaultLocationService } from './core/services/default-location.service';
import { LocationStore } from './features/stock/stores/location.store';

@Component({
  selector: 'app-root',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommonModule, IonApp, RouterOutlet, SplashScreenComponent],
  template: `
    <ion-app>
      <app-splash-screen
        *ngIf="showSplashScreen()"
        [diagnostics]="diagnostics()"
        [endpoint]="apiEndpoint()"
        [latencyMs]="lastLatencyMs()"
        [previewMode]="isPreviewMode()"
        (retry)="retryBackend()"
        (quit)="quitApp()"
      />
      <app-splash-screen *ngIf="showOutroScreen()" mode="outro" />
      <router-outlet />
    </ion-app>
  `,
})
export class AppComponent implements OnInit {
  readonly trackByIndex = (i: number) => i;
  private readonly router = inject(Router);
  private readonly translationService = inject(TranslationService);
  private readonly themeService = inject(ThemeService);
  private readonly renderer = inject(Renderer2);
  private readonly destroyRef = inject(DestroyRef);
  private readonly backendHealth = inject(BackendHealthService);
  private readonly ngZone = inject(NgZone);
  private readonly startupDiagnostic = inject(StartupDiagnosticService);
  private readonly injector = inject(Injector);

  readonly showSplashScreen = signal(true);
  readonly showOutroScreen = signal(false);
  readonly diagnostics = this.startupDiagnostic.steps;
  readonly apiEndpoint = signal('/api/setup/status');
  readonly lastLatencyMs = signal<number | null>(null);
  readonly isPreviewMode = this.backendHealth.previewMode;

  private splashClosing = false;
  private autoRetryCount = 0;
  private readonly MAX_AUTO_RETRIES = 2;

  ngOnInit(): void {
    // Ensure theme is applied immediately before first paint of splash
    void this.themeService.effectiveTheme();
    this.setDocumentDirection();
    this.initializeApp();
    this.listenForAppClosing();
  }

  private setDocumentDirection(): void {
    const currentLang = this.translationService.getCurrentLanguage();
    this.renderer.setAttribute(document.documentElement, 'dir', currentLang === 'ar' ? 'rtl' : 'ltr');
    this.renderer.setAttribute(document.documentElement, 'lang', currentLang);
  }

  private initializeApp(): void {
    const isElectron = !!(window as any).electronAPI;

    if (isElectron) {
      this.startupDiagnostic.define([
        { key: 'INIT', label: 'splash.step_init', state: 'WAITING' },
        { key: 'JRE', label: 'splash.step_jre', state: 'WAITING' },
        { key: 'BACKEND', label: 'splash.step_backend', state: 'WAITING' },
        { key: 'DATABASE', label: 'splash.step_database', state: 'WAITING' },
      ]);
      this.startElectronStartup();
    } else {
      this.startupDiagnostic.define([
        { key: 'INIT', label: 'splash.step_init', state: 'WAITING' },
        { key: 'I18N', label: 'splash.step_i18n', state: 'WAITING' },
        { key: 'BACKEND', label: 'splash.step_backend', state: 'WAITING' },
        { key: 'CONFIG', label: 'splash.step_config', state: 'WAITING' },
      ]);
      void this.runBrowserStartup();
    }
  }

  private async runBrowserStartup(): Promise<void> {
    this.splashClosing = false;

    // 1. Verify preferences & local storage availability
    this.startupDiagnostic.update('INIT', 'CHECKING');
    try {
      const probeKey = '__smp_probe__';
      localStorage.setItem(probeKey, '1');
      localStorage.removeItem(probeKey);
      this.startupDiagnostic.update('INIT', 'OK');
    } catch {
      this.startupDiagnostic.update('INIT', 'FAILED', 'splash.backend_failed', 'Storage unavailable');
      return;
    }

    // 2. Load active translation bundle
    this.startupDiagnostic.update('I18N', 'CHECKING');
    const i18nLoaded = await this.translationService.ensureLoaded();
    this.setDocumentDirection();
    if (!i18nLoaded) {
      this.startupDiagnostic.update('I18N', 'FAILED', 'splash.backend_failed', 'i18n bundle failed to load');
      return;
    }
    this.startupDiagnostic.update('I18N', 'OK');

    // 3. Check real backend availability
    this.startupDiagnostic.update('BACKEND', 'CHECKING');
    const status = await firstValueFrom(this.backendHealth.checkCurrent());
    this.apiEndpoint.set(`${status.apiBaseUrl}/setup/status`);
    this.lastLatencyMs.set(status.latencyMs ?? null);

    if (status.state === 'FAILED') {
      this.startupDiagnostic.update('BACKEND', 'FAILED', 'splash.backend_unreachable', status.message);
      return;
    }
    this.startupDiagnostic.update('BACKEND', 'OK');

    // 4. Verify enterprise setup configuration
    this.startupDiagnostic.update('CONFIG', 'CHECKING');
    if (status.setupRequired === undefined && status.completed === undefined) {
      this.startupDiagnostic.update('CONFIG', 'FAILED', 'splash.backend_failed', 'Missing setup state');
      return;
    }
    this.startupDiagnostic.update('CONFIG', 'OK');
    this.markBackendReady(true);
  }

  private startElectronStartup(): void {
    const api = (window as any).electronAPI;
    this.startupDiagnostic.update('INIT', 'OK');
    this.startupDiagnostic.update('JRE', 'CHECKING');

    if (api?.getStartupState) {
      void api.getStartupState().then((state: { phase: string; backendReady: boolean }) => {
        if (state.phase === 'BACKEND_READY' || state.backendReady) {
          this.startupDiagnostic.update('JRE', 'OK');
          this.startupDiagnostic.update('BACKEND', 'OK');
          this.startupDiagnostic.update('DATABASE', 'OK');
          this.backendHealth.updatePhase('BACKEND_READY');
          this.markBackendReady(true);
        } else if (state.phase === 'BACKEND_FAILED') {
          this.startupDiagnostic.update('JRE', 'OK');
          this.startupDiagnostic.update('BACKEND', 'FAILED', 'splash.backend_failed');
          this.backendHealth.updatePhase('BACKEND_FAILED');
        } else if (state.phase === 'STARTING_BACKEND') {
          this.startupDiagnostic.update('JRE', 'OK');
          this.startupDiagnostic.update('BACKEND', 'CHECKING');
        }
      });
    }

    if (api?.onStartupPhase) {
      api.onStartupPhase((phase: string) => {
        this.ngZone.run(() => {
          this.backendHealth.updatePhase(phase);
          if (phase === 'STARTING_BACKEND') {
            this.startupDiagnostic.update('JRE', 'OK');
            this.startupDiagnostic.update('BACKEND', 'CHECKING');
          } else if (phase === 'BACKEND_READY') {
            this.startupDiagnostic.update('BACKEND', 'OK');
            this.startupDiagnostic.update('DATABASE', 'OK');
            this.markBackendReady(true);
          } else if (phase === 'BACKEND_FAILED') {
            this.startupDiagnostic.update('BACKEND', 'FAILED', 'splash.backend_failed');
            if (this.autoRetryCount < this.MAX_AUTO_RETRIES) {
              setTimeout(() => this.retryBackend(), 2000);
            }
          }
        });
      });
    }
  }

  private listenForAppClosing(): void {
    const electronAPI = (window as any).electronAPI;
    if (electronAPI?.onAppClosing) {
      electronAPI.onAppClosing(() => {
        this.ngZone.run(() => {
          this.showSplashScreen.set(false);
          this.showOutroScreen.set(true);
        });
      });
    }
  }

  retryBackend(): void {
    this.autoRetryCount++;
    const api = (window as any).electronAPI;
    this.splashClosing = false;

    if (api?.restartBackend) {
      this.backendHealth.updatePhase('STARTING_BACKEND');
      const msg = this.autoRetryCount <= this.MAX_AUTO_RETRIES
        ? 'splash.backend_retrying'
        : 'splash.backend_failed';
      this.startupDiagnostic.update('BACKEND', 'CHECKING', msg);
      void api.restartBackend().then((result: { ok: boolean }) => {
        if (!result?.ok) {
          this.startupDiagnostic.update('BACKEND', 'FAILED', 'splash.backend_failed');
        }
      }).catch(() => {
        this.startupDiagnostic.update('BACKEND', 'FAILED', 'splash.backend_failed');
      });
      return;
    }

    void this.runBrowserStartup();
  }

  quitApp(): void {
    const api = (window as any).electronAPI;
    if (api?.restartApp) {
      api.restartApp();
    } else {
      window.close();
    }
  }

  private markBackendReady(force = false): void {
    if (!force && !this.backendHealth.isConnected()) return;

    try {
      const httpClient = this.injector.get(HttpClient, null as HttpClient | null);
      if (httpClient) {
        const defaultLocService = this.injector.get(DefaultLocationService, null as DefaultLocationService | null);
        if (defaultLocService) { void defaultLocService; }
        const locStore = this.injector.get(LocationStore, null as LocationStore | null);
        if (locStore) { locStore.loadActive(); }
      }
    } catch (e) {
      console.warn('Location bootstrap failed during startup', e);
    }

    setTimeout(() => this.closeSplash(), 260);
  }

  private closeSplash(): void {
    if (this.splashClosing) return;
    this.splashClosing = true;
    this.ngZone.run(() => {
      this.startupDiagnostic.complete();
      this.showSplashScreen.set(false);
      void (window as any).electronAPI?.markUiReady?.();
    });
  }
}
