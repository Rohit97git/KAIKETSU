import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal, DestroyRef } from '@angular/core';
import { OperationsService } from '../modules/operations/operations.service';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { MenuItem } from 'primeng/api';
import { Button } from 'primeng/button';
import { Drawer } from 'primeng/drawer';
import { Menu } from 'primeng/menu';
import { Tooltip } from 'primeng/tooltip';
import { filter } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../core/auth/auth.service';
import { ThemeService } from '../core/ui/theme';
import { UserAvatarComponent } from '../shared/components/user-avatar.component';
import { navigationFor } from './navigation';

@Component({
  selector: 'kai-shell-layout',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, NgTemplateOutlet, Button, Drawer, Menu, Tooltip, UserAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shell-layout.html',
  styleUrl: './shell-layout.scss',
})
export class ShellLayout {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  protected readonly theme = inject(ThemeService);

  protected readonly user = this.auth.user;
  protected readonly company = this.auth.company;
  protected readonly navigation = computed(() => navigationFor(this.auth.permissions()));
  protected readonly drawerOpen = signal(false);
  protected readonly unread = signal(0);
  private readonly operations = inject(OperationsService);
  protected readonly roleNames = computed(() => (this.user()?.roles ?? []).map((role) => role.name).join(', '));

  protected readonly userMenu: MenuItem[] = [
    { label: 'My account', icon: 'pi pi-user', command: () => void this.router.navigate(['/account']) },
    { separator: true },
    { label: 'Sign out', icon: 'pi pi-sign-out', command: () => this.signOut() },
  ];

  constructor() {
    const destroy = inject(DestroyRef);
    const sync = () => this.operations.inbox().subscribe({
      next: box=>this.unread.set(box.unread),error:()=>{}
    });
    sync();
    this.operations.changed.pipe(takeUntilDestroyed()).subscribe(()=>sync());
    void import('socket.io-client').then(({io})=>{
      if(destroy.destroyed)return;
      const socket=io({path:'/api/live', auth:done=>done({token:this.auth.token})});
      socket.on('inbox',()=>this.operations.changed.next());
      socket.on('disconnect',(reason)=>{
        if(!destroy.destroyed&&reason==='io server disconnect')socket.connect();
      });
      destroy.onDestroy(()=>{socket.removeAllListeners();socket.disconnect()});
    });
    // Close the mobile menu after navigating.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.drawerOpen.set(false));
  }

  protected signOut(): void {
    this.auth.logout().subscribe({
      complete: () => void this.router.navigate(['/login']),
      // The local session is cleared either way.
      error: () => void this.router.navigate(['/login']),
    });
  }
}
