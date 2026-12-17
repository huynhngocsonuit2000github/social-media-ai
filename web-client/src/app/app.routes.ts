import { Routes } from '@angular/router';
import { ArchitectureComponent } from './features/architecture/architecture.component';
import { DashboardComponent } from './features/dashboard/dashboard.component';

export const routes: Routes = [
  {
    path: '',
    component: DashboardComponent,
    title: 'Platform Status | Social Media'
  },
  {
    path: 'architecture',
    component: ArchitectureComponent,
    title: 'Architecture | Social Media'
  },
  {
    path: '**',
    redirectTo: ''
  }
];
