import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FoundationSnapshot } from '../models/foundation.models';
import { GatewayStatusService } from './gateway-status.service';

describe('GatewayStatusService', () => {
  let service: GatewayStatusService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(GatewayStatusService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should aggregate gateway, identity, and social status through /api routes', () => {
    let snapshot: FoundationSnapshot | undefined;

    service.loadFoundationSnapshot().subscribe((result) => {
      snapshot = result;
    });

    const gwReq = httpMock.expectOne('/api/gateway/status');
    const idReq = httpMock.expectOne('/api/identity/status');
    const socReq = httpMock.expectOne('/api/social/status');

    expect(gwReq.request.method).toBe('GET');
    expect(idReq.request.method).toBe('GET');
    expect(socReq.request.method).toBe('GET');

    gwReq.flush({
      service: 'api-gateway',
      version: '1.0.0-foundation',
      environment: 'Production',
      status: 'Healthy',
      timestampUtc: '2026-01-01T00:00:00Z',
      downstreamServices: []
    });

    idReq.flush({
      service: 'identity-service',
      version: '1.0.0-foundation',
      environment: 'Production',
      status: 'Healthy',
      timestampUtc: '2026-01-01T00:00:00Z',
      database: { connected: true, provider: 'Npgsql', databaseName: 'identity_db' },
      foundationRecordCount: 1,
      authConfigurationReady: false
    });

    socReq.flush({
      service: 'social-service',
      version: '1.0.0-foundation',
      environment: 'Production',
      status: 'Healthy',
      timestampUtc: '2026-01-01T00:00:00Z',
      database: { connected: true, provider: 'Npgsql', databaseName: 'social_db' },
      foundationRecordCount: 1,
      authConfigurationReady: true
    });

    expect(snapshot).toBeDefined();
    expect(snapshot?.gateway?.status).toBe('Healthy');
    expect(snapshot?.identity?.database.connected).toBe(true);
    expect(snapshot?.social?.database.connected).toBe(true);
    expect(snapshot?.errorMessage).toBeNull();
  });
});
