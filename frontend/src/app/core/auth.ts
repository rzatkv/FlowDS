import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { BehaviorSubject, catchError, filter, switchMap, take, throwError } from 'rxjs';
import { Theme } from './theme';
import { I18n } from './i18n';

export interface StaffUser {
  id: number; username: string; email?: string; phone?: string;
  first_name?: string; last_name?: string; full_name?: string; avatar_url?: string; theme?: unknown; language?: string;
  two_factor_enabled?: boolean; [key: string]: unknown;
}

const ACCESS = 'flowds-access';
const REFRESH = 'flowds-refresh';

@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private theme = inject(Theme);
  readonly user = signal<StaffUser | null>(null);

  get access(): string | null { return sessionStorage.getItem(ACCESS) || localStorage.getItem(ACCESS); }
  get refresh(): string | null { return sessionStorage.getItem(REFRESH) || localStorage.getItem(REFRESH); }
  get loggedIn(): boolean { return !!this.access; }

  /** Tokens live in sessionStorage by default (cleared with the tab);
   *  "remember me" opts into localStorage. Never in URLs or logs. */
  storeTokens(access: string, refresh: string | undefined, remember = false): void {
    const store = remember ? localStorage : sessionStorage;
    const other = remember ? sessionStorage : localStorage;
    store.setItem(ACCESS, access);
    if (refresh) store.setItem(REFRESH, refresh);
    other.removeItem(ACCESS);
    if (refresh) other.removeItem(REFRESH);
    // Theme persistence checks this flag only (no token value is read there).
    localStorage.setItem('flowds-logged-in', '1');
  }

  clear(): void {
    for (const s of [sessionStorage, localStorage]) { s.removeItem(ACCESS); s.removeItem(REFRESH); }
    localStorage.removeItem('flowds-logged-in');
    this.user.set(null);
  }

  setUser(user: StaffUser | null): void {
    this.user.set(user);
    if (user?.theme) this.theme.applySaved(user.theme);
  }

  loadMe(): void {
    if (!this.loggedIn) return;
    this.http.get<StaffUser>('/api/v1/auth/me/').subscribe({
      next: (u) => this.setUser(u),
      error: () => undefined,
    });
  }
}

let refreshing: BehaviorSubject<string | null> | null = null;
let redirectingToLogin = false;

/** Session is over: clear the user and jump to /login exactly once. */
function expireSession(auth: Auth, router: Router): void {
  auth.clear();
  if (redirectingToLogin || router.url.startsWith('/login')) return;
  redirectingToLogin = true;
  void router.navigate(['/login']).finally(() => { redirectingToLogin = false; });
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const i18n = inject(I18n);
  const router = inject(Router);
  const http = inject(HttpClient);
  const token = auth.access;
  const isApi = req.url.startsWith('/api/');
  const isRefresh = req.url.includes('/auth/refresh/');
  // Login/OTP/social/public-settings 401s are form errors, not an expired
  // session: never redirect for them (that would loop on the login page).
  const isAuthForm = /\/auth\/(login|captcha|password\/forgot|password\/reset|public-settings)/.test(req.url);
  const headers: Record<string, string> = { 'Accept-Language': i18n.lang() };
  if (isApi && token && !isRefresh) headers['Authorization'] = `Bearer ${token}`;
  const authed = isApi ? req.clone({ setHeaders: headers }) : req;
  return next(authed).pipe(catchError((err: unknown) => {
    if (!(err instanceof HttpErrorResponse) || err.status !== 401 || !isApi || isAuthForm) {
      return throwError(() => err);
    }
    // Expired session (like LicenseManagerPro): try one refresh when a
    // refresh token exists; any failure — or no refresh token at all —
    // clears the user and jumps straight to /login.
    if (isRefresh || !auth.refresh) {
      expireSession(auth, router);
      return throwError(() => err);
    }
    if (refreshing) {
      return refreshing.pipe(
        filter((t): t is string => t !== null), take(1),
        switchMap((t) => next(req.clone({ setHeaders: { Authorization: `Bearer ${t}`, 'Accept-Language': i18n.lang() } }))),
        catchError((queuedErr: unknown) => throwError(() => queuedErr)),
      );
    }
    refreshing = new BehaviorSubject<string | null>(null);
    const subject = refreshing;
    return http.post<{ access: string; refresh?: string }>('/api/v1/auth/refresh/', { refresh: auth.refresh }).pipe(
      switchMap((body) => {
        auth.storeTokens(body.access, body.refresh, !!localStorage.getItem(REFRESH));
        subject.next(body.access);
        subject.complete();
        refreshing = null;
        return next(req.clone({ setHeaders: { Authorization: `Bearer ${body.access}`, 'Accept-Language': i18n.lang() } }));
      }),
      catchError((refreshErr: unknown) => {
        refreshing = null;
        subject.error(refreshErr);
        expireSession(auth, router);
        return throwError(() => refreshErr);
      }),
    );
  }));
};
