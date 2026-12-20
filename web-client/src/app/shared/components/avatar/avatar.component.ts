import { CommonModule } from '@angular/common';
import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-avatar',
  standalone: true,
  imports: [CommonModule],
  template: `
    <span class="avatar avatar-root" [class]="variantClasses()" [attr.aria-label]="name()">
      @if (src()) {
        <img [src]="src()!" [alt]="name()" class="avatar-img" />
      } @else {
        <span class="avatar-initials" aria-hidden="true">{{ initials() }}</span>
      }
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        flex: 0 0 auto;
      }
      .avatar-root {
        display: inline-grid;
        place-items: center;
        flex: 0 0 auto;
        border-radius: 50%;
        overflow: hidden;
        background: linear-gradient(135deg, #6950c9, #3158d5);
        color: #ffffff;
        border: 2px solid var(--surface);
        font-weight: 800;
        user-select: none;
      }
      .avatar-alt {
        background: linear-gradient(130deg, #4b6cb7, #182848);
        color: #ffffff;
      }
      .avatar-warm {
        background: linear-gradient(130deg, #b85d43, #9e3f4d);
        color: #ffffff;
      }
      .avatar-sm {
        width: 35px;
        height: 35px;
        font-size: 12px;
      }
      .avatar-md {
        width: 42px;
        height: 42px;
        font-size: 14px;
      }
      .avatar-lg {
        width: 52px;
        height: 52px;
        font-size: 16px;
      }
      .avatar-xl {
        width: 102px;
        height: 102px;
        font-size: 32px;
        border: 5px solid var(--surface);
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
      @media (max-width: 767px) {
        .avatar-xl {
          width: 78px;
          height: 78px;
          font-size: 22px;
        }
        .avatar-account {
          width: 36px;
          height: 36px;
          font-size: 12px;
        }
      }
    `
  ]
})
export class AvatarComponent {
  readonly src = input<string | null | undefined>(null);
  readonly name = input<string>('User');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly tone = input<'default' | 'alt' | 'warm' | 'auto'>('auto');
  readonly compactMobile = input(false);

  readonly resolvedTone = computed<'default' | 'alt' | 'warm'>(() => {
    const explicit = this.tone();
    if (explicit !== 'auto') return explicit;
    const raw = (this.name() || '').trim().toLowerCase();
    if (!raw) return 'default';
    let sum = 0;
    for (let i = 0; i < raw.length; i++) sum += raw.charCodeAt(i);
    if (raw.includes('alex') || sum % 3 === 1) return 'alt';
    if (raw.includes('jamie') || sum % 3 === 2) return 'warm';
    return 'default';
  });

  readonly variantClasses = computed(() => {
    const toneClass = this.resolvedTone() === 'default' ? '' : `avatar-${this.resolvedTone()} ${this.resolvedTone()}`;
    const mobClass = this.compactMobile() ? 'avatar-account' : '';
    return `avatar-${this.size()} ${toneClass} ${mobClass}`.trim();
  });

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
