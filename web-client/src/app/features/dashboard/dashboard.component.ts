import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FoundationSnapshot } from '../../core/models/foundation.models';
import { GatewayStatusService } from '../../core/services/gateway-status.service';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css'
})
export class DashboardComponent implements OnInit {
  private readonly gatewayStatusService = inject(GatewayStatusService);

  readonly loading = signal<boolean>(false);
  readonly snapshot = signal<FoundationSnapshot | null>(null);
  readonly lastCheckedUtc = signal<string | null>(null);

  readonly gatewayStatusBadge = computed(() => {
    const status = this.snapshot()?.gateway?.status;
    return status ?? 'Unreachable';
  });

  ngOnInit(): void {
    this.refreshStatus();
  }

  refreshStatus(): void {
    this.loading.set(true);
    this.gatewayStatusService.loadFoundationSnapshot().subscribe({
      next: (result) => {
        this.snapshot.set(result);
        this.lastCheckedUtc.set(new Date().toISOString());
        this.loading.set(false);
      },
      error: () => {
        this.snapshot.set({
          gateway: null,
          identity: null,
          social: null,
          errorMessage: 'Failed to query gateway status.'
        });
        this.loading.set(false);
      }
    });
  }

  statusTone(status: string | undefined | null): 'ok' | 'warn' | 'err' {
    if (!status) {
      return 'err';
    }
    const normalized = status.toLowerCase();
    if (normalized === 'healthy') {
      return 'ok';
    }
    if (normalized === 'degraded') {
      return 'warn';
    }
    return 'err';
  }
}
