import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { ADMIN_NAV } from './navigation.config';
import { ADMIN_ROUTES } from '../../features/admin/admin.routes';

@Component({ standalone: true, template: '' })
class DashboardStubComponent {}

@Component({ standalone: true, template: '' })
class BackupsStubComponent {}

describe('retired admin page navigation', () => {
  it('keeps Backup and Explain out of the user navigation', () => {
    const childRoutes = ADMIN_NAV.flatMap((item) => item.children ?? []).map((item) => item.route);

    expect(childRoutes).not.toContain('/app/admin/backup');
    expect(childRoutes).not.toContain('/app/admin/explain');
  });

  it('redirects old Backup URL to Sauvegarde & restauration and Explain URL to the dashboard', () => {
    const backupRoute = ADMIN_ROUTES.find((candidate) => candidate.path === 'backup');
    expect(backupRoute?.redirectTo).toBe('/app/data-exchange/backups');
    expect(backupRoute?.loadComponent).toBeUndefined();

    const explainRoute = ADMIN_ROUTES.find((candidate) => candidate.path === 'explain');
    expect(explainRoute?.redirectTo).toBe('/app/dashboard');
    expect(explainRoute?.loadComponent).toBeUndefined();
  });

  it('resolves both old URLs through the router to their canonical targets', async () => {
    const routes: Routes = [
      {
        path: 'app',
        children: [
          { path: 'admin', children: ADMIN_ROUTES },
          { path: 'dashboard', component: DashboardStubComponent },
          { path: 'data-exchange/backups', component: BackupsStubComponent },
        ],
      },
    ];
    TestBed.configureTestingModule({ imports: [RouterTestingModule.withRoutes(routes)] });
    const router = TestBed.inject(Router);

    await router.navigateByUrl('/app/admin/backup');
    expect(router.url).toBe('/app/data-exchange/backups');
    await router.navigateByUrl('/app/admin/explain');
    expect(router.url).toBe('/app/dashboard');

    TestBed.resetTestingModule();
  });
});
