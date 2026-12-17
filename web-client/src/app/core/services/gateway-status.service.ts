import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, catchError, forkJoin, map, of } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  FoundationSnapshot,
  GatewayStatusResponse,
  ServiceHealthResponse,
  ServiceStatusResponse
} from '../models/foundation.models';

@Injectable({
  providedIn: 'root'
})
export class GatewayStatusService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = environment.apiBaseUrl.replace(/\/+$/, '');

  getGatewayHealth(): Observable<ServiceHealthResponse> {
    return this.http.get<ServiceHealthResponse>(`${this.apiBaseUrl}/health`);
  }

  getGatewayStatus(): Observable<GatewayStatusResponse> {
    return this.http.get<GatewayStatusResponse>(`${this.apiBaseUrl}/gateway/status`);
  }

  getIdentityStatus(): Observable<ServiceStatusResponse> {
    return this.http.get<ServiceStatusResponse>(`${this.apiBaseUrl}/identity/status`);
  }

  getSocialStatus(): Observable<ServiceStatusResponse> {
    return this.http.get<ServiceStatusResponse>(`${this.apiBaseUrl}/social/status`);
  }

  loadFoundationSnapshot(): Observable<FoundationSnapshot> {
    const errors: string[] = [];

    return forkJoin({
      gateway: this.getGatewayStatus().pipe(
        catchError(() => {
          errors.push('API Gateway is unreachable.');
          return of(null);
        })
      ),
      identity: this.getIdentityStatus().pipe(
        catchError(() => {
          errors.push('Identity Service route (/api/identity/status) is unreachable.');
          return of(null);
        })
      ),
      social: this.getSocialStatus().pipe(
        catchError(() => {
          errors.push('Social Service route (/api/social/status) is unreachable.');
          return of(null);
        })
      )
    }).pipe(
      map((result) => ({
        gateway: result.gateway,
        identity: result.identity,
        social: result.social,
        errorMessage: errors.length > 0 ? errors.join(' ') : null
      }))
    );
  }
}
