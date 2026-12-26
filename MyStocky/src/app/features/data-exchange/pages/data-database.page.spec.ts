import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { DataDatabasePage } from './data-database.page';
import { BackupRecord, WorkspaceHubService } from '../../../core/services/workspace-hub.service';

const MOCK_BACKUP: BackupRecord = {
  id: 'bkp-001',
  label: 'Avant clôture mensuelle',
  createdAt: '2026-12-01T10:00:00.000Z',
  type: 'FULL_SNAPSHOT',
  sizeBytes: 2048,
  counts: { products: 12, categories: 3, customers: 5, suppliers: 2, invoices: 8 },
};

describe('DataDatabasePage (Sauvegarde & restauration)', () => {
  let hubSpy: jasmine.SpyObj<WorkspaceHubService>;

  beforeEach(async () => {
    hubSpy = jasmine.createSpyObj<WorkspaceHubService>('WorkspaceHubService', [
      'listBackups',
      'listExchangeHistory',
      'createBackup',
      'restoreBackup',
      'backupDownloadUrl',
    ]);
    hubSpy.listBackups.and.returnValue(of([]));
    hubSpy.listExchangeHistory.and.returnValue(of([]));
    hubSpy.backupDownloadUrl.and.callFake((id: string) => `/api/admin/backups/${id}/download`);

    await TestBed.configureTestingModule({
      imports: [DataDatabasePage, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        { provide: WorkspaceHubService, useValue: hubSpy },
      ],
    }).compileComponents();
  });

  it('loads empty state cleanly when server returns no backups or history', () => {
    const fixture = TestBed.createComponent(DataDatabasePage);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;

    expect(cmp.loading()).toBeFalse();
    expect(cmp.backups()).toEqual([]);
    expect(cmp.history()).toEqual([]);
    expect(cmp.backupsLoadError()).toBeFalse();
    expect(cmp.backendUnavailable501()).toBeFalse();
  });

  it('surfaces load errors instead of silently faking empty state', () => {
    hubSpy.listBackups.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));
    hubSpy.listExchangeHistory.and.returnValue(throwError(() => new HttpErrorResponse({ status: 500 })));

    const fixture = TestBed.createComponent(DataDatabasePage);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;

    expect(cmp.backupsLoadError()).toBeTrue();
    expect(cmp.historyLoadError()).toBeTrue();
  });

  it('marks backend unavailable and never fakes success on HTTP 501 createBackup', () => {
    hubSpy.createBackup.and.returnValue(throwError(() => new HttpErrorResponse({ status: 501 })));

    const fixture = TestBed.createComponent(DataDatabasePage);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;

    cmp.backupLabel = 'Test';
    cmp.createBackup();

    expect(cmp.busy()).toBeFalse();
    expect(cmp.backendUnavailable501()).toBeTrue();
    expect(cmp.feedback()?.tone).toBe('warning');
    expect(cmp.backups()).toEqual([]);
  });

  it('filters backups and blocks restore until acknowledgment checkbox is checked', () => {
    hubSpy.listBackups.and.returnValue(of([MOCK_BACKUP]));

    const fixture = TestBed.createComponent(DataDatabasePage);
    fixture.detectChanges();
    const cmp = fixture.componentInstance;

    expect(cmp.filteredBackups().length).toBe(1);
    cmp.backupSearch.set('introuvable');
    expect(cmp.filteredBackups().length).toBe(0);
    cmp.resetBackupFilters();
    expect(cmp.filteredBackups().length).toBe(1);

    cmp.openRestoreModal(MOCK_BACKUP);
    expect(cmp.pendingRestore()?.id).toBe('bkp-001');
    expect(cmp.restoreAcknowledged()).toBeFalse();

    cmp.confirmRestore(MOCK_BACKUP);
    expect(hubSpy.restoreBackup).not.toHaveBeenCalled();

    hubSpy.restoreBackup.and.returnValue(throwError(() => new HttpErrorResponse({ status: 501 })));
    cmp.restoreAcknowledged.set(true);
    cmp.confirmRestore(MOCK_BACKUP);

    expect(hubSpy.restoreBackup).toHaveBeenCalledOnceWith('bkp-001');
    expect(cmp.backendUnavailable501()).toBeTrue();
    expect(cmp.feedback()?.tone).toBe('warning');
  });
});
