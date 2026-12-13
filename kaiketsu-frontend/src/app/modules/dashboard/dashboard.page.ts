import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Button } from 'primeng/button';
import { Skeleton } from 'primeng/skeleton';
import { Tag } from 'primeng/tag';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth/auth.service';
import { UserAvatarComponent } from '../../shared/components/user-avatar.component';
import { KaiDatePipe } from '../../shared/pipes/kai-date.pipe';
import { AuditEntry, AuditService, auditActionLabel } from '../audit/audit.service';
import { RolesService } from '../roles/roles.service';
import { UsersService } from '../users/users.service';

interface Stat {
  label: string;
  value: number | null;
  icon: string;
  tone: 'primary' | 'info' | 'warn' | 'muted';
  link: string;
  query?: Record<string, string>;
}

interface SetupStep {
  label: string;
  hint: string;
  done: boolean;
  link: string;
}

/** What comes next, from the product roadmap (Project notes, Part 12). */
const ROADMAP = [
  { icon: 'pi pi-sitemap', title: 'Departments', text: 'Department structure and department-level access.' },
  { icon: 'pi pi-calendar', title: 'HR operations', text: 'Attendance, leave, holidays, onboarding and payroll.' },
  { icon: 'pi pi-briefcase', title: 'Projects & tasks', text: 'Projects, milestones, sprints and work logs.' },
  { icon: 'pi pi-comments', title: 'Collaboration', text: 'Discussions, announcements and meetings.' },
];

const greeting = (hour: number): string => (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');

@Component({
  selector: 'kai-dashboard-page',
  imports: [RouterLink, Button, Skeleton, Tag, UserAvatarComponent, KaiDatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './dashboard.page.html',
  styleUrl: './dashboard.page.scss',
})
export class DashboardPage {
  private readonly auth = inject(AuthService);
  private readonly users = inject(UsersService);
  private readonly roles = inject(RolesService);
  private readonly audit = inject(AuditService);

  protected readonly user = this.auth.user;
  protected readonly company = this.auth.company;
  protected readonly isAdmin = computed(() => this.auth.can('company.update'));
  protected readonly seesCompany = computed(() => this.auth.can('users.read', 'company'));
  protected readonly seesTeam = computed(() => this.auth.permissions()['users.read'] === 'team');
  protected readonly canReadAudit = computed(() => this.auth.can('audit.read'));

  protected readonly stats = signal<Stat[]>([]);
  protected readonly statsLoading = signal(true);
  protected readonly setup = signal<SetupStep[]>([]);
  protected readonly activity = signal<AuditEntry[] | null>(null);
  protected readonly roadmap = ROADMAP;
  protected readonly actionLabel = auditActionLabel;

  protected readonly greeting = computed(() => {
    const timeZone = this.company()?.settings.timezone;
    let hour = new Date().getHours();
    try {
      hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone }).format(new Date()));
    } catch {
      /* unknown zone: use the browser's */
    }
    return `${greeting(hour)}, ${this.user()?.firstName ?? ''}`;
  });
  protected readonly today = new Date();
  protected readonly setupDone = computed(() => this.setup().filter((step) => step.done).length);

  constructor() {
    this.loadStats();
    this.loadSetup();
    if (this.canReadAudit()) {
      this.audit.list({ limit: 6, sort: '-createdAt' }).subscribe({
        next: (page) => this.activity.set(page.items),
        error: () => this.activity.set([]),
      });
    }
  }

  private loadStats(): void {
    const count = (status?: 'Active' | 'Invited' | 'Suspended' | 'Inactive') =>
      this.users.count(status ? { status } : {}).pipe(catchError(() => of(null)));

    if (this.seesCompany()) {
      forkJoin({ active: count('Active'), invited: count('Invited'), suspended: count('Suspended'), inactive: count('Inactive') }).subscribe(
        ({ active, invited, suspended, inactive }) => {
          const blocked = suspended === null || inactive === null ? null : suspended + inactive;
          this.stats.set([
            { label: 'Active people', value: active, icon: 'pi pi-users', tone: 'primary', link: '/users', query: { status: 'Active' } },
            { label: 'Pending invitations', value: invited, icon: 'pi pi-envelope', tone: 'info', link: '/users', query: { status: 'Invited' } },
            { label: 'Suspended or inactive', value: blocked, icon: 'pi pi-ban', tone: 'warn', link: '/users' },
          ]);
          this.statsLoading.set(false);
        },
      );
    } else if (this.seesTeam()) {
      // Team scope: the count includes the manager themselves.
      count().subscribe((total) => {
        this.stats.set([
          { label: 'People in my team', value: total === null ? null : Math.max(total - 1, 0), icon: 'pi pi-users', tone: 'primary', link: '/users' },
        ]);
        this.statsLoading.set(false);
      });
    } else {
      this.statsLoading.set(false);
    }
  }

  /** First steps for a new company, worked out from real data. */
  private loadSetup(): void {
    if (!this.isAdmin()) return;
    const company = this.company();
    forkJoin({
      people: this.users.count().pipe(catchError(() => of(0))),
      roles: this.auth.can('roles.read') ? this.roles.list().pipe(catchError(() => of([]))) : of([]),
    }).subscribe(({ people, roles }) => {
      this.setup.set([
        {
          label: 'Complete the company profile',
          hint: 'Address, contact details and policies such as time zone and working days',
          done: !!(company?.address?.city && company?.email),
          link: '/company',
        },
        { label: 'Invite your first teammate', hint: 'They set their own password', done: people > 1, link: '/users' },
        {
          label: 'Create a custom role',
          hint: 'Shape access to how your company works',
          done: roles.some((role) => !role.isSystem),
          link: '/roles/new',
        },
      ]);
    });
  }
}
