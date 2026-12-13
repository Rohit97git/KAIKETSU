import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, model, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AutoComplete, AutoCompleteCompleteEvent } from 'primeng/autocomplete';
import { PrimeTemplate } from 'primeng/api';
import { User } from '../../core/auth/auth.models';
import { UsersService } from '../../modules/users/users.service';
import { UserAvatarComponent } from './user-avatar.component';

/**
 * Search-as-you-type picker for one active person, e.g. a reporting manager.
 *
 *   <kai-user-picker [(value)]="manager" [excludeId]="user.id" />
 */
@Component({
  selector: 'kai-user-picker',
  imports: [FormsModule, AutoComplete, PrimeTemplate, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p-autocomplete
      [ngModel]="current()"
      (ngModelChange)="onChange($event)"
      [suggestions]="suggestions()"
      (completeMethod)="search($event)"
      optionLabel="fullName"
      [forceSelection]="true"
      [showClear]="true"
      [delay]="250"
      [minLength]="1"
      [inputId]="inputId()"
      [placeholder]="placeholder()"
      emptyMessage="No active people match"
      appendTo="body"
      [fluid]="true"
    >
      <ng-template pTemplate="item" let-person>
        <div class="row" style="--gap: 0.6rem; flex-wrap: nowrap">
          <kai-user-avatar [firstName]="person.firstName" [lastName]="person.lastName" size="1.75rem" />
          <div style="min-width: 0">
            <div style="font-weight: 500">{{ person.fullName }}</div>
            <div class="muted small">{{ person.email }}</div>
          </div>
        </div>
      </ng-template>
    </p-autocomplete>
  `,
})
export class UserPickerComponent {
  private readonly users = inject(UsersService);

  readonly value = model<User | null>(null);
  /** Leave this person out of the results (someone cannot be their own manager). */
  readonly excludeId = input<string | null>(null);
  readonly inputId = input<string>();
  readonly placeholder = input('Search by name, email or code');

  protected readonly suggestions = signal<User[]>([]);
  /** What the input shows: the picked person, or the text being typed. */
  protected readonly current = linkedSignal<User | string | null>(() => this.value());

  protected search(event: AutoCompleteCompleteEvent): void {
    this.users.list({ search: event.query, status: 'Active', limit: 8, sort: 'firstName,lastName' }).subscribe({
      next: (page) => this.suggestions.set(page.items.filter((user) => user.id !== this.excludeId())),
      error: () => this.suggestions.set([]),
    });
  }

  protected onChange(selected: User | string | null): void {
    this.current.set(selected);
    // While typing, the autocomplete reports the raw text: only a picked person,
    // or an emptied field, changes the value.
    if (selected && typeof selected === 'object') this.value.set(selected);
    else if (!selected) this.value.set(null);
  }
}
