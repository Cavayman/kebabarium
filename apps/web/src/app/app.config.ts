import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { type ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter, withNavigationErrorHandler, withComponentInputBinding, withInMemoryScrolling } from '@angular/router';
import { routes } from './app.routes';
import { apiInterceptor } from './core/api.interceptor';
import { provideI18n } from './core/i18n';

// A tab may outlive a release. Retry only a failed lazy import, at most once
// per minute per tab, without replaying an API operation.
export function recoverModule(error:unknown,path:string):void {
  if(!(error instanceof Error) || !/failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i.test(error.message))return;
  try{
    const url=new URL(path,location.origin);
    if(url.origin!==location.origin || !navigator.onLine)return;
    const key='kb.moduleRetryAt';
    if(Date.now()-Number(sessionStorage.getItem(key))<60000)return;
    sessionStorage.setItem(key,String(Date.now()));
    location.replace(url.href);
  }catch{ /* Without a reload guard, leave recovery to the user. */ }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withFetch(), withInterceptors([apiInterceptor])),
    provideRouter(routes, withNavigationErrorHandler(e=>recoverModule(e.error,e.url)), withComponentInputBinding(), withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideI18n(),
  ],
};
