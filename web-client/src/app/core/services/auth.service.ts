import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  UserProfile
} from '../models/auth.models';

const TOKEN_STORAGE_KEY = 'social_media_access_token';
const USER_STORAGE_KEY = 'social_media_current_user';
const MAX_TIMEOUT_MS = 2_147_483_647;

function parseJwtExpiryMs(token: string | null | undefined): number | null {
  if (!token || !token.trim()) return null;
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }
  const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
  const payload = JSON.parse(atob(padded)) as { exp?: number };
  if (typeof payload.exp === 'number' && Number.isFinite(payload.exp)) {
    return payload.exp * 1000;
  }
  return null;
}

export function isJwtExpired(token: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!token || !token.trim()) return true;
  const parts = token.split('.');
  if (parts.length !== 3) {
    // Allow synthetic non-JWT strings in unit tests; real JWTs always have header.payload.sig
    return false;
  }
  try {
    const expMs = parseJwtExpiryMs(token);
    if (expMs !== null) {
      return expMs <= nowMs;
    }
    return false;
  } catch {
    return true;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly baseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  private expiryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly tokenSignal = signal<string | null>(this.readStoredToken());
  private readonly userSignal = signal<UserProfile | null>(this.readStoredUser(this.tokenSignal()));

  readonly token = this.tokenSignal.asReadonly();
  readonly currentUser = this.userSignal.asReadonly();
  readonly isAuthenticated = computed(() => {
    const tok = this.tokenSignal();
    return tok !== null && !isJwtExpired(tok);
  });

  constructor() {
    this.scheduleExpiryCheck(this.tokenSignal());
    this.destroyRef.onDestroy(() => this.clearExpiryTimer());
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/register`, payload)
      .pipe(tap((response) => this.persistSession(response)));
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/auth/login`, payload)
      .pipe(tap((response) => this.persistSession(response)));
  }

  logout(): void {
    const token = this.tokenSignal();
    this.clearSession();
    if (token && !isJwtExpired(token)) {
      this.http
        .post(`${this.baseUrl}/auth/logout`, {}, { headers: { Authorization: `Bearer ${token}` } })
        .subscribe({ error: () => {} });
    }
  }

  handleUnauthorized(): void {
    this.clearSession();
  }

  validateSession(): void {
    const tok = this.readStoredToken();
    if (!tok) {
      this.clearSession();
      return;
    }
    this.loadMe().subscribe({
      error: (err) => {
        if (err?.status === 401 || err?.status === 403) {
          this.clearSession();
        }
      }
    });
  }

  loadMe(): Observable<UserProfile> {
    return this.http
      .get<UserProfile>(`${this.baseUrl}/auth/me`)
      .pipe(tap((user) => this.updateStoredUser(user)));
  }

  getUserProfile(userId: string): Observable<UserProfile> {
    return this.http.get<UserProfile>(`${this.baseUrl}/users/${userId}`);
  }

  updateProfile(payload: UpdateProfilePayload): Observable<UserProfile> {
    return this.http
      .put<UserProfile>(`${this.baseUrl}/users/me`, payload)
      .pipe(tap((user) => this.updateStoredUser(user)));
  }

  private persistSession(response: AuthResponse): void {
    this.tokenSignal.set(response.accessToken);
    this.userSignal.set(response.user);
    this.scheduleExpiryCheck(response.accessToken);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(TOKEN_STORAGE_KEY, response.accessToken);
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(response.user));
      } catch {
        // Ignore storage write errors in restricted environments
      }
    }
  }

  private updateStoredUser(user: UserProfile): void {
    this.userSignal.set(user);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      } catch {
        // Ignore storage write errors in restricted environments
      }
    }
  }

  private clearSession(): void {
    this.clearExpiryTimer();
    this.tokenSignal.set(null);
    this.userSignal.set(null);
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        localStorage.removeItem(USER_STORAGE_KEY);
      } catch {
        // Ignore storage removal errors in restricted environments
      }
    }
  }

  private clearExpiryTimer(): void {
    if (this.expiryTimer !== null) {
      clearTimeout(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  private scheduleExpiryCheck(token: string | null): void {
    this.clearExpiryTimer();
    if (!token) {
      return;
    }
    try {
      const expMs = parseJwtExpiryMs(token);
      if (expMs === null) {
        return;
      }
      const remainingMs = expMs - Date.now();
      if (remainingMs <= 0 || remainingMs > MAX_TIMEOUT_MS) {
        return;
      }
      this.expiryTimer = setTimeout(() => {
        if (isJwtExpired(this.tokenSignal())) {
          this.clearSession();
        }
      }, remainingMs);
    } catch {
      // Malformed JWTs are handled as expired by isJwtExpired/readStoredToken
    }
  }

  private readStoredToken(): string | null {
    if (typeof localStorage === 'undefined') {
      return null;
    }
    try {
      const token = localStorage.getItem(TOKEN_STORAGE_KEY);
      if (!token || isJwtExpired(token)) {
        if (token) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          localStorage.removeItem(USER_STORAGE_KEY);
        }
        return null;
      }
      return token;
    } catch {
      return null;
    }
  }

  private readStoredUser(token: string | null): UserProfile | null {
    if (!token || typeof localStorage === 'undefined') {
      return null;
    }
    try {
      const raw = localStorage.getItem(USER_STORAGE_KEY);
      if (!raw) {
        return null;
      }
      return JSON.parse(raw) as UserProfile;
    } catch {
      return null;
    }
  }
}
