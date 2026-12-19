import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.removeItem('social_media_theme');
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    }).compileComponents();
  });

  it('should create the application shell', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
    expect(app.appTitle).toBe('Social Media AI');
  });

  it('should render primary navigation, operational section, and mobile navigation', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;

    const primaryNav = compiled.querySelector('aside.left-rail nav.rail-nav:not(.secondary)');
    const opsNav = compiled.querySelector('aside.left-rail nav[aria-label="Operational navigation"]');
    const mobileNav = compiled.querySelector('nav.mobile-nav');

    expect(primaryNav?.textContent).toContain('News Feed');
    expect(primaryNav?.textContent).toContain('Search');
    expect(primaryNav?.textContent).not.toContain('Platform Status');
    expect(opsNav?.textContent).toContain('Platform Status');
    expect(opsNav?.textContent).toContain('Architecture');
    expect(mobileNav?.textContent).toContain('Feed');
    expect(mobileNav?.textContent).toContain('Search');
  });

  it('should toggle theme when theme button is clicked', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const button = compiled.querySelector('.theme-toggle') as HTMLButtonElement;

    const initialTheme = fixture.componentInstance.themeService.theme();
    button.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.themeService.theme()).not.toBe(initialTheme);
  });
});
