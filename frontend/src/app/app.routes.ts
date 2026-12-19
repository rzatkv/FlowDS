import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { Auth } from './core/auth';
import { Shell } from './shell';
import { LoginPage } from './pages/login';
import { DashboardPage } from './pages/dashboard';
import { DevicesPage } from './pages/devices';
import { AlertsPage, EmailTemplatesPage, MonitorsPage, PurchasesPage, StatsPage } from './pages/monitors';
import { CustomerControlPage, CustomerTrafficPage, CustomersPage } from './pages/customers';
import { ServiceControlPage, ServiceTrafficPage, ServicesPage } from './pages/services';
import { ApiDocsPage, ApiKeysPage, ApiRolesPage } from './pages/apis';
import { AdminLogsPage, ApiLogsPage, SystemLogsPage, TerminalLogsPage } from './pages/logs';
import { StaffPage, StaffRolesPage } from './pages/staff';
import { ProfilePage, SettingsPage } from './pages/settings';
import { AboutPage, HelpPage } from './pages/help';
import { EventsPage } from './pages/events';

const authGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);
  return auth.loggedIn ? true : router.createUrlTree(['/login']);
};

export const routes: Routes = [
  { path: 'login', component: LoginPage },
  {
    path: '', component: Shell, canActivate: [authGuard],
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      { path: 'dashboard', component: DashboardPage },
      { path: 'devices', component: DevicesPage },
      { path: 'monitors', component: MonitorsPage },
      { path: 'purchases', component: PurchasesPage },
      { path: 'stats', component: StatsPage },
      { path: 'alerts', component: AlertsPage },
      { path: 'email-templates', component: EmailTemplatesPage },
      { path: 'customers', component: CustomersPage },
      { path: 'customers/control', component: CustomerControlPage },
      { path: 'customers/traffic', component: CustomerTrafficPage },
      { path: 'services', component: ServicesPage },
      { path: 'services/control', component: ServiceControlPage },
      { path: 'services/traffic', component: ServiceTrafficPage },
      { path: 'api/keys', component: ApiKeysPage },
      { path: 'api/roles', component: ApiRolesPage },
      { path: 'api/docs', component: ApiDocsPage },
      { path: 'logs/system', component: SystemLogsPage },
      { path: 'logs/terminal', component: TerminalLogsPage },
      { path: 'logs/api', component: ApiLogsPage },
      { path: 'logs/admin', component: AdminLogsPage },
      { path: 'staff', component: StaffPage },
      { path: 'staff/roles', component: StaffRolesPage },
      { path: 'settings', component: SettingsPage },
      { path: 'profile', component: ProfilePage },
      { path: 'events', component: EventsPage },
      { path: 'help', component: HelpPage },
      { path: 'about', component: AboutPage },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
