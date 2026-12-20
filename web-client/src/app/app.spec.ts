import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { App } from './app';
import { UserProfile } from './core/models/auth.models';
import { AuthService } from './core/services/auth.service';
import { NotificationService } from './core/services/notification.service';

describe('App', () => {
  const signedInUser: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    username: 'alice',
    email: 'alice@example.com',
    displayName: 'Alice Johnson',
    avatarUrl: null,
    coverUrl: null,
    bio: 'Engineer',
    createdAtUtc: '2026-01-01T00:00:00Z',
    updatedAtUtc: '2026-01-01T00:00:00Z'
  };

  function setup(authenticated = false) {
    localStorage.removeItem('social_media_theme');
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();

    const authStub = {
      isAuthenticated: signal(authenticated),
      currentUser: signal<UserProfile | null>(authenticated ? signedInUser : null),
      logout: vi.fn()
    };

    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authStub }
      ]
    });

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    return { fixture, authStub, navigateSpy };
  }

  it('should create the application shell', () => {
    const { fixture } = setup(false);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
    expect(app.appTitle).toBe('Social Media');
  });

  it('should render primary navigation, operational section, and mobile navigation for guests', () => {
    const { fixture } = setup(false);
    const compiled = fixture.nativeElement as HTMLElement;

    const primaryNav = compiled.querySelector('aside.left-rail nav.rail-nav');
    const opsNav = compiled.querySelector('aside.left-rail footer[aria-label="Operational navigation"]');
    const mobileNav = compiled.querySelector('nav.mobile-nav');
    const rightRail = compiled.querySelector('aside.right-rail');

    expect(primaryNav?.textContent).toContain('Feed');
    expect(primaryNav?.textContent).toContain('Search');
    expect(primaryNav?.textContent).toContain('Sign in');
    expect(primaryNav?.textContent).not.toContain('Platform status');
    expect(opsNav?.textContent).toContain('Platform status');
    expect(opsNav?.textContent).toContain('Architecture');
    expect(mobileNav?.getAttribute('role')).toBe('navigation');
    expect(mobileNav?.getAttribute('aria-label')).toBe('Mobile navigation');
    expect(mobileNav?.textContent).toContain('Feed');
    expect(mobileNav?.textContent).toContain('Search');
    expect(compiled.querySelector('.top-search input')?.getAttribute('aria-label')).toBe('Search people and posts');
    expect(rightRail?.textContent).toContain('Join the conversation');
  });

  it('should render single primary navigation, left/right rails, and mobile nav including Friends', () => {
    const { fixture, authStub, navigateSpy } = setup(true);
    const compiled = fixture.nativeElement as HTMLElement;

    const topTabs = compiled.querySelector('nav.top-tabs');
    const primaryNav = compiled.querySelector('aside.left-rail nav.rail-nav');
    const mobileNav = compiled.querySelector('nav.mobile-nav');
    const rightRail = compiled.querySelector('aside.right-rail');

    expect(topTabs).toBeNull();
    expect(primaryNav?.textContent).toContain('Friends');
    expect(primaryNav?.textContent).toContain('Activity');
    expect(primaryNav?.textContent).toContain('Profile');
    expect(mobileNav?.textContent).toContain('Friends');
    expect(mobileNav?.textContent).toContain('Activity');
    expect(mobileNav?.textContent).toContain('Profile');
    expect(rightRail?.textContent).toContain('Your connections');
    expect(rightRail?.textContent).toContain('Recent activity');
    expect(compiled.querySelector('.left .me')?.textContent).toContain('Alice Johnson');
    expect(compiled.querySelector('.left .me')?.textContent).toContain('@alice');

    const logoutBtn = compiled.querySelector('.top-logout-btn') as HTMLButtonElement;
    logoutBtn.click();
    expect(authStub.logout).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith(['/login']);
  });

  it('should navigate to search with query params on quick search submit', () => {
    const { fixture, navigateSpy } = setup(false);
    fixture.componentInstance.searchQuery = '  angular  ';
    fixture.componentInstance.submitQuickSearch();

    expect(navigateSpy).toHaveBeenCalledWith(['/search'], {
      queryParams: { q: 'angular', page: 1 }
    });
  });

  it('should toggle theme when theme button is clicked and update aria-pressed', () => {
    const { fixture } = setup(false);
    const compiled = fixture.nativeElement as HTMLElement;
    const button = compiled.querySelector('.theme-toggle') as HTMLButtonElement;

    const initialTheme = fixture.componentInstance.themeService.theme();
    button.click();
    fixture.detectChanges();

    const nextTheme = fixture.componentInstance.themeService.theme();
    expect(nextTheme).not.toBe(initialTheme);
    expect(document.documentElement.getAttribute('data-theme')).toBe(nextTheme);
    expect(button.getAttribute('aria-pressed')).toBe(String(nextTheme === 'dark'));
  });

  it('should render skip link, original S brand mark, and left-rail theme toggle', () => {
    const { fixture } = setup(false);
    const compiled = fixture.nativeElement as HTMLElement;

    const skipLink = compiled.querySelector('a.skip-link') as HTMLAnchorElement | null;
    expect(skipLink).not.toBeNull();
    expect(skipLink?.getAttribute('href')).toBe('#content');
    expect(compiled.querySelector('.brand .mark')?.textContent?.trim()).toBe('S');

    const railThemeBtn = compiled.querySelector('.rail-theme-btn') as HTMLButtonElement | null;
    expect(railThemeBtn).not.toBeNull();
    const initialDark = fixture.componentInstance.themeService.isDark();
    railThemeBtn?.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.themeService.isDark()).toBe(!initialDark);
    expect(railThemeBtn?.getAttribute('aria-pressed')).toBe(String(!initialDark));
  });

  it('should detect auth routes and toggle auth-layout class on shell', () => {
    const { fixture } = setup(false);
    const compiled = fixture.nativeElement as HTMLElement;
    const shell = compiled.querySelector('.shell') as HTMLElement;

    expect(fixture.componentInstance.isAuthRoute()).toBe(false);
    expect(shell.classList.contains('auth-layout')).toBe(false);

    fixture.componentInstance.currentUrl.set('/login?reason=session-expired');
    fixture.detectChanges();
    expect(fixture.componentInstance.isAuthRoute()).toBe(true);
    expect(shell.classList.contains('auth-layout')).toBe(true);

    fixture.componentInstance.currentUrl.set('/registration');
    fixture.detectChanges();
    expect(fixture.componentInstance.isAuthRoute()).toBe(true);
  });

  it('should track total unread notification count from backend even when unread items are outside the rail slice', () => {
    localStorage.removeItem('social_media_theme');
    document.documentElement.removeAttribute('data-theme');
    TestBed.resetTestingModule();

    const changed$ = new Subject<void>();
    const notifications = [
      {
        id: 'n1',
        recipientUserId: signedInUser.id,
        actorUserId: 'u2',
        actorUsername: 'bob',
        actorDisplayName: 'Bob',
        postId: 'p1',
        commentId: 'c1',
        type: 'comment',
        message: 'Bob commented on your post.',
        isRead: true,
        createdAtUtc: '2026-01-03T00:00:00Z'
      },
      {
        id: 'n2',
        recipientUserId: signedInUser.id,
        actorUserId: 'u3',
        actorUsername: 'carol',
        actorDisplayName: 'Carol',
        postId: 'p1',
        commentId: 'c2',
        type: 'comment',
        message: 'Carol commented on your post.',
        isRead: true,
        createdAtUtc: '2026-01-02T00:00:00Z'
      },
      {
        id: 'n3',
        recipientUserId: signedInUser.id,
        actorUserId: 'u4',
        actorUsername: 'dana',
        actorDisplayName: 'Dana',
        postId: 'p1',
        commentId: 'c3',
        type: 'comment',
        message: 'Dana commented on your post.',
        isRead: false,
        createdAtUtc: '2026-01-01T00:00:00Z'
      }
    ];

    const authStub = {
      isAuthenticated: signal(true),
      currentUser: signal<UserProfile | null>(signedInUser),
      logout: vi.fn()
    };

    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authStub },
        {
          provide: NotificationService,
          useValue: {
            notificationsChanged$: changed$.asObservable(),
            getNotifications: vi.fn(() => of({ notifications, totalCount: 3, unreadCount: 1 }))
          }
        }
      ]
    });

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    fixture.detectChanges();

    expect(fixture.componentInstance.railNotifications().length).toBe(2);
    expect(fixture.componentInstance.unreadNotificationCount()).toBe(1);
    expect((fixture.nativeElement as HTMLElement).querySelector('.account .unread-dot')).not.toBeNull();
  });
});
