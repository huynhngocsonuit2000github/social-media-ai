import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, provideRouter, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { authGuard } from './auth.guard';
import { AuthService } from '../services/auth.service';

describe('authGuard', () => {
  const dummyRoute = {} as ActivatedRouteSnapshot;
  const dummyState = { url: '/profile' } as RouterStateSnapshot;

  beforeEach(() => {
    TestBed.resetTestingModule();
  });

  it('allows access when authenticated', () => {
    const authStub = {
      isAuthenticated: () => true,
      token: () => 'valid-token',
      handleUnauthorized: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authStub }]
    });

    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result).toBe(true);
    expect(authStub.handleUnauthorized).not.toHaveBeenCalled();
  });

  it('redirects unauthenticated guests to /login', () => {
    const authStub = {
      isAuthenticated: () => false,
      token: () => null,
      handleUnauthorized: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authStub }]
    });

    const router = TestBed.inject(Router);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
    expect(authStub.handleUnauthorized).not.toHaveBeenCalled();
  });

  it('clears expired JWT and redirects to /login?reason=session-expired', () => {
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const expiredPayload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) - 60 }));
    const expiredJwt = `${header}.${expiredPayload}.sig`;

    const authStub = {
      isAuthenticated: () => false,
      token: () => expiredJwt,
      handleUnauthorized: vi.fn()
    };

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthService, useValue: authStub }]
    });

    const router = TestBed.inject(Router);
    const result = TestBed.runInInjectionContext(() => authGuard(dummyRoute, dummyState));
    expect(authStub.handleUnauthorized).toHaveBeenCalledTimes(1);
    expect(result instanceof UrlTree).toBe(true);
    expect(router.serializeUrl(result as UrlTree)).toBe('/login?reason=session-expired');
  });
});
