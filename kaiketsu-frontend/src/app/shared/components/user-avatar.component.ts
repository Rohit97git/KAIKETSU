import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

// Stable colour per person, so the same user always looks the same.
const HUES = [222, 262, 190, 152, 28, 340, 200, 290];

@Component({
  selector: 'kai-user-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'user-avatar', '[style.--avatar-hue]': 'hue()', '[style.--avatar-size]': 'size()', '[attr.aria-hidden]': 'true' },
  template: `{{ initials() }}`,
  styles: `
    :host {
      display: inline-grid;
      place-items: center;
      flex: none;
      width: var(--avatar-size);
      height: var(--avatar-size);
      border-radius: 50%;
      font-size: calc(var(--avatar-size) * 0.38);
      font-weight: 600;
      letter-spacing: 0.02em;
      color: hsl(var(--avatar-hue) 55% 30%);
      background: hsl(var(--avatar-hue) 70% 90%);
    }
    :host-context(.kai-dark) {
      color: hsl(var(--avatar-hue) 70% 85%);
      background: hsl(var(--avatar-hue) 35% 28%);
    }
  `,
})
export class UserAvatarComponent {
  readonly firstName = input('');
  readonly lastName = input('');
  readonly size = input('2.25rem');

  readonly initials = computed(
    () => `${this.firstName().charAt(0)}${this.lastName().charAt(0)}`.toUpperCase() || '?',
  );
  readonly hue = computed(() => {
    const name = `${this.firstName()} ${this.lastName()}`;
    let hash = 0;
    for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return HUES[hash % HUES.length];
  });
}
