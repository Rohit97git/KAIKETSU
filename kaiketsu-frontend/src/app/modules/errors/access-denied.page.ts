import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';

@Component({
  selector: 'kai-access-denied-page',
  imports: [RouterLink, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="error-page">
      <i class="pi pi-lock"></i>
      <h1>You don't have access to this page</h1>
      <p class="muted">Your roles don't include the permission it needs. If you think they should, ask your administrator.</p>
      <p-button label="Go to dashboard" icon="pi pi-home" routerLink="/" />
    </div>
  `,
  styles: `
    .error-page {
      display: grid;
      justify-items: center;
      gap: 0.75rem;
      max-width: 30rem;
      margin: 4rem auto;
      text-align: center;
    }
    .error-page > i {
      font-size: 2.5rem;
      color: var(--kai-text-subtle);
    }
    p {
      margin: 0 0 0.75rem;
    }
  `,
})
export class AccessDeniedPage {}
