import { CommonModule } from '@angular/common';
import { Component, input } from '@angular/core';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="empty-card" [class.embedded]="embedded()">
      <div class="empty-badge" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="empty-icon">
          <circle cx="12" cy="12" r="9" />
          <path d="M9 10h.01M15 10h.01M9.5 15a4 4 0 0 1 5 0" stroke-linecap="round" />
        </svg>
      </div>
      <h2 class="empty-title">{{ title() }}</h2>
      @if (message()) {
        <p class="empty-message">{{ message() }}</p>
      }
      <ng-content />
    </div>
  `,
  styles: [
    `
      .empty-card {
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-card);
        padding: 2rem 1.5rem;
        text-align: center;
      }
      .empty-card.embedded {
        background: transparent;
        border: 0;
        border-radius: 0;
        box-shadow: none;
        padding: 2.25rem 1rem;
      }
      .empty-badge {
        width: 44px;
        height: 44px;
        margin: 0 auto 0.75rem;
        border-radius: var(--radius-full);
        background: var(--bg-subtle);
        color: var(--text-muted);
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .empty-icon {
        width: 22px;
        height: 22px;
      }
      .empty-title {
        margin: 0;
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--text-primary);
      }
      .empty-message {
        margin: 0.4rem auto 0;
        max-width: 42ch;
        color: var(--text-secondary);
        font-size: 0.92rem;
      }
    `
  ]
})
export class EmptyStateComponent {
  readonly title = input.required<string>();
  readonly message = input<string>('');
  readonly embedded = input<boolean>(false);
}
