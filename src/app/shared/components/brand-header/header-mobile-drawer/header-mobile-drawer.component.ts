import { Component, ChangeDetectionStrategy, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AppIconComponent } from '../../app-icon/app-icon.component';
import { ClickOutsideDirective } from '../../../directives/click-outside.directive';
import { AuthService, UserRole } from '../../../../core/auth/auth.service';
import { LangService } from '../../../../core/seo-theme-i18n/lang.service';
import { ThemeService } from '../../../../core/seo-theme-i18n/theme.service';
import type { IHeaderActivePortal } from '../header-auth-controls/header-auth-controls.component';

@Component({
  selector: 'app-header-mobile-drawer',
  standalone: true,
  imports: [RouterLink, AppIconComponent, ClickOutsideDirective],
  templateUrl: './header-mobile-drawer.component.html',
  styleUrl: './header-mobile-drawer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class HeaderMobileDrawerComponent {
  readonly authService = inject(AuthService);
  readonly langService = inject(LangService);
  readonly themeService = inject(ThemeService);

  readonly isOpen = input<boolean>(false);
  readonly headerUnreadCount = input<number>(0);
  readonly activePortal = input<IHeaderActivePortal | null>(null);

  readonly closed = output<void>();
  readonly toggleLanguageRequested = output<void>();
  readonly toggleThemeRequested = output<void>();
  readonly toggleNotificationsRequested = output<void>();
  readonly navigateSectionRequested = output<string>();
  readonly switchRoleRequested = output<UserRole>();
  readonly logoutRequested = output<void>();
}
