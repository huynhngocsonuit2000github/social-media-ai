import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { ArchitectureComponent } from './features/architecture/architecture.component';
import { LoginComponent } from './features/auth/login.component';
import { RegisterComponent } from './features/auth/register.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';
import { FeedComponent } from './features/feed/feed.component';
import { FriendsComponent } from './features/friends/friends.component';
import { NotificationsComponent } from './features/notifications/notifications.component';
import { ProfileComponent } from './features/profile/profile.component';
import { SearchComponent } from './features/search/search.component';

export const routes: Routes = [
  {
    path: '',
    component: DashboardComponent,
    title: 'Platform Status | Social Media'
  },
  {
    path: 'feed',
    component: FeedComponent,
    title: 'News Feed | Social Media'
  },
  {
    path: 'search',
    component: SearchComponent,
    title: 'Search | Social Media'
  },
  {
    path: 'architecture',
    component: ArchitectureComponent,
    title: 'Architecture | Social Media'
  },
  {
    path: 'login',
    component: LoginComponent,
    title: 'Sign In | Social Media'
  },
  {
    path: 'register',
    component: RegisterComponent,
    title: 'Create Account | Social Media'
  },
  {
    path: 'notifications',
    component: NotificationsComponent,
    canActivate: [authGuard],
    title: 'Notifications | Social Media'
  },
  {
    path: 'friends',
    component: FriendsComponent,
    canActivate: [authGuard],
    title: 'Friends | Social Media'
  },
  {
    path: 'profile',
    component: ProfileComponent,
    canActivate: [authGuard],
    title: 'Profile | Social Media'
  },
  {
    path: 'users/:id',
    component: ProfileComponent,
    title: 'User Profile | Social Media'
  },
  {
    path: '**',
    redirectTo: ''
  }
];
