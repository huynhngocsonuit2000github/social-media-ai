import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, isJwtExpired } from '../services/auth.service';

export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) {
    return true;
  }

  const token = authService.token();
  if (token && isJwtExpired(token)) {
    authService.handleUnauthorized();
    return router.createUrlTree(['/login'], { queryParams: { reason: 'session-expired' } });
  }

  return router.createUrlTree(['/login']);
};
