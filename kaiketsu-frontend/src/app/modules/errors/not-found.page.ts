import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { AuthService } from '../../core/auth/auth.service';

@Component({
  selector: 'kai-not-found-page',
  imports: [RouterLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="not-found">
      <div class="brand-mark">
        <span class="brand-mark__kanji" lang="ja">解決</span>
        <span class="brand-mark__name">Kaiketsu</span>
      </div>
      <div class="code">404</div>
      <h1>This page doesn't exist</h1>
      <p class="muted">The link may be mistyped, or the page has moved.</p>
      <p-button [label]="signedIn() ? 'Go to dashboard' : 'Go to sign in'" icon="pi pi-arrow-left" [routerLink]="signedIn() ? '/' : '/login'" />
    </main>
  `,
  styles: `
    .not-found {
      min-height: 100dvh;
      display: grid;
      place-content: center;
      justify-items: center;
      gap: 0.75rem;
      padding: 2rem;
      text-align: center;
    }
    .code {
      margin-top: 2rem;
      font-size: 4.5rem;
      font-weight: 800;
      line-height: 1;
      color: var(--p-primary-color);
      opacity: 0.85;
    }
    p {
      margin: 0 0 0.75rem;
    }
  `,
})
export class NotFoundPage {
  protected readonly signedIn = inject(AuthService).isAuthenticated;
}
