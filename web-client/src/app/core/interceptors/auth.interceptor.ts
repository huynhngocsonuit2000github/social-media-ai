import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService, isJwtExpired } from '../services/auth.service';

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const token = authService.token();

  if (!req.url.includes('/api/')) {
    return next(req);
  }

  const isAuthAttempt = req.url.includes('/api/auth/login') || req.url.includes('/api/auth/register');
  const isLogout = req.url.includes('/api/auth/logout');
  const hadToken = token !== null;
  const expiredToken = token !== null && isJwtExpired(token);

  if (expiredToken && !isAuthAttempt && !isLogout) {
    authService.handleUnauthorized();
  }

  const authorizedReq =
    token && !expiredToken && !isAuthAttempt && !isLogout
      ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
      : req;

  return next(authorizedReq).pipe(
    catchError((error: unknown) => {
      if (error instanceof HttpErrorResponse && error.status === 401 && !isAuthAttempt && !isLogout && hadToken) {
        if (!expiredToken) {
          authService.handleUnauthorized();
        }
        void router.navigate(['/login'], { queryParams: { reason: 'session-expired' } });
      }
      return throwError(() => error);
    })
  );
};
