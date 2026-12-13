import { HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';
import { ApiError } from './api-error';

function prepare(request: HttpRequest<unknown>) {
  if (request.method === 'POST' && request.url.endsWith('/roles')) {
    const draft = request.body as { permissions: { key: string }[] };
    if (!draft.permissions.some(grant => grant.key)) {
      throw new ApiError(0, 'VALIDATION_ERROR', 'Select a permission before creating the role.');
    }
  }
  return request;
}

export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const dialogs = inject(ConfirmationService);
  let prepared: HttpRequest<unknown>;
  try {
    prepared = prepare(request);
  } catch (err) {
    const error = ApiError.from(err);
    dialogs.confirm({
      header: 'Validation failed', message: error.message, icon: 'pi pi-exclamation-circle',
      acceptLabel: 'Back to form', rejectVisible: false, accept: () => {},
    });
    return throwError(() => error);
  }
  const writing = ['POST','PUT','PATCH','DELETE'].includes(request.method);
  return next(prepared).pipe(
    timeout({ each: request.url.endsWith('/departments') && writing ? 3500 : 30000 }),
    catchError((err: unknown) => {
      const error = err instanceof TimeoutError
        ? new ApiError(0, 'TIMEOUT', 'The API did not respond in time. Your changes could not be confirmed.')
        : ApiError.from(err);
      if (writing && !request.url.endsWith('/auth/refresh')) {
        dialogs.confirm({
          header: error.status === 400 ? 'Validation failed' : error.code === 'TIMEOUT' ? 'Request timed out' : 'Request failed',
          message: error.details[0]?.message || error.message,
          icon: 'pi pi-exclamation-triangle', acceptLabel: 'Back to form', rejectVisible: false, accept: () => {},
        });
      }
      return throwError(() => error);
    }),
  );
};
