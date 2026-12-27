import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { ConfirmationService } from 'primeng/api';
import { catchError, throwError, timeout, TimeoutError } from 'rxjs';
import { ApiError } from './api-error';

export const errorInterceptor: HttpInterceptorFn = (request, next) => {
  const dialogs = inject(ConfirmationService);
  const writing = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  return next(request).pipe(
    timeout({ each: 30000 }),
    catchError((err: unknown) => {
      const error =
        err instanceof TimeoutError
          ? new ApiError(
              0,
              'TIMEOUT',
              'The API did not respond in time. Your changes could not be confirmed.',
            )
          : ApiError.from(err);
      if (writing && !request.url.endsWith('/auth/refresh')) {
        dialogs.confirm({
          header:
            error.status === 400
              ? 'Validation failed'
              : error.code === 'TIMEOUT'
                ? 'Request timed out'
                : 'Request failed',
          message: error.details[0]?.message || error.message,
          icon: 'pi pi-exclamation-triangle',
          acceptLabel: 'Back to form',
          rejectVisible: false,
          accept: () => {},
        });
      }
      return throwError(() => error);
    }),
  );
};
