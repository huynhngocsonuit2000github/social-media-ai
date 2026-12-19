import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/services/auth.service';
import { ThemeService } from './core/services/theme.service';
import { AvatarComponent } from './shared/components/avatar/avatar.component';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [FormsModule, RouterOutlet, RouterLink, RouterLinkActive, AvatarComponent],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  readonly appTitle = 'Social Media AI';
  readonly authService = inject(AuthService);
  readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);

  searchQuery = '';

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
}
