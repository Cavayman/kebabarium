import { inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { Router, type CanMatchFn } from '@angular/router';
import { filter, map, take } from 'rxjs';
import { AuthUiStore } from './auth-ui.store';
import { AuthStore } from './auth.store';

function whenLoaded(check: (s: AuthStore) => boolean, offerLogin = false): CanMatchFn {
  return () => {
    const auth = inject(AuthStore);
    const router = inject(Router);
    const ui = inject(AuthUiStore);
    return toObservable(auth.loaded).pipe(
      filter(Boolean),
      take(1),
      map(() => {
        if (check(auth)) return true;
        if (offerLogin) ui.loginOpen.set(true);
        return router.parseUrl('/');
      }),
    );
  };
}

export const authGuard = whenLoaded((s) => s.me() != null, true);
/** UX only — every admin endpoint is enforced server-side. */
export const adminGuard = whenLoaded((s) => s.isAdmin());
