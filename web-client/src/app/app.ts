import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, debounceTime } from 'rxjs';
import { FriendUserResponse } from './core/models/friend.models';
import { NotificationResponse } from './core/models/post.models';
import { AuthService } from './core/services/auth.service';
import { FriendService } from './core/services/friend.service';
import { NotificationService } from './core/services/notification.service';
import { ThemeService } from './core/services/theme.service';
import { AvatarComponent } from './shared/components/avatar/avatar.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterOutlet, RouterLink, RouterLinkActive, AvatarComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit {
  readonly appTitle = 'Social Media';
  readonly authService = inject(AuthService);
  readonly themeService = inject(ThemeService);
  private readonly friendService = inject(FriendService, { optional: true });
  private readonly notificationService = inject(NotificationService, { optional: true });
  private readonly router = inject(Router);

  searchQuery = '';
  readonly railFriends = signal<FriendUserResponse[]>([]);
  readonly railNotifications = signal<NotificationResponse[]>([]);
  readonly unreadNotificationCount = signal(0);
  readonly currentUrl = signal(this.router.url || '/');
  readonly isAuthRoute = computed(() => {
    const path = (this.currentUrl() || '/').split('?')[0].split('#')[0];
    return path === '/login' || path === '/register' || path === '/registration';
  });

  constructor() {
    this.router.events
      ?.pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed()
      )
      .subscribe((event) => {
        this.currentUrl.set(event.urlAfterRedirects || event.url);
      });

    this.notificationService?.notificationsChanged$
      ?.pipe(debounceTime(150), takeUntilDestroyed())
      .subscribe(() => {
        if (this.authService.isAuthenticated()) {
          this.loadNotificationsContext();
        }
      });

    effect(() => {
      const authed = this.authService.isAuthenticated();
      if (authed) {
        this.loadRailContext();
      } else {
        this.railFriends.set([]);
        this.railNotifications.set([]);
        this.unreadNotificationCount.set(0);
      }
    });
  }

  ngOnInit(): void {
    if (typeof this.authService.validateSession === 'function') {
      this.authService.validateSession();
    }
  }

  firstName(displayName: string | null | undefined, username: string | null | undefined): string {
    const raw = (displayName || username || 'Account').trim();
    return raw.split(/\s+/)[0] || raw;
  }

  submitQuickSearch(): void {
    const trimmed = this.searchQuery.trim();
    if (!trimmed) {
      void this.router.navigate(['/search']);
      return;
    }

    void this.router.navigate(['/search'], {
      queryParams: { q: trimmed, page: 1 }
    });
  }

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  logout(): void {
    this.authService.logout();
    void this.router.navigate(['/login']);
  }

  private loadRailContext(): void {
    this.friendService?.getFriends?.()?.subscribe({
      next: (res) => this.railFriends.set((res?.friends ?? []).slice(0, 3)),
      error: () => this.railFriends.set([])
    });

    this.loadNotificationsContext();
  }

  private loadNotificationsContext(): void {
    this.notificationService?.getNotifications?.()?.subscribe({
      next: (res) => {
        const items = res?.notifications ?? [];
        this.railNotifications.set(items.slice(0, 2));
        this.unreadNotificationCount.set(
          typeof res?.unreadCount === 'number'
            ? res.unreadCount
            : items.filter((n) => !n.isRead).length
        );
      },
      error: () => {
        this.railNotifications.set([]);
        this.unreadNotificationCount.set(0);
      }
    });
  }
}
