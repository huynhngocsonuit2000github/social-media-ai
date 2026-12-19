import { CommonModule } from '@angular/common';
import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-skeleton',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="skeleton-stack" aria-busy="true" aria-label="Loading content">
      @for (item of items(); track item) {
        @if (variant() === 'post') {
          <div class="skeleton-card">
            <div class="skeleton-row">
              <span class="skeleton-line skeleton-avatar"></span>
              <div class="skeleton-meta">
                <span class="skeleton-line skeleton-title"></span>
                <span class="skeleton-line skeleton-subtitle"></span>
              </div>
            </div>
            <span class="skeleton-line skeleton-body"></span>
            <span class="skeleton-line skeleton-body short"></span>
          </div>
        } @else if (variant() === 'notification') {
          <div class="skeleton-card compact">
            <div class="skeleton-row">
              <span class="skeleton-line skeleton-avatar sm"></span>
              <div class="skeleton-meta">
                <span class="skeleton-line skeleton-body"></span>
                <span class="skeleton-line skeleton-subtitle"></span>
              </div>
            </div>
          </div>
        } @else {
          <div class="skeleton-card">
            <span class="skeleton-line skeleton-title"></span>
            <span class="skeleton-line skeleton-body"></span>
          </div>
        }
      }
    </div>
  `,
  styles: [
    `
      .skeleton-stack {
        display: flex;
        flex-direction: column;
        gap: 0.85rem;
      }
      .skeleton-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-card);
        padding: 1rem;
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .skeleton-card.compact {
        padding: 0.85rem 1rem;
      }
      .skeleton-row {
        display: flex;
        align-items: center;
        gap: 0.75rem;
      }
      .skeleton-avatar {
        width: 42px;
        height: 42px;
        border-radius: var(--radius-full);
        flex-shrink: 0;
      }
      .skeleton-avatar.sm {
        width: 34px;
        height: 34px;
      }
      .skeleton-meta {
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
      }
      .skeleton-title {
        height: 14px;
        width: 42%;
      }
      .skeleton-subtitle {
        height: 11px;
        width: 28%;
      }
      .skeleton-body {
        height: 13px;
        width: 100%;
      }
      .skeleton-body.short {
        width: 68%;
      }
    `
  ]
})
export class SkeletonComponent {
  readonly variant = input<'post' | 'notification' | 'card'>('post');
  readonly count = input<number>(3);

  readonly items = computed(() =>
    Array.from({ length: Math.max(1, this.count()) }, (_, index) => index)
  );
}
