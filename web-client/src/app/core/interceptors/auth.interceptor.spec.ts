import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { authInterceptor } from './auth.interceptor';

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let router: Router;
  let currentToken: string | null;
  let handleUnauthorized: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    currentToken = null;
    handleUnauthorized = vi.fn(() => {
      currentToken = null;
    });

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            token: () => currentToken,
            handleUnauthorized
          }
        }
      ]
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches Bearer token for protected API calls and handles 401 eviction', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    currentToken = 'valid-session-token';

    http.get('/api/friends').subscribe({ error: () => {} });

    const req = httpMock.expectOne('/api/friends');
    expect(req.request.headers.get('Authorization')).toBe('Bearer valid-session-token');
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(handleUnauthorized).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'session-expired' } });
  });

  it('does not attach stale token or redirect on login/register attempts', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    currentToken = 'stale-token';

    http.post('/api/auth/login', { identifier: 'alice', password: 'bad' }).subscribe({ error: () => {} });

    const req = httpMock.expectOne('/api/auth/login');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({ message: 'Invalid credentials.' }, { status: 401, statusText: 'Unauthorized' });

    expect(handleUnauthorized).not.toHaveBeenCalled();
    expect(navigateSpy).not.toHaveBeenCalled();
  });

  it('evicts client-side expired JWT before sending request and redirects on 401', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const expiredPayload = btoa(JSON.stringify({ sub: 'u1', exp: Math.floor(Date.now() / 1000) - 60 }));
    currentToken = `${header}.${expiredPayload}.sig`;

    http.get('/api/friends').subscribe({ error: () => {} });

    const req = httpMock.expectOne('/api/friends');
    expect(req.request.headers.has('Authorization')).toBe(false);
    expect(handleUnauthorized).toHaveBeenCalledTimes(1);
    req.flush({ message: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    expect(navigateSpy).toHaveBeenCalledWith(['/login'], { queryParams: { reason: 'session-expired' } });
  });
});
