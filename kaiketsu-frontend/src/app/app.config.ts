import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { TitleStrategy, provideRouter, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { ConfirmationService, MessageService } from 'primeng/api';
import { providePrimeNG } from 'primeng/config';
import { routes } from './app.routes';
import { errorInterceptor } from './core/api/error.interceptor';
import { authInterceptor } from './core/auth/auth.interceptor';
import { AuthService } from './core/auth/auth.service';
import { DARK_MODE_CLASS, KaiketsuPreset, ThemeService } from './core/ui/theme';
import { KaiketsuTitleStrategy } from './core/ui/title.strategy';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    // errorInterceptor is outermost, so authInterceptor still sees raw 401s to refresh on.
    provideHttpClient(withInterceptors([errorInterceptor, authInterceptor])),
    providePrimeNG({
      theme: {
        preset: KaiketsuPreset,
        options: { darkModeSelector: `.${DARK_MODE_CLASS}`, cssLayer: false },
      },
      ripple: false,
    }),
    { provide: TitleStrategy, useClass: KaiketsuTitleStrategy },
    MessageService,
    ConfirmationService,
    // Resume the session from the refresh cookie before the first route is
    // resolved, so guards know whether someone is signed in.
    provideAppInitializer(() => {
      inject(ThemeService);
      return inject(AuthService).restoreSession();
    }),
  ],
};
