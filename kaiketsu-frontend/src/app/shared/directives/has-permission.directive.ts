import { Directive, TemplateRef, ViewContainerRef, effect, inject, input } from '@angular/core';
import { Permission, Scope } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';

/**
 * Renders its content only when the signed-in user holds the permission.
 *
 *   <button *kaiCan="'users.invite'">Invite</button>
 *   <a *kaiCan="'users.read'; scope: 'company'">Directory</a>
 *
 * UI only: the backend checks every request regardless.
 */
@Directive({ selector: '[kaiCan]' })
export class HasPermissionDirective {
  private readonly auth = inject(AuthService);
  private readonly template = inject(TemplateRef<unknown>);
  private readonly container = inject(ViewContainerRef);
  private shown = false;

  readonly kaiCan = input.required<Permission>();
  readonly kaiCanScope = input<Scope>('own');

  constructor() {
    effect(() => {
      const allowed = this.auth.can(this.kaiCan(), this.kaiCanScope());
      if (allowed && !this.shown) {
        this.container.createEmbeddedView(this.template);
        this.shown = true;
      } else if (!allowed && this.shown) {
        this.container.clear();
        this.shown = false;
      }
    });
  }
}
