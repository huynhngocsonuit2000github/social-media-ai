import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RegisterComponent } from './register.component';

describe('RegisterComponent', () => {
  let httpMock: HttpTestingController;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [RegisterComponent],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()]
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('validates username, email, and password before submitting', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.username = 'ab';
    component.email = 'alice@example.com';
    component.password = 'Password123!';
    component.submit();
    expect(component.errorMessage()).toBe('Username must be at least 3 characters.');

    component.username = 'alice';
    component.email = 'invalid-email';
    component.submit();
    expect(component.errorMessage()).toBe('Please enter a valid email address.');

    component.email = 'alice@example.com';
    component.password = '12345';
    component.submit();
    expect(component.errorMessage()).toBe('Password must be at least 6 characters.');
  });

  it('displays server error message when registration fails', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.username = 'alice';
    component.email = 'alice@example.com';
    component.password = 'Password123!';
    component.submit();

    const req = httpMock.expectOne('/api/auth/register');
    expect(req.request.method).toBe('POST');
    req.flush({ message: 'Username already exists.' }, { status: 409, statusText: 'Conflict' });
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Username already exists.');
    expect(component.submitting()).toBe(false);
    const alert = fixture.nativeElement.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Username already exists.');
  });

  it('navigates to /profile on successful registration', () => {
    const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.username = 'alice';
    component.email = 'alice@example.com';
    component.password = 'Password123!';
    component.submit();

    const req = httpMock.expectOne('/api/auth/register');
    req.flush({
      accessToken: 'jwt-token',
      expiresAtUtc: '2026-12-20T18:00:00Z',
      user: {
        id: '11111111-1111-1111-1111-111111111111',
        username: 'alice',
        email: 'alice@example.com',
        displayName: 'alice',
        avatarUrl: null,
        createdAtUtc: '2026-12-20T15:00:00Z',
        updatedAtUtc: '2026-12-20T15:00:00Z'
      }
    });

    expect(navigateSpy).toHaveBeenCalledWith(['/profile']);
  });

  it('uses novalidate and marks invalid inputs with aria-invalid and aria-describedby', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    expect(form.hasAttribute('novalidate')).toBe(true);

    component.username = 'ab';
    component.email = 'not-an-email';
    component.avatarUrl = 'ftp://invalid.example.com/a.png';
    component.password = '123';
    component.submit();
    fixture.detectChanges();

    const usernameInput = fixture.nativeElement.querySelector('#register-username') as HTMLInputElement;
    const emailInput = fixture.nativeElement.querySelector('#register-email') as HTMLInputElement;
    const avatarInput = fixture.nativeElement.querySelector('#register-avatar-url') as HTMLInputElement;
    const passwordInput = fixture.nativeElement.querySelector('#register-password') as HTMLInputElement;

    expect(usernameInput.getAttribute('aria-invalid')).toBe('true');
    expect(usernameInput.getAttribute('aria-describedby')).toBe('register-username-error');
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput.getAttribute('aria-describedby')).toBe('register-email-error');
    expect(avatarInput.getAttribute('aria-invalid')).toBe('true');
    expect(avatarInput.getAttribute('aria-describedby')).toBe('register-avatar-error');
    expect(passwordInput.getAttribute('aria-invalid')).toBe('true');
    expect(passwordInput.getAttribute('aria-describedby')).toBe('register-password-error');

    component.clearFieldError('avatarUrl');
    fixture.detectChanges();
    expect(avatarInput.getAttribute('aria-invalid')).toBeNull();
  });

  it('rejects non-http avatar URLs and falls back to ProblemDetails detail on server errors', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.username = 'alice';
    component.email = 'alice@example.com';
    component.avatarUrl = 'javascript:alert(1)';
    component.password = 'Password123!';
    component.submit();

    expect(component.errorMessage()).toBe('Avatar URL must be a valid http(s) URL (500 characters or fewer).');

    component.avatarUrl = 'https://example.com/alice.png';
    component.submit();

    const req = httpMock.expectOne('/api/auth/register');
    expect(req.request.body.avatarUrl).toBe('https://example.com/alice.png');
    req.flush({ detail: 'Registration temporarily unavailable.' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('Registration temporarily unavailable.');
  });

  it('validates username max length and email max length', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.username = 'a'.repeat(65);
    component.email = 'alice@example.com';
    component.password = 'Password123!';
    component.submit();
    expect(component.errorMessage()).toBe('Username must be 64 characters or fewer.');

    component.username = 'alice';
    component.email = `${'a'.repeat(250)}@example.com`;
    component.submit();
    expect(component.errorMessage()).toBe('Please enter a valid email address.');
  });

  it('maps server error code to field-level aria-invalid state and handles network failure', () => {
    const fixture = TestBed.createComponent(RegisterComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const emailInput = fixture.nativeElement.querySelector('#register-email') as HTMLInputElement;
    const emailFocusSpy = vi.spyOn(emailInput, 'focus');

    component.username = 'alice';
    component.email = 'alice@example.com';
    component.password = 'Password123!';
    component.submit();

    const req = httpMock.expectOne('/api/auth/register');
    req.flush(
      { code: 'invalid_email', message: 'A valid email address is required.' },
      { status: 400, statusText: 'Bad Request' }
    );
    fixture.detectChanges();

    expect(component.errorMessage()).toBe('A valid email address is required.');
    expect(emailInput.getAttribute('aria-invalid')).toBe('true');
    expect(emailInput.getAttribute('aria-describedby')).toBe('register-email-error');
    expect(emailFocusSpy).toHaveBeenCalledTimes(1);

    component.submit();
    const networkReq = httpMock.expectOne('/api/auth/register');
    networkReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });
    fixture.detectChanges();
    expect(component.errorMessage()).toBe('Unable to reach the server. Please check your connection and try again.');
  });
});
