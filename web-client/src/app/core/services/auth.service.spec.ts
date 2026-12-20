import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('persists session on login and clears it on logout', () => {
    service.login({ identifier: 'alice', password: 'Password123!' }).subscribe((res) => {
      expect(res.user.username).toBe('alice');
    });

    const loginReq = httpMock.expectOne('/api/auth/login');
    expect(loginReq.request.method).toBe('POST');
    loginReq.flush({
      accessToken: 'jwt-token',
      expiresAtUtc: '2026-12-17T16:39:24Z',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        username: 'alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        avatarUrl: null,
        createdAtUtc: '2026-12-17T14:39:24Z',
        updatedAtUtc: '2026-12-17T14:39:24Z'
      }
    });

    expect(service.isAuthenticated()).toBe(true);
    expect(service.currentUser()?.username).toBe('alice');

    service.logout();
    const logoutReq = httpMock.expectOne('/api/auth/logout');
    expect(logoutReq.request.method).toBe('POST');
    expect(logoutReq.request.headers.get('Authorization')).toBe('Bearer jwt-token');
    logoutReq.flush({ message: 'Logged out' });

    expect(service.isAuthenticated()).toBe(false);
    expect(service.currentUser()).toBeNull();
  });

  it('skips logout API call when token is already expired', () => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const expiredPayload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) - 60 }));
    const expiredJwt = `${header}.${expiredPayload}.sig`;

    service.login({ identifier: 'alice', password: 'Password123!' }).subscribe();
    const loginReq = httpMock.expectOne('/api/auth/login');
    loginReq.flush({
      accessToken: expiredJwt,
      expiresAtUtc: '2026-01-01T00:00:00Z',
      user: {
        id: 'u1',
        username: 'alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        avatarUrl: null,
        coverUrl: null,
        bio: null,
        createdAtUtc: '2026-01-01T00:00:00Z',
        updatedAtUtc: '2026-01-01T00:00:00Z'
      }
    });

    service.logout();
    httpMock.expectNone('/api/auth/logout');
    expect(service.isAuthenticated()).toBe(false);
    expect(service.token()).toBeNull();
  });

  it('rejects and clears expired JWT tokens from storage', () => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const expiredPayload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) - 60 }));
    const expiredJwt = `${header}.${expiredPayload}.sig`;

    localStorage.setItem('social_media_access_token', expiredJwt);
    localStorage.setItem('social_media_current_user', JSON.stringify({ id: 'u1', username: 'alice' }));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const freshService = TestBed.inject(AuthService);

    expect(freshService.isAuthenticated()).toBe(false);
    expect(freshService.token()).toBeNull();
    expect(localStorage.getItem('social_media_access_token')).toBeNull();
  });
});
