import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  selector: 'kai-auth-layout',
  imports: [RouterOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="auth">
      <aside class="auth__brand">
        <div class="auth__brand-inner">
          <div class="brand-mark brand-mark--light">
            <span class="brand-mark__kanji" lang="ja">解決</span>
            <span class="brand-mark__name">Kaiketsu</span>
          </div>
          <h2>One operating system for your IT company.</h2>
          <p>People, projects, clients, finance and decisions, connected in one place instead of ten tools.</p>
          <ul>
            <li><i class="pi pi-shield"></i> Each company's data kept fully separate</li>
            <li><i class="pi pi-sitemap"></i> Roles and permissions shaped to your organisation</li>
            <li><i class="pi pi-history"></i> A tamper-proof audit trail for every sensitive change</li>
          </ul>
        </div>
      </aside>
      <main class="auth__content">
        <div class="auth__panel">
          <router-outlet />
        </div>
      </main>
    </div>
  `,
  styles: `
    .auth {
      min-height: 100dvh;
      display: grid;
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
    }
    .auth__brand {
      position: relative;
      overflow: hidden;
      display: flex;
      align-items: center;
      padding: 3rem clamp(2rem, 5vw, 5rem);
      color: #e0e7ff;
      background:
        radial-gradient(circle at 85% 10%, rgb(129 140 248 / 0.35), transparent 45%),
        radial-gradient(circle at 10% 90%, rgb(56 189 248 / 0.18), transparent 40%),
        linear-gradient(160deg, #1e1b4b 0%, #312e81 60%, #3730a3 100%);
    }
    .auth__brand::after {
      content: '解';
      position: absolute;
      right: -2.5rem;
      bottom: -5rem;
      font-size: 24rem;
      line-height: 1;
      font-weight: 700;
      color: rgb(255 255 255 / 0.04);
      pointer-events: none;
    }
    .auth__brand-inner {
      position: relative;
      max-width: 30rem;
    }
    .auth__brand h2 {
      margin: 2.5rem 0 1rem;
      font-size: clamp(1.6rem, 2.4vw, 2.1rem);
      line-height: 1.2;
      color: #fff;
      font-weight: 650;
    }
    .auth__brand p {
      margin: 0 0 2rem;
      color: #c7d2fe;
      line-height: 1.6;
    }
    .auth__brand ul {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 0.9rem;
    }
    .auth__brand li {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      color: #e0e7ff;
    }
    .auth__brand li i {
      color: #a5b4fc;
    }
    .auth__content {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 2.5rem 1.5rem;
      background: var(--p-content-background);
    }
    .auth__panel {
      width: min(100%, 28rem);
    }
    @media (max-width: 900px) {
      .auth {
        grid-template-columns: 1fr;
      }
      .auth__brand {
        padding: 1.5rem;
      }
      .auth__brand h2,
      .auth__brand p,
      .auth__brand ul,
      .auth__brand::after {
        display: none;
      }
      .auth__content {
        align-items: flex-start;
      }
    }
  `,
})
export class AuthLayout {}
