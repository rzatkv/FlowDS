import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter, withHashLocation } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { isDevMode } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { App } from './app/app';
import { routes } from './app/app.routes';
import { authInterceptor } from './app/core/auth';
import { demoInterceptor, isDemo } from './app/core/demo';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

bootstrapApplication(App, {
  providers: [
    // Demo (GitHub Pages static hosting) uses hash routing so deep
    // links and refresh work without a server SPA fallback.
    provideRouter(routes, ...(isDemo ? [withHashLocation()] : [])),
    provideHttpClient(withInterceptors([demoInterceptor, authInterceptor])),
    // Angular Material (MIT) drives toasts/progress; PrimeNG 22 was
    // rejected: it demands a PrimeUI license key and shows an
    // "Invalid PrimeUI License" banner without one.
    provideAnimationsAsync(),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode() && !isDemo,
      registrationStrategy: 'registerImmediately',
    }),
  ],
}).catch((err: unknown) => console.error(err));
