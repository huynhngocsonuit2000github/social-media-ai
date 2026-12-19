import { CommonModule } from '@angular/common';
import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-avatar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="avatar-root" [class]="sizeClass()" [attr.aria-label]="name()">
      @if (src()) {
        <img [src]="src()!" [alt]="name()" class="avatar-img" />
      } @else {
        <span class="avatar-initials" aria-hidden="true">{{ initials() }}</span>
      }
    </span>
  `,
  styles: [
    `
      .avatar-root {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        border-radius: var(--radius-full);
        overflow: hidden;
        background: var(--accent-soft);
        color: var(--accent);
        font-weight: 700;
        flex-shrink: 0;
        user-select: none;
        border: 1px solid var(--border-subtle);
      }
      .avatar-sm {
        width: 32px;
        height: 32px;
        font-size: 0.78rem;
      }
      .avatar-md {
        width: 40px;
        height: 40px;
        font-size: 0.9rem;
      }
      .avatar-lg {
        width: 64px;
        height: 64px;
        font-size: 1.25rem;
      }
      .avatar-xl {
        width: 92px;
        height: 92px;
        font-size: 1.75rem;
        border: 4px solid var(--bg-surface);
        box-shadow: var(--shadow-sm);
      }
      .avatar-img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        display: block;
      }
      .avatar-initials {
        line-height: 1;
      }
    `
  ]
})
export class AvatarComponent {
  readonly src = input<string | null | undefined>(null);
  readonly name = input<string>('User');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');

  readonly sizeClass = computed(() => `avatar-${this.size()}`);

  readonly initials = computed(() => {
    const parts = this.name().trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) {
      return 'U';
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  });
}
