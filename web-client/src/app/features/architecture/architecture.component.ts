import { Component } from '@angular/core';

interface RouteMappingRow {
  pathPrefix: string;
  clusterId: string;
  targetService: string;
  database: string;
}

@Component({
  selector: 'app-architecture',
  standalone: true,
  template: `
    <section class="arch-panel">
      <h1>Microservices Topology &amp; Gateway Routing</h1>
      <p class="lead">
        All browser API traffic flows through the Angular client to the YARP API Gateway, which routes requests to independent .NET 10 services with isolated PostgreSQL databases.
      </p>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Gateway Path</th>
              <th>YARP Cluster</th>
              <th>Upstream Service</th>
              <th>Owned Database</th>
            </tr>
          </thead>
          <tbody>
            @for (route of routes; track route.pathPrefix) {
              <tr>
                <td><code>{{ route.pathPrefix }}</code></td>
                <td><code>{{ route.clusterId }}</code></td>
                <td>{{ route.targetService }}</td>
                <td><code>{{ route.database }}</code></td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: [
    `
      .arch-panel {
        background: var(--bg-surface);
        border: 1px solid var(--border-color);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow);
        padding: 1.5rem;
      }
      .arch-panel h1 {
        margin: 0 0 0.5rem;
        font-size: 1.4rem;
      }
      .lead {
        margin: 0 0 1.25rem;
        color: var(--text-secondary);
      }
      .table-wrap {
        overflow-x: auto;
      }
      table {
        width: 100%;
        border-collapse: collapse;
        font-size: 0.92rem;
      }
      th,
      td {
        text-align: left;
        padding: 0.7rem 0.75rem;
        border-bottom: 1px solid var(--border-color);
      }
      th {
        background: var(--bg-subtle);
        color: var(--text-secondary);
      }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      }
    `
  ]
})
export class ArchitectureComponent {
  readonly routes: RouteMappingRow[] = [
    {
      pathPrefix: '/api/identity/**',
      clusterId: 'identity-cluster',
      targetService: 'IdentityService (.NET 10)',
      database: 'identity_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/auth/**',
      clusterId: 'identity-cluster',
      targetService: 'IdentityService (.NET 10)',
      database: 'identity_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/users/**',
      clusterId: 'identity-cluster',
      targetService: 'IdentityService (.NET 10)',
      database: 'identity_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/friends/**',
      clusterId: 'identity-cluster',
      targetService: 'IdentityService (.NET 10)',
      database: 'identity_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/social/**',
      clusterId: 'social-cluster',
      targetService: 'SocialService (.NET 10)',
      database: 'social_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/posts/**',
      clusterId: 'social-cluster',
      targetService: 'SocialService (.NET 10)',
      database: 'social_db (PostgreSQL)'
    },
    {
      pathPrefix: '/api/notifications/**',
      clusterId: 'social-cluster',
      targetService: 'SocialService (.NET 10)',
      database: 'social_db (PostgreSQL)'
    }
  ];
}
