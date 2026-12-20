import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { LoginComponent } from './login.component';

describe('LoginComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('validates required identifier and password before submitting', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.identifier = '   ';
    component.password = '';
    component.submit();
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Please enter both your username or email and password.');
    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Please enter both your username or email and password.');
  });

  it('displays server error message when login fails', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.identifier = 'alice';
    component.password = 'wrongpass';
    component.submit();

    const req = httpMock.expectOne('/api/auth/login');
    expect(req.request.method).toBe('POST');
    req.flush({ message: 'Invalid credentials.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Invalid credentials.');
    expect(component.submitting()).toBe(false);
    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Invalid credentials.');
  });

  it('navigates to /profile on successful login', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.identifier = 'alice';
    component.password = 'Password123!';
    component.submit();

    const req = httpMock.expectOne('/api/auth/login');
    req.flush({
      accessToken: 'jwt-token',
      expiresAtUtc: '2026-12-20T18:00:00Z',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        username: 'alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        avatarUrl: null,
        createdAtUtc: '2026-12-20T15:00:00Z',
        updatedAtUtc: '2026-12-20T15:00:00Z'
      }
    });

    expect(navigateSpy).toHaveBeenCalledWith(['/profile']);
  });

  it('uses novalidate and marks empty login fields with aria-invalid and aria-describedby', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    expect(form.hasAttribute('novalidate')).toBe(true);

    component.identifier = '';
    component.password = '';
    component.submit();
    fixture.detectChanges();

    const identifierInput = fixture.nativeElement.querySelector('#login-identifier') as HTMLInputElement;
    const passwordInput = fixture.nativeElement.querySelector('#login-password') as HTMLInputElement;

    expect(identifierInput.getAttribute('aria-invalid')).toBe('true');
    expect(identifierInput.getAttribute('aria-describedby')).toBe('login-identifier-error');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('login-password-error');

    component.clearFieldError('identifier');
    fixture.detectChanges();
    expect(identifierInput.getAttribute('aria-invalid')).toBeNull();
  });

  it('shows session-expired notice when redirected with reason=session-expired and handles ProblemDetails fallback', async () => {
    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [LoginComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            queryParamMap: of(convertToParamMap({ reason: 'session-expired' }))
          }
        }
      ]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const statusBanner = fixture.nativeElement.querySelector('[role="status"]');
    expect(statusBanner?.textContent).toContain('Your session expired. Please sign in again to continue.');

    component.identifier = 'alice';
    component.password = 'badpass';
    component.submit();

    const req = httpMock.expectOne('/api/auth/login');
    req.flush({ detail: 'Authentication service rejected credentials.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.sessionExpiredNotice()).toBe(false);
    expect(component.errorMessage()).toBe('Authentication service rejected credentials.');
  });

  it('disables the submit button and shows loading label while login request is in flight', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.identifier = 'alice';
    component.password = 'Password123!';
    component.submit();
    fixture.detectChanges();

    const submitButton = fixture.nativeElement.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(component.submitting()).toBe(true);
    expect(submitButton.disabled).toBe(true);
    expect(submitButton.textContent?.trim()).toBe('Signing in...');

    const req = httpMock.expectOne('/api/auth/login');
    req.flush({ message: 'Invalid credentials.' }, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();

    expect(component.submitting()).toBe(false);
    expect(submitButton.disabled).toBe(false);
    expect(submitButton.textContent?.trim()).toBe('Sign In');
  });

  it('shows connection error on status 0 and extracts ValidationProblemDetails errors', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.identifier = 'alice';
    component.password = 'Password123!';
    component.submit();

    const networkReq = httpMock.expectOne('/api/auth/login');
    networkReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('Unable to reach the server. Please check your connection and try again.');

    component.submit();
    const validationReq = httpMock.expectOne('/api/auth/login');
    validationReq.flush(
      { title: 'One or more validation errors occurred.', errors: { identifier: ['Identifier cannot be blank.'] } },
      { status: 400, statusText: 'Bad Request' }
    );
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('Identifier cannot be blank.');
  });

  it('focuses the first invalid field and includes mobile keyboard attributes', () => {
    const fixture = TestBed.createComponent(LoginComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const identifierInput = fixture.nativeElement.querySelector('#login-identifier') as HTMLInputElement;
    const passwordInput = fixture.nativeElement.querySelector('#login-password') as HTMLInputElement;
    expect(identifierInput.getAttribute('autocapitalize')).toBe('none');
    expect(identifierInput.getAttribute('spellcheck')).toBe('false');

    const idFocusSpy = vi.spyOn(identifierInput, 'focus');
    const pwFocusSpy = vi.spyOn(passwordInput, 'focus');

    component.identifier = '';
    component.password = '';
    component.submit();
    expect(idFocusSpy).toHaveBeenCalledTimes(1);
    expect(pwFocusSpy).not.toHaveBeenCalled();

    component.identifier = 'alice';
    component.password = '';
    component.submit();
    expect(pwFocusSpy).toHaveBeenCalledTimes(1);
  });
});
