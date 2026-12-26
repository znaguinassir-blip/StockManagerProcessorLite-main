import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal, computed } from '@angular/core';
import { Observable, catchError, map, of } from 'rxjs';
import { LocalServerConfig, SetupStatusResponse } from '../models/smp.types';
import { LocalConfigService } from './local-config.service';

export type BackendHealthState = 'UNKNOWN' | 'INITIALIZING' | 'READY' | 'FAILED';

export interface BackendHealthStatus {
  state: BackendHealthState | string;
  apiBaseUrl: string;
  latencyMs?: number;
  setupRequired?: boolean;
  completed?: boolean;
  adminExists?: boolean;
  companyName?: string;
  previewMode?: boolean;
  message: string;
}

@Injectable({ providedIn: 'root' })
export class BackendHealthService {
  private readonly http = inject(HttpClient);
  private readonly localConfig = inject(LocalConfigService);

  private readonly stateSignal = signal<BackendHealthState>('UNKNOWN');

  readonly state = this.stateSignal.asReadonly();
  readonly isConnected = computed(() => this.stateSignal() === 'READY');
  readonly isOffline = computed(() => this.stateSignal() === 'FAILED');
  readonly isInitializing = computed(() => this.stateSignal() === 'INITIALIZING');
  readonly apiBaseUrl = this.localConfig.apiBaseUrl;

  // Legacy full status — updated only by explicit check() (startup & test connection in settings)
  private readonly statusSignal = signal<BackendHealthStatus>({
    state: 'UNKNOWN',
    apiBaseUrl: this.localConfig.apiBaseUrl(),
    message: 'Backend diagnosis not started.',
  });
  readonly status = this.statusSignal.asReadonly();
  readonly companyName = computed(() => this.statusSignal().companyName || '');
  readonly previewMode = computed(() => this.statusSignal().previewMode === true);
  readonly setupRequired = computed(() => {
    const s = this.statusSignal();
    if (s.state === 'UNKNOWN' || s.state === 'FAILED') return null;
    return Boolean(s.setupRequired || s.completed === false);
  });

  updatePhase(phase: string): void {
    switch (phase) {
      case 'BACKEND_READY':
        this.stateSignal.set('READY');
        break;
      case 'BACKEND_FAILED':
        this.stateSignal.set('FAILED');
        break;
      case 'STARTING_BACKEND':
      case 'BOOTING':
        this.stateSignal.set('INITIALIZING');
        break;
    }
  }

  check(server?: LocalServerConfig): Observable<BackendHealthStatus> {
    const apiBaseUrl = this.toApiBaseUrl(server);
    const startedAt = performance.now();

    return this.http.get<SetupStatusResponse>(`${apiBaseUrl}/setup/status`).pipe(
      map((response) => {
        const ready = response.state === 'READY' || response.setupRequired === true;
        this.stateSignal.set(ready ? 'READY' : 'INITIALIZING');
        const companyName = response.companyName?.trim() || undefined;
        if (companyName) {
          try { localStorage.setItem('smp.welcome.company', companyName); } catch { /* ignore */ }
        }
        if (response.completed && !response.setupRequired && !this.localConfig.hasConfig()) {
          this.localConfig.markSetupCompleted({
            country: response.country ?? response.fiscalCountry ?? 'TN',
            currency: response.currency,
            language: 'fr',
            vatRate: typeof response.defaultTaxRate === 'number' ? response.defaultTaxRate : undefined,
          });
        }
        const status: BackendHealthStatus = {
          state: response.state ?? 'READY',
          apiBaseUrl,
          latencyMs: Math.round(performance.now() - startedAt),
          setupRequired: response.setupRequired,
          completed: response.completed,
          adminExists: response.adminExists,
          companyName,
          previewMode: response.previewMode === true,
          message: response.setupRequired
            ? 'Backend reachable, initial setup required.'
            : 'Backend reachable and already configured.',
        };
        this.statusSignal.set(status);
        return status;
      }),
      catchError(() => {
        this.stateSignal.set('FAILED');
        const status: BackendHealthStatus = {
          state: 'FAILED',
          apiBaseUrl,
          latencyMs: Math.round(performance.now() - startedAt),
          message: 'Backend unreachable. Check server status and network configuration.',
        };
        this.statusSignal.set(status);
        return of(status);
      }),
    );
  }

  checkCurrent(): Observable<BackendHealthStatus> {
    return this.check(this.localConfig.config()?.server);
  }

  private toApiBaseUrl(server?: LocalServerConfig): string {
    if (!server || server.host === 'relative' || server.port === 0) {
      return this.localConfig.apiBaseUrl();
    }
    const protocol = server.secure ? 'https' : 'http';
    return `${protocol}://${server.host || 'localhost'}:${Number(server.port || 8080)}/api`;
  }
}
