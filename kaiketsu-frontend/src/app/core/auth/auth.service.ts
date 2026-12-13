import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, firstValueFrom, map, switchMap, tap } from 'rxjs';
import { ApiError } from '../api/api-error';
import { API_URL } from '../api/api.config';
import { ApiSuccess, Page } from '../api/api.models';
import { ApiService } from '../api/api.service';
import {
  Company,
  LoginHistoryEntry,
  Me,
  Permission,
  RegisterCompanyRequest,
  Scope,
  Session,
  User,
  hasPermission,
} from './auth.models';

const REFRESH_LOCK = 'kaiketsu-auth-refresh';
const CHANNEL = 'kaiketsu-auth';

type ChannelMessage = { type: 'logout' } | { type: 'login' };

/**
 * Owns the signed-in session.
 *
 * - The access token lives only in memory (never localStorage), so injected
 *   scripts cannot lift it from storage. It lasts 15 minutes.
 * - The refresh token is an httpOnly cookie the browser sends to /api/v1/auth.
 *   The backend rotates it on every use and treats a reused token as theft,
 *   revoking the whole session. So refreshes must never overlap: within a tab
 *   they share one in-flight promise, across tabs they queue on a Web Lock.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly baseUrl = inject(API_URL);

  private readonly _user = signal<User | null>(null);
  private readonly _company = signal<Company | null>(null);
  private accessToken: string | null = null;
  private refreshInFlight: Promise<string | null> | null = null;
  private readonly channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;

  readonly user = this._user.asReadonly();
  readonly company = this._company.asReadonly();
  readonly isAuthenticated = computed(() => this._user() !== null);
  readonly permissions = computed(() => this._user()?.permissions ?? {});

  constructor() {
    this.channel?.addEventListener('message', (event: MessageEvent<ChannelMessage>) => {
      if (event.data?.type === 'logout' && this.isAuthenticated()) {
        this.clearSession();
        void this.router.navigate(['/login'], { queryParams: { reason: 'signed-out' } });
      }
      if (event.data?.type === 'login' && !this.isAuthenticated()) {
        // Another tab signed in: pick up its session.
        void this.restoreSession().then(() => {
          if (this.isAuthenticated()) void this.router.navigateByUrl('/');
        });
      }
    });
    inject(DestroyRef).onDestroy(() => this.channel?.close());
  }

  get token(): string | null {
    return this.accessToken;
  }

  can(permission: Permission, minScope: Scope = 'own'): boolean {
    return hasPermission(this.permissions(), permission, minScope);
  }

  /** Called once at startup: resumes the session from the refresh cookie, if any. */
  async restoreSession(): Promise<void> {
    try {
      const token = await this.refresh();
      if (token) await firstValueFrom(this.loadMe());
    } catch {
      // Server unreachable or busy: start signed out rather than block the app.
      this.clearSession();
    }
  }

  login(email: string, password: string): Observable<Me> {
    return this.http.post<ApiSuccess<Session>>(this.authUrl('/login'), { email, password }).pipe(
      tap((res) => this.applySession(res.data)),
      switchMap(() => this.loadMe()),
      tap(() => this.channel?.postMessage({ type: 'login' } satisfies ChannelMessage)),
    );
  }

  register(request: RegisterCompanyRequest): Observable<ApiSuccess<unknown>> {
    return this.http.post<ApiSuccess<unknown>>(this.authUrl('/register'), request);
  }

  loadMe(): Observable<Me> {
    return this.api.get<Me>('/auth/me').pipe(
      tap((me) => {
        this._user.set(me.user);
        this._company.set(me.company);
      }),
    );
  }

  /** Lets other screens keep the shell in sync after editing the company or own profile. */
  setCompany(company: Company): void {
    this._company.set(company);
  }

  updateUser(changes: Partial<User>): void {
    const current = this._user();
    if (current) this._user.set({ ...current, ...changes, permissions: current.permissions });
  }

  /**
   * Gets a new access token. Concurrent callers share one request.
   * Resolves to null (and clears the session) when the refresh cookie is gone or rejected.
   */
  refresh(): Promise<string | null> {
    this.refreshInFlight ??= this.withRefreshLock(() => this.requestRefresh()).finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  /**
   * For the interceptor: a request sent with `staleToken` got 401. If another
   * request already refreshed meanwhile, reuse that token instead of rotating again.
   */
  refreshAfter(staleToken: string): Promise<string | null> {
    if (this.accessToken && this.accessToken !== staleToken) {
      return Promise.resolve(this.accessToken);
    }
    return this.refresh();
  }

  logout(): Observable<void> {
    return this.http.post(this.authUrl('/logout'), {}).pipe(
      map(() => undefined),
      tap({
        finalize: () => {
          this.clearSession();
          this.channel?.postMessage({ type: 'logout' } satisfies ChannelMessage);
        },
      }),
    );
  }

  logoutAll(): Observable<void> {
    return this.api.post<void>('/auth/logout-all').pipe(
      map(() => undefined),
      tap(() => {
        this.clearSession();
        this.channel?.postMessage({ type: 'logout' } satisfies ChannelMessage);
      }),
    );
  }

  changePassword(currentPassword: string, newPassword: string): Observable<ApiSuccess<Session>> {
    return this.api
      .post<Session>('/auth/change-password', { currentPassword, newPassword })
      .pipe(tap((res) => this.applySession(res.data)));
  }

  forgotPassword(email: string): Observable<ApiSuccess<null>> {
    return this.http.post<ApiSuccess<null>>(this.authUrl('/forgot-password'), { email });
  }

  resetPassword(token: string, password: string): Observable<ApiSuccess<null>> {
    return this.http.post<ApiSuccess<null>>(this.authUrl('/reset-password'), { token, password });
  }

  acceptInvite(token: string, password: string): Observable<ApiSuccess<null>> {
    return this.http.post<ApiSuccess<null>>(this.authUrl('/accept-invite'), { token, password });
  }

  loginHistory(page = 1, limit = 10): Observable<Page<LoginHistoryEntry>> {
    return this.api.getPage<LoginHistoryEntry>('/auth/login-history', { page, limit, sort: '-createdAt' });
  }

  /** The session ended underneath us (expired, revoked, company suspended). */
  expireSession(reason: 'expired' | 'company-inactive' = 'expired'): void {
    if (!this.isAuthenticated() && !this.accessToken) return;
    const returnUrl = this.router.url;
    this.clearSession();
    void this.router.navigate(['/login'], {
      queryParams: { reason, returnUrl: returnUrl && returnUrl !== '/' ? returnUrl : null },
    });
  }

  clearSession(): void {
    this.accessToken = null;
    this._user.set(null);
    this._company.set(null);
  }

  // ---------------------------------------------------------------------------

  private authUrl(path: string): string {
    return `${this.baseUrl}/auth${path}`;
  }

  private applySession(session: Session): void {
    this.accessToken = session.accessToken;
    if (session.user) {
      // Keep the latest permissions; the backend recomputes them on every refresh.
      this._user.set(session.user);
    }
  }

  private async requestRefresh(): Promise<string | null> {
    try {
      const res = await firstValueFrom(this.http.post<ApiSuccess<Session>>(this.authUrl('/refresh'), {}));
      this.applySession(res.data);
      return res.data.accessToken;
    } catch (error) {
      const apiError = ApiError.from(error);
      // Only a rejected refresh token ends the session. A network blip, rate limit
      // or server error says nothing about it: keep it and let the caller fail.
      if (apiError.status === 401 || apiError.status === 400) {
        this.clearSession();
        return null;
      }
      throw apiError;
    }
  }

  private withRefreshLock<T>(task: () => Promise<T>): Promise<T> {
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    // LockManager.request resolves with the task's own result.
    return locks ? (locks.request(REFRESH_LOCK, task) as unknown as Promise<T>) : task();
  }
}
