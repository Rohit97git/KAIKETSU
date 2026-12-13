import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { ConfirmationService } from 'primeng/api';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/api-error';
import { errorInterceptor } from '../api/error.interceptor';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

const session = (token: string) => ({
  success: true,
  data: { accessToken: token, tokenType: 'Bearer', expiresIn: '15m', user: { id: 'u1', firstName: 'A', lastName: 'B', permissions: {} } },
});
const unauthorized = { success: false, message: 'Invalid or expired token', error: { code: 'AUTH_TOKEN_INVALID' } };

/** Lets pending promise callbacks (the refresh) run before the next expectation. */
const flushMicrotasks = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('authInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let auth: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        ConfirmationService,
        provideRouter([]),
        provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => backend.verify());

  /** Signs in with token "old" via a mocked refresh. */
  const signIn = async (token = 'old') => {
    const refreshed = auth.refresh();
    backend.expectOne('/api/v1/auth/refresh').flush(session(token));
    await refreshed;
  };

  it('sends the access token to the API but not to other hosts', async () => {
    await signIn();
    http.get('/api/v1/users').subscribe();
    http.get('https://example.com/data').subscribe();

    expect(backend.expectOne('/api/v1/users').request.headers.get('Authorization')).toBe('Bearer old');
    expect(backend.expectOne('https://example.com/data').request.headers.has('Authorization')).toBe(false);
  });

  it('never sends the access token to public auth endpoints', async () => {
    await signIn();
    http.post('/api/v1/auth/login', {}).subscribe();
    expect(backend.expectOne('/api/v1/auth/login').request.headers.has('Authorization')).toBe(false);
  });

  it('refreshes once on 401 and retries with the new token', async () => {
    await signIn();
    const result = firstValueFrom(http.get<{ ok: boolean }>('/api/v1/users'));

    backend.expectOne('/api/v1/users').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    await flushMicrotasks();
    backend.expectOne('/api/v1/auth/refresh').flush(session('new'));
    await flushMicrotasks();

    const retry = backend.expectOne('/api/v1/users');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new');
    retry.flush({ ok: true });
    await expect(result).resolves.toEqual({ ok: true });
  });

  it('shares one refresh between concurrent 401s (refresh tokens are single-use)', async () => {
    await signIn();
    const a = firstValueFrom(http.get('/api/v1/users'));
    const b = firstValueFrom(http.get('/api/v1/roles'));

    backend.expectOne('/api/v1/users').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    backend.expectOne('/api/v1/roles').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    await flushMicrotasks();

    // Exactly one refresh request, even though two calls failed.
    backend.expectOne('/api/v1/auth/refresh').flush(session('new'));
    await flushMicrotasks();

    backend.expectOne('/api/v1/users').flush({ a: 1 });
    backend.expectOne('/api/v1/roles').flush({ b: 2 });
    await expect(Promise.all([a, b])).resolves.toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('ends the session when the refresh token is rejected', async () => {
    await signIn();
    const expire = vi.spyOn(auth, 'expireSession');
    const result = firstValueFrom(http.get('/api/v1/users'));

    backend.expectOne('/api/v1/users').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    await flushMicrotasks();
    backend
      .expectOne('/api/v1/auth/refresh')
      .flush({ success: false, message: 'expired', error: { code: 'AUTH_REFRESH_INVALID' } }, { status: 401, statusText: 'Unauthorized' });

    await expect(result).rejects.toBeInstanceOf(ApiError);
    expect(expire).toHaveBeenCalled();
    expect(auth.token).toBeNull();
  });

  it('keeps the session when the refresh fails for a transient reason', async () => {
    await signIn();
    const expire = vi.spyOn(auth, 'expireSession');
    const result = firstValueFrom(http.get('/api/v1/users'));

    backend.expectOne('/api/v1/users').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    await flushMicrotasks();
    backend
      .expectOne('/api/v1/auth/refresh')
      .flush({ success: false, message: 'slow down', error: { code: 'RATE_LIMITED' } }, { status: 429, statusText: 'Too Many Requests' });

    const error = await result.catch((e: ApiError) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('RATE_LIMITED');
    expect(expire).not.toHaveBeenCalled();
    expect(auth.token).toBe('old');
  });

  it('does not try to refresh when the request had no token', async () => {
    const result = firstValueFrom(http.get('/api/v1/users'));
    backend.expectOne('/api/v1/users').flush(unauthorized, { status: 401, statusText: 'Unauthorized' });
    await expect(result).rejects.toMatchObject({ status: 401, code: 'AUTH_TOKEN_INVALID' });
    backend.expectNone('/api/v1/auth/refresh');
  });
});
