import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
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
});
