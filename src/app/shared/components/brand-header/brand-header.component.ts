import {
  Component,
  ChangeDetectionStrategy,
  Injector,
  inject,
  signal,
  computed,
  OnDestroy,
  PLATFORM_ID
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Router, RouterLink } from '@angular/router';

import { AppIconComponent } from '../app-icon/app-icon.component';
import { AuthRoleModalComponent } from '../auth-role-modal/auth-role-modal.component';
import { HeaderNotificationsComponent } from './header-notifications/header-notifications.component';
import { HeaderAuthNavComponent } from './header-auth-nav/header-auth-nav.component';
import { HeaderAuthControlsComponent } from './header-auth-controls/header-auth-controls.component';
import { HeaderMobileDrawerComponent } from './header-mobile-drawer/header-mobile-drawer.component';
import { ThemeService } from '../../../core/seo-theme-i18n/theme.service';
import { LangService } from '../../../core/seo-theme-i18n/lang.service';
import { AuthService, UserRole } from '../../../core/auth/auth.service';
import { DemoAuthService } from '../../../core/auth/demo-auth.service';
import { SeoMetaService } from '../../../core/seo-theme-i18n/seo-meta.service';
import { ConfirmDialogService } from '../../../core/services/confirm-dialog.service';
import { ViewTransitionService } from '../../../core/services/view-transition.service';

@Component({
  selector: 'app-brand-header',
  standalone: true,
  imports: [
    RouterLink,
    AppIconComponent,
    AuthRoleModalComponent,
    HeaderNotificationsComponent,
    HeaderAuthNavComponent,
    HeaderAuthControlsComponent,
    HeaderMobileDrawerComponent
  ],
  templateUrl: './brand-header.component.html',
  styleUrl: './brand-header.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class BrandHeaderComponent implements OnDestroy {
  readonly themeService = inject(ThemeService);
  readonly langService = inject(LangService);
  readonly authService = inject(AuthService);
  readonly demoAuth = inject(DemoAuthService);
  readonly confirmDialogService = inject(ConfirmDialogService);
  private readonly injector = inject(Injector);
  private readonly seoMetaService = inject(SeoMetaService);
  private readonly router = inject(Router);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly viewTransition = inject(ViewTransitionService);

  readonly isAuthModalOpen = signal<boolean>(false);
  readonly isMobileMenuOpen = signal<boolean>(false);
  readonly isCopiedToastVisible = signal<boolean>(false);
  readonly headerUnreadCount = signal<number>(0);
  readonly isNotificationsActivated = signal<boolean>(false);
  readonly openNotificationsOnMount = signal<boolean>(false);
  readonly notifToggleCount = signal<number>(0);

  // Dynamic Dashboard / Portal Route & Label
  readonly activePortal = computed(() => {
    const user = this.authService.currentUser();
    if (!user) return null;

    if (user.role === 'SUPER_ADMIN') {
      return {
        route: '/admin',
        label: this.langService.isArabic() ? 'لوحة التحكم' : 'Admin Dashboard'
      };
    }

    if (user.role === 'PARENT') {
      return {
        route: '/parent',
        label: this.langService.isArabic() ? 'لوحة التحكم' : 'Parent Dashboard'
      };
    }

    if (user.role === 'STUDENT') {
      if (this.authService.isPendingDeviceApproval()) {
        return {
          route: '/device-pending',
          label: this.langService.isArabic() ? 'اعتماد الجهاز' : 'Device Pending'
        };
      }
      return {
        route: '/student',
        label: this.langService.isArabic() ? 'لوحة التحكم' : 'Student Dashboard'
      };
    }

    return {
      route: '/',
      label: this.langService.isArabic() ? 'لوحة التحكم' : 'Dashboard'
    };
  });

  ngOnDestroy(): void {}

  onNavLogoClick(event?: Event): void {
    if (event) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.closeMobileMenu();
    const target = this.activePortal() ? this.activePortal()!.route : '/';
    this.router.navigateByUrl(target);
  }

  switchDemoRole(role: UserRole): void {
    if (this.demoAuth.isSwitchingRole() || this.authService.currentRole() === role) return;
    this.closeMobileMenu();
    this.demoAuth.switchToRole(role).subscribe();
  }

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }

  toggleLanguage(): void {
    this.langService.toggleLanguage((lang) => {
      const currentUrl = (this.router.url || '').split('#')[0];
      if (currentUrl === '' || currentUrl === '/' || currentUrl.startsWith('/?') || currentUrl.startsWith('/landing')) {
        this.seoMetaService.setDefaultPlatformSeo(lang);
      }
    });
  }

  toggleMobileMenu(): void {
    this.viewTransition.run(() => this.isMobileMenuOpen.update(v => !v));
  }

  closeMobileMenu(): void {
    if (!this.isMobileMenuOpen()) return;
    this.viewTransition.run(() => this.isMobileMenuOpen.set(false));
  }

  openAuthModal(): void {
    this.viewTransition.run(() => {
      this.isAuthModalOpen.set(true);
      this.isMobileMenuOpen.set(false);
    });
  }

  toggleNotifications(): void {
    this.closeMobileMenu();
    if (!this.authService.isAuthenticated() && !this.isNotificationsActivated()) {
      this.openNotificationsOnMount.set(true);
      this.isNotificationsActivated.set(true);
      return;
    }
    this.notifToggleCount.update(c => c + 1);
  }

  copyHaCode(code: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    if (isPlatformBrowser(this.platformId) && navigator.clipboard) {
      navigator.clipboard.writeText(code).then(() => {
        this.isCopiedToastVisible.set(true);
        setTimeout(() => this.isCopiedToastVisible.set(false), 2500);
      });
    }
  }

  navigateToSection(sectionId: string): void {
    this.closeMobileMenu();
    if (!isPlatformBrowser(this.platformId)) return;

    if (this.router.url === '/' || this.router.url.startsWith('/?')) {
      const el = document.getElementById(sectionId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
    }
    this.router.navigate(['/'], { fragment: sectionId });
  }

  async logout(): Promise<void> {
    this.closeMobileMenu();

    const confirmed = await this.confirmDialogService.confirm({
      title: this.langService.isArabic() ? 'تسجيل الخروج' : 'Logout',
      message: this.langService.isArabic()
        ? 'تسجيل الخروج؟'
        : 'Log out?',
      confirmLabel: this.langService.isArabic() ? 'خروج' : 'Log Out',
      cancelLabel: this.langService.isArabic() ? 'إلغاء' : 'Cancel',
      isDestructive: true,
      icon: 'log-out'
    });

    if (confirmed) {
      try {
        const { NotificationsService } = await import('../../../core/services/notifications.service');
        const notifSvc = this.injector.get(NotificationsService, null);
        if (notifSvc) {
          notifSvc.closeDropdown();
          await notifSvc.cleanupPushOnLogout();
        }
      } catch {
        // Never block logout
      }
      this.authService.clearSession('/');
    }
  }
}
