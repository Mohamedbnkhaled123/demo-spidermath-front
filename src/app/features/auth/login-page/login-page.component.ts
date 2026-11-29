import { Component, ChangeDetectionStrategy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DemoAuthService } from '../../../core/auth/demo-auth.service';
import { UserRole } from '../../../core/auth/auth.service';
import { LangService } from '../../../core/seo-theme-i18n/lang.service';
import { AppIconComponent, AppIconName } from '../../../shared/components/app-icon/app-icon.component';

interface InstantRoleCard {
  readonly role: UserRole;
  readonly icon: AppIconName;
  readonly titleAr: string;
  readonly titleEn: string;
  readonly subtitleAr: string;
  readonly subtitleEn: string;
  readonly badgeAr: string;
  readonly badgeEn: string;
}

@Component({
  selector: 'app-login-page',
  standalone: true,
  imports: [CommonModule, RouterLink, AppIconComponent],
  templateUrl: './login-page.component.html',
  styleUrl: './login-page.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class LoginPageComponent {
  readonly demoAuth = inject(DemoAuthService);
  readonly langService = inject(LangService);
  readonly errorMessage = signal<string | null>(null);

  readonly roleCards: ReadonlyArray<InstantRoleCard> = [
    {
      role: 'STUDENT',
      icon: 'graduation-cap',
      titleAr: 'الدخول كطالب',
      titleEn: 'Enter as Student',
      subtitleAr: 'الصف الأول الثانوي — المنهج المصري (كود HA1001)',
      subtitleEn: '1st Secondary — Egyptian Curriculum (Code HA1001)',
      badgeAr: 'أولى ثانوي',
      badgeEn: 'Sec 1'
    },
    {
      role: 'PARENT',
      icon: 'shield',
      titleAr: 'الدخول كولي أمر',
      titleEn: 'Enter as Parent',
      subtitleAr: 'متابعة مستوى الطالب، الدرجات، والالتزام بالمحاضرات',
      subtitleEn: 'Track student progress, grades, and lecture completion',
      badgeAr: 'ولي الأمر',
      badgeEn: 'Parent'
    },
    {
      role: 'SUPER_ADMIN',
      icon: 'settings',
      titleAr: 'الدخول كمعلمة (لوحة الإدارة)',
      titleEn: 'Enter as Teacher (Admin Dashboard)',
      subtitleAr: 'إدارة الوحدات، المحاضرات، الكويزات، التصحيح، والاشتراكات',
      subtitleEn: 'Manage units, lectures, quizzes, grading, and subscriptions',
      badgeAr: 'لوحة التحكم',
      badgeEn: 'Admin'
    }
  ];

  enterAsRole(role: UserRole): void {
    if (this.demoAuth.isSwitchingRole()) return;
    this.errorMessage.set(null);
    this.demoAuth.switchToRole(role).subscribe({
      error: (err) => {
        this.errorMessage.set(
          err?.error?.error?.message ||
            err?.error?.message ||
            (this.langService.isArabic()
              ? 'تعذر الدخول حالياً. تأكد من اتصال السيرفر ثم أعد المحاولة.'
              : 'Unable to sign in right now. Please try again.')
        );
      }
    });
  }
}
