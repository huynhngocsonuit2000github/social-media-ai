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
    expect(document.documentElement.style.colorScheme).toBe('dark');
  });

  it('should ignore invalid stored values and safely handle storage errors', () => {
    localStorage.setItem('social_media_theme', 'sepia');
    const service = TestBed.inject(ThemeService);
    expect(service.theme() === 'light' || service.theme() === 'dark').toBe(true);

    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    expect(() => service.setTheme('dark')).not.toThrow();
    expect(service.theme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    setSpy.mockRestore();
  });
});
