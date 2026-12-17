export interface DatabaseHealthInfo {
  connected: boolean;
  provider: string;
  databaseName?: string | null;
  message?: string | null;
}

export interface ServiceHealthResponse {
  service: string;
  status: string;
  timestampUtc: string;
  database?: DatabaseHealthInfo | null;
}

export interface ServiceStatusResponse {
  service: string;
  version: string;
  environment: string;
  status: string;
  timestampUtc: string;
  database: DatabaseHealthInfo;
  foundationRecordCount: number;
  authConfigurationReady: boolean;
}

export interface DownstreamServiceHealth {
  name: string;
  clusterId: string;
  routePrefix: string;
  baseAddress: string;
  status: string;
  reachable: boolean;
  database?: DatabaseHealthInfo | null;
}

export interface GatewayStatusResponse {
  service: string;
  version: string;
  environment: string;
  status: string;
  timestampUtc: string;
  downstreamServices: DownstreamServiceHealth[];
}

export interface FoundationSnapshot {
  gateway: GatewayStatusResponse | null;
  identity: ServiceStatusResponse | null;
  social: ServiceStatusResponse | null;
  errorMessage: string | null;
}
