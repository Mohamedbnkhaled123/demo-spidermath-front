import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap, catchError, throwError, finalize } from 'rxjs';
import { AuthService, UserRole } from './auth.service';
import { DeviceFingerprintService } from './device-fingerprint.service';
import { mapRawAuthUserToDto } from './auth-user-mapper.util';
import { SwrCacheService } from '../services/swr-cache.service';

@Injectable({
  providedIn: 'root'
})
export class DemoAuthService {
  private readonly http = inject(HttpClient);
  private readonly authService = inject(AuthService);
  private readonly fingerprintService = inject(DeviceFingerprintService);
  private readonly swrCache = inject(SwrCacheService);
  private readonly router = inject(Router);

  readonly isSwitchingRole = signal<boolean>(false);
  readonly switchingTargetRole = signal<UserRole | null>(null);
  readonly lastError = signal<string | null>(null);

  switchToRole(role: UserRole): Observable<{ success: boolean; data: { token: string; user: any } }> {
    this.isSwitchingRole.set(true);
    this.switchingTargetRole.set(role);
    this.lastError.set(null);

    const deviceUuid = this.fingerprintService.getExistingDeviceUuidSync();
    return this.http
      .post<{ success: boolean; data: { token: string; user: any } }>('/api/v1/auth/demo-login', {
        role,
        deviceUuid
      })
      .pipe(
        tap((res) => {
          if (res?.success && res?.data?.token && res?.data?.user) {
            this.swrCache.clearAll();
            const mappedUser = mapRawAuthUserToDto(res.data.user);
            this.authService.setSession(res.data.token, mappedUser);
            const targetRoute =
              role === 'SUPER_ADMIN' ? '/admin' : role === 'PARENT' ? '/parent' : '/student';
            this.router.navigateByUrl(targetRoute);
          }
        }),
        catchError((err) => {
          const msg =
            err?.error?.error?.message ||
            err?.error?.message ||
            'تعذر تسجيل الدخول حالياً. يرجى المحاولة مرة أخرى.';
          this.lastError.set(msg);
          return throwError(() => err);
        }),
        finalize(() => {
          this.isSwitchingRole.set(false);
          this.switchingTargetRole.set(null);
        })
      );
  }
}
