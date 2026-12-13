import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { ApiError } from '../../core/api/api-error';
import { PageHeaderComponent } from '../../shared/components/page-header.component';
import { HasPermissionDirective } from '../../shared/directives/has-permission.directive';
import { Role, RolesService } from './roles.service';

@Component({
  selector: 'kai-role-list-page',
  imports: [RouterLink, Button, Skeleton, Tag, PageHeaderComponent, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <kai-page-header title="Roles & permissions" subtitle="A role is a named set of permissions. People can hold several roles.">
      <p-button *kaiCan="'roles.manage'" label="New role" icon="pi pi-plus" routerLink="/roles/new" />
    </kai-page-header>

    @if (loading()) {
      <div class="roles">
        @for (i of [1, 2, 3, 4, 5]; track i) {
          <p-skeleton height="9rem" borderRadius="0.75rem" />
        }
      </div>
    } @else if (error(); as message) {
      <div class="card empty-state">
        <i class="pi pi-exclamation-circle"></i>
        <div>{{ message }}</div>
        <p-button label="Try again" [text]="true" (onClick)="load()" />
      </div>
    } @else {
      <div class="roles">
        @for (role of roles(); track role.id) {
          <a class="card role" [routerLink]="['/roles', role.id]">
            <div class="row" style="justify-content: space-between; flex-wrap: nowrap">
              <h2>{{ role.name }}</h2>
              @if (role.isSystem) {
                <p-tag value="System" severity="secondary" icon="pi pi-lock" />
              } @else {
                <p-tag value="Custom" severity="info" />
              }
            </div>
            <div class="mono muted small">{{ role.key }}</div>
            <p class="role__description">{{ role.description || 'No description.' }}</p>
            <div class="role__footer muted small">
              <span><i class="pi pi-users"></i> {{ role.userCount ?? 0 }} {{ role.userCount === 1 ? 'person' : 'people' }}</span>
              <span><i class="pi pi-key"></i> {{ role.permissions.length }} permissions</span>
            </div>
          </a>
        }
      </div>
    }
  `,
  styles: `
    .roles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 19rem), 1fr));
      gap: 1rem;
    }
    .role {
      display: grid;
      gap: 0.35rem;
      padding: 1.25rem;
      color: inherit;
      text-decoration: none;
      transition: border-color 0.12s, transform 0.12s;
    }
    .role:hover {
      border-color: var(--p-primary-300);
    }
    .role:focus-visible {
      outline: 2px solid var(--p-primary-color);
      outline-offset: 2px;
    }
    .role__description {
      margin: 0.35rem 0 0.5rem;
      color: var(--kai-text-muted);
      font-size: 0.9rem;
    }
    .role__footer {
      display: flex;
      gap: 1.25rem;
      margin-top: auto;
    }
    .role__footer i {
      font-size: 0.8rem;
      margin-right: 0.3rem;
    }
  `,
})
export class RoleListPage {
  private readonly rolesService = inject(RolesService);

  protected readonly roles = signal<Role[]>([]);
  protected readonly loading = signal(true);
  protected readonly error = signal<string | null>(null);

  constructor() {
    this.load();
  }

  protected load(): void {
    this.loading.set(true);
    this.error.set(null);
    this.rolesService.list().subscribe({
      next: (roles) => {
        this.roles.set(roles);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.error.set(ApiError.from(error).userMessage);
        this.loading.set(false);
      },
    });
  }
}
