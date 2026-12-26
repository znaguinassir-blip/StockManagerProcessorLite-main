import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { EMPTY, of } from 'rxjs';
import { SmpPaginationComponent } from './smp-pagination.component';

describe('SmpPaginationComponent', () => {
  let fixture: ComponentFixture<SmpPaginationComponent>;
  let component: SmpPaginationComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SmpPaginationComponent],
      providers: [{
        provide: TranslateService,
        useValue: {
          currentLang: 'fr',
          onLangChange: EMPTY,
          onTranslationChange: EMPTY,
          onFallbackLangChange: EMPTY,
          get: (key: string) => of(key),
          instant: (key: string) => key,
          getParsedResult: (key: string) => key,
        },
      }],
    }).compileComponents();

    fixture = TestBed.createComponent(SmpPaginationComponent);
    component = fixture.componentInstance;
    component.totalPages = 3;
    component.totalElements = 51;
    fixture.detectChanges();
  });

  afterEach(() => fixture.destroy());

  it('keeps page navigation and prevents moving beyond the first or last page', () => {
    const pageChanges: number[] = [];
    component.pageChange.subscribe(page => pageChanges.push(page));
    const buttons = fixture.nativeElement.querySelectorAll('.smp-pag-btn') as NodeListOf<HTMLButtonElement>;

    expect(buttons.length).toBe(2);
    expect(buttons[0].disabled).toBeTrue();
    expect(buttons[1].disabled).toBeFalse();
    buttons[1].click();
    expect(pageChanges).toEqual([1]);

    component.page = 2;
    fixture.detectChanges();
    const lastPageButtons = fixture.nativeElement.querySelectorAll('.smp-pag-btn') as NodeListOf<HTMLButtonElement>;
    expect(lastPageButtons[0].disabled).toBeFalse();
    expect(lastPageButtons[1].disabled).toBeTrue();
  });

  it('renders first/last buttons, numbered pages, ellipsis for large page counts, and range summary', () => {
    component.totalPages = 25;
    component.totalElements = 248;
    component.pageSize = 10;
    component.page = 12;
    fixture.detectChanges();

    const edgeButtons = fixture.nativeElement.querySelectorAll('.smp-pag-edge') as NodeListOf<HTMLButtonElement>;
    const ellipses = fixture.nativeElement.querySelectorAll('.smp-pag-ellipsis');
    const activePage = fixture.nativeElement.querySelector('.smp-pag-num.is-active') as HTMLButtonElement;
    const prevBtn = fixture.nativeElement.querySelector('.smp-pag-btn') as HTMLButtonElement;

    expect(edgeButtons.length).toBe(2);
    expect(ellipses.length).toBe(2);
    expect(activePage.textContent?.trim()).toBe('13');
    expect(activePage.getAttribute('aria-current')).toBe('page');
    expect(prevBtn.getAttribute('aria-label')).toBe('shared.data_table_prev');
    expect(fixture.nativeElement.querySelector('.smp-pag-range').textContent).toContain('shared.data_table_range');
  });

  it('emits pageSizeChange when rows-per-page changes and guards interactions while loading', () => {
    const sizes: number[] = [];
    component.pageSizeChange.subscribe(size => sizes.push(size));
    component.showPageSize = true;
    fixture.detectChanges();

    const select = fixture.nativeElement.querySelector('.smp-pag-select') as HTMLSelectElement;
    expect(select).not.toBeNull();
    select.value = '50';
    select.dispatchEvent(new Event('change'));
    expect(sizes).toEqual([50]);

    component.loading = true;
    fixture.detectChanges();
    const nextBtn = fixture.nativeElement.querySelectorAll('.smp-pag-btn')[1] as HTMLButtonElement;
    expect(nextBtn.disabled).toBeTrue();
  });

  it('hides pagination when there are no results and single page by default', () => {
    component.totalPages = 0;
    component.totalElements = 0;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.smp-pag-root')).toBeNull();

    component.totalPages = 1;
    component.totalElements = 5;
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.smp-pag-root')).toBeNull();
  });
});
