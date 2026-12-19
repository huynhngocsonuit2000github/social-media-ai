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
        background: #d3e5eb;
        color: #244959;
        font-weight: 700;
        user-select: none;
      }
      .avatar-alt {
        background: #e6d9ed;
        color: #683f78;
      }
      .avatar-warm {
        background: #f1dfbf;
        color: #704f23;
      }
      .avatar-sm {
        width: 36px;
        height: 36px;
        font-size: 12px;
      }
      .avatar-md {
        width: 44px;
        height: 44px;
        font-size: 15px;
      }
      .avatar-lg {
        width: 52px;
        height: 52px;
        font-size: 15px;
      }
      .avatar-xl {
        width: 84px;
        height: 84px;
        font-size: 26px;
        border: 4px solid var(--surface);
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
