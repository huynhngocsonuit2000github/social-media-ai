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
});
