import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  beforeEach(() => {
    localStorage.removeItem('social_media_theme');
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();
  });

  it('should toggle between light and dark themes and persist selection', () => {
    const service = TestBed.inject(ThemeService);
    const initial = service.theme();

    service.toggleTheme();
    const toggled = service.theme();
    expect(toggled).not.toBe(initial);
    expect(localStorage.getItem('social_media_theme')).toBe(toggled);
    expect(document.documentElement.getAttribute('data-theme')).toBe(toggled);
  });

  it('should restore persisted theme from localStorage', () => {
    localStorage.setItem('social_media_theme', 'dark');
    const service = TestBed.inject(ThemeService);

    expect(service.theme()).toBe('dark');
    expect(service.isDark()).toBe(true);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });
});
