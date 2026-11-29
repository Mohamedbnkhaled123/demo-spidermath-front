import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { mapBackendExtractionSource } from '@core/models';
import {
  AcademicTermCode,
  CurriculumCode,
  curriculumHasTerms
} from '../../../core/constants/curriculum-tree.constant';
import {
  AssessmentAdminItem,
  CmsConfigAdminItem,
  LeadAdminItem,
  LectureAdminItem,
  PendingDeviceRequest,
  PendingEssayGrading,
  StudentAdminSummary,
  UnitPackageAdminItem
} from '../super-admin-dashboard.models';
import { isNonAdminStudentRecord } from '../shared/admin-math-answer.util';
import { LangService } from '../../../core/seo-theme-i18n/lang.service';

export const DEFAULT_ADMIN_CMS_CONFIG: CmsConfigAdminItem = {
  heroHeadlineAr: 'تعلم الرياضيات بأعلى المعايير الهندسية مع المهندسة هبة عبد الوهاب',
  heroSubheadlineAr:
    'منصة تفاعلية مخصصة للثانوية العامة والأنظمة الدولية بنظام حماية متطور واستراتيجيات ديسموس البيانية.',
  heroVideoUrl: '',
  announcementBannerText: 'خصم 20% لفترة محدودة على اشتراك باقات الترم الأول بمناسبة تدشين المنصة',
  isAnnouncementActive: true,
  supportWhatsapp: '01012345678',
  supportTelegram: '',
  facebookUrl: '',
  youtubeUrl: '',
  activeAcademicYear: '2026 / 2027',
  activeAcademicTerm: 'TERM_1',
  landingUnitIds: [],
  hallOfFameBadgeAr: 'لوحة الشرف • أبطال الرياضيات',
  hallOfFameBadgeEn: 'Hall of Fame • Top Math Masters',
  hallOfFameTitleAr: 'لوحة الشرف والتفوق الأكاديمي',
  hallOfFameTitleEn: 'Academic Hall of Fame & Honor Roll',
  hallOfFameSubtitleAr: 'نخبة طلابنا الذين حققوا العلامات الكاملة وأعلى مراتب التميز والذكاء الرياضي.',
  hallOfFameSubtitleEn:
    'Elite students who achieved perfect scores and mathematical excellence across all academic curricula.',
  honorBoardList: []
};

export interface HydratedUnitContents {
  lectures: LectureAdminItem[];
  assessments: AssessmentAdminItem[];
}

@Injectable({ providedIn: 'root' })
export class AdminDashboardDataService {
  private readonly http = inject(HttpClient);
  private readonly langService = inject(LangService);

  private get activeLocale(): string {
    return this.langService.isArabic() ? 'ar-EG' : 'en-US';
  }

  fetchActiveGrades(): Observable<string[]> {
    return this.http.get<{ success: boolean; data: any }>('/api/v1/public/active-grades').pipe(
      map((res) => (Array.isArray(res?.data?.activeGrades) ? res.data.activeGrades : [])),
      catchError(() => of([]))
    );
  }

  fetchStudents(): Observable<StudentAdminSummary[] | null> {
    return this.http.get<{ success: boolean; data: any[] }>('/api/v1/admin/users/students').pipe(
      map((res) => {
        if (!Array.isArray(res?.data)) return null;
        return res.data
          .filter((u) => isNonAdminStudentRecord(u))
          .map((u) => this.mapStudentSummary(u));
      }),
      catchError(() => of(null))
    );
  }

  fetchPendingDevices(): Observable<PendingDeviceRequest[] | null> {
    return this.http.get<{ success: boolean; data: any[] }>('/api/v1/admin/device-requests').pipe(
      map((res) => {
        if (!Array.isArray(res?.data)) return null;
        return res.data.map((d) => ({
          id: d._id,
          studentName: d.full_name,
          haCode: d.student_code,
          curriculum: d.curriculum || 'المنهج المصري',
          deviceInfo: d.pending_device_req?.device_type || 'Windows PC',
          ipAddress: d.pending_device_req?.ip_address || '127.0.0.1',
          requestedAt: new Date(d.pending_device_req?.requested_at || d.createdAt).toLocaleTimeString(
            this.activeLocale
          ),
          status: d.pending_device_req?.status || 'PENDING'
        }));
      }),
      catchError(() => of(null))
    );
  }

  fetchPendingGradingQueue(): Observable<PendingEssayGrading[]> {
    return this.http
      .get<{ success: boolean; data: any }>('/api/v1/admin/submissions/pending-review')
      .pipe(
        map((res) => {
          const rawSubmissions: any[] = Array.isArray(res?.data)
            ? res.data
            : (res?.data?.submissions ?? []);
          return this.mapPendingSubmissions(rawSubmissions || []);
        }),
        catchError(() => of([]))
      );
  }

  fetchUnits(
    curriculum: CurriculumCode,
    gradeLevel: string,
    term: AcademicTermCode,
    existingUnits: UnitPackageAdminItem[] = [],
    cachedUnits: UnitPackageAdminItem[] | null = null
  ): Observable<UnitPackageAdminItem[]> {
    const termQuery = curriculumHasTerms(curriculum) ? `&term=${term}` : '';
    const params = `curriculum=${curriculum}&gradeLevel=${gradeLevel}${termQuery}`;
    return this.http.get<{ success: boolean; data: any[] }>(`/api/v1/units?${params}`).pipe(
      map((res) => {
        if (!Array.isArray(res?.data)) return [];
        return res.data
          .map((u: any, idx: number) => {
            const existing =
              existingUnits.find((curr) => curr.id === u._id) ||
              cachedUnits?.find((c) => c.id === u._id);
            return {
              id: u._id,
              order: u.order_index ?? idx + 1,
              titleAr: u.title_ar,
              titleEn: u.title_en || '',
              curriculum: u.curriculum,
              gradeLevel: u.grade_level,
              term: u.academic_term || u.term || 'TERM_1',
              type: u.package_type || 'STUDY_UNIT',
              isPublished: !!u.is_published,
              priceEgp: u.price_egp || 0,
              originalPriceEgp: u.original_price_egp || null,
              discountPercentage: u.discount_percentage || null,
              isDiscounted: !!(
                u.is_discounted ||
                (u.original_price_egp && u.original_price_egp > u.price_egp)
              ),
              lectures: existing?.lectures || [],
              assessments: existing?.assessments || []
            };
          })
          .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      }),
      catchError(() => of([]))
    );
  }

  fetchUnitCurriculumContents(unitId: string): Observable<HydratedUnitContents | null> {
    return this.http
      .get<{ success: boolean; data: any }>(`/api/v1/units/${unitId}/curriculum-contents`)
      .pipe(
        map((cRes) => {
          if (!cRes?.data) return null;
          return {
            lectures: (cRes.data.lectures || []).map((l: any) => ({
              id: l._id || l.id,
              order: l.order_index || l.order || 1,
              titleAr:
                l.lecture_title_ar ||
                l.title_ar ||
                l.title ||
                'محاضرة ' + (l.order_index || l.order || 1),
              titleEn:
                l.lecture_title_en ||
                l.title_en ||
                l.lecture_title_ar ||
                l.title_ar ||
                l.title ||
                'Lecture ' + (l.order_index || l.order || 1),
              youtubeUrl: l.youtube_url || '',
              encryptedVideoId: l.encrypted_video_id || l.youtube_video_id || '',
              googleDrivePdfFileId: l.google_drive_pdf_id || l.pdf_drive_file_id || '',
              isPrintAllowed: !!l.is_print_allowed,
              durationMinutes: l.video_duration_sec
                ? Math.round(l.video_duration_sec / 60)
                : l.duration_minutes || 45,
              isFree: !!(l.is_free ?? l.isFree ?? l.is_free_trial),
              isFreeTrial: !!(l.is_free ?? l.isFree ?? l.is_free_trial),
              xpReward: l.xp_reward_on_complete ?? null,
              hasAssessment: !!(l.hasAssessment || l.linked_assessment_id),
              assessmentId: l.linked_assessment_id || l.assessmentId || null
            })),
            assessments: (cRes.data.assessments || []).map((a: any) => this.mapAssessmentDoc(a, unitId))
          };
        }),
        catchError(() => of(null))
      );
  }

  /**
   * Fetches all grade-level assessments (General Quizzes & Placement Tests) across terms
   * for the selected curriculum + grade. Term filtering for General Quizzes happens in UI
   * while Placement Tests remain visible across terms.
   */
  fetchGradeAssessments(
    curriculum: CurriculumCode,
    gradeLevel: string
  ): Observable<AssessmentAdminItem[] | null> {
    const params = `curriculum=${encodeURIComponent(curriculum)}&gradeLevel=${encodeURIComponent(gradeLevel)}`;
    return this.http.get<{ success: boolean; data: any[] }>(`/api/v1/admin/assessments?${params}`).pipe(
      map((res) => {
        if (!Array.isArray(res?.data)) return null;
        return res.data
          .map((a: any) => this.mapAssessmentDoc(a))
          .filter((a) => !a.unitId || !!a.isPlacementTest);
      }),
      catchError(() => of(null))
    );
  }

  private mapAssessmentDoc(a: any, fallbackUnitId = ''): AssessmentAdminItem {
    let fromIso: string | null = null;
    let untilIso: string | null = null;
    try {
      if (a.available_from || a.availableFrom) {
        const d = new Date(a.available_from || a.availableFrom);
        fromIso = !isNaN(d.getTime()) ? d.toISOString() : null;
      }
      if (a.available_until || a.availableUntil) {
        const d = new Date(a.available_until || a.availableUntil);
        untilIso = !isNaN(d.getTime()) ? d.toISOString() : null;
      }
    } catch {}

    const rawUnitId = a.unit_package_id
      ? (a.unit_package_id._id || a.unit_package_id).toString()
      : a.unitId || fallbackUnitId || '';

    return {
      id: a._id ? a._id.toString() : a.id || '',
      unitId: rawUnitId,
      lectureId: a.lecture_id
        ? (a.lecture_id._id || a.lecture_id).toString()
        : a.lectureId || null,
      curriculum: a.curriculum,
      gradeLevel: a.grade_level || a.gradeLevel,
      term: a.academic_term || a.term,
      titleAr: a.title_ar || a.titleAr || a.title_en || a.titleEn || a.title || '',
      titleEn: a.title_en || a.titleEn || a.title_ar || a.titleAr || a.title || '',
      type: a.assessment_type || a.type || 'QUIZ',
      calculatorType: a.graph_calculator || a.calculator_mode || a.calculatorType || 'NONE',
      durationMinutes: a.time_limit_minutes || a.duration_minutes || a.durationMinutes || 20,
      isMultiModule: !!(a.is_multi_module ?? a.isMultiModule),
      module1TimeMinutes: a.module_1_time_minutes ?? a.module1TimeMinutes ?? 35,
      module2TimeMinutes: a.module_2_time_minutes ?? a.module2TimeMinutes ?? 35,
      passPercentage: a.pass_percentage ?? a.passPercentage ?? 60,
      maxAttempts:
        a.max_attempts ??
        a.maxAttempts ??
        ((a.assessment_type || a.type) === 'HOMEWORK' ? 5 : 3),
      availableFrom: fromIso,
      availableUntil: untilIso,
      isScheduled: !!(fromIso || untilIso),
      isPublished: a.is_published !== undefined ? !!a.is_published : true,
      isPlacementTest: !!(a.is_placement_test ?? a.isPlacementTest),
      isFree: !!(a.is_free ?? a.isFree),
      xpReward: a.xp_reward ?? a.xpReward ?? null,
      referenceSheetUrl: a.reference_sheet_url || a.referenceSheetUrl || null,
      extractionSource: mapBackendExtractionSource(a.extraction_source || a.extractionSource),
      requiresTeacherReview: !!(a.requires_teacher_review ?? a.requiresTeacherReview),
      submissionsCount: a.submissions_count || 0,
      questions: (a.questions || []).map((q: any, idx: number) => ({
        id: q._id ? q._id.toString() : q.id || `q_${idx}`,
        order: q.order_index || q.order || idx + 1,
        type:
          q.question_type === 'ESSAY_PHOTO' || q.question_type === 'ESSAY'
            ? 'ESSAY'
            : q.question_type === 'INPUT_TEXT'
              ? 'INPUT_TEXT'
              : 'MCQ',
        textAr: q.question_text || q.text_ar || q.textAr || '',
        questionImageUrl: q.question_image_url || q.questionImageUrl || null,
        options: q.options || [],
        correctOptionIndex: q.correct_option_index ?? 0,
        acceptedAnswers: q.accepted_answers || q.acceptedAnswers || [],
        points: q.points || 5,
        moduleIndex: (q.module_index as 1 | 2) || (q.moduleIndex as 1 | 2) || 1,
        explanationAr: q.model_answer_text || q.explanation_ar || q.explanationAr || '',
        youtubeSolutionUrl: q.youtube_solution_url || q.youtubeSolutionUrl || null
      }))
    };
  }

  fetchLeads(): Observable<LeadAdminItem[]> {
    return this.http.get<{ success: boolean; data: any }>('/api/v1/admin/leads').pipe(
      map((res) => {
        const rawLeads: any[] = Array.isArray(res?.data) ? res.data : (res?.data?.leads ?? []);
        if (!Array.isArray(rawLeads) || rawLeads.length === 0) return [];
        return rawLeads.map((l: any) => ({
          id: l._id,
          fullName: l.full_name || 'طالب جديد',
          studentPhone: l.student_phone || l.phone_number || '',
          parentPhone: l.parent_phone || '',
          curriculum: l.curriculum || 'EGYPTIAN',
          gradeLevel: l.grade_level || '—',
          governorate: l.governorate || 'القاهرة',
          placementScore: l.placement_score || l.score || 0,
          status: l.status || 'NEW',
          createdAt: new Date(l.createdAt || Date.now()).toLocaleDateString(this.activeLocale)
        }));
      }),
      catchError(() => of([]))
    );
  }

  fetchCmsConfig(current: CmsConfigAdminItem): Observable<CmsConfigAdminItem | null> {
    return this.http.get<{ success: boolean; data: any }>('/api/v1/admin/cms-config').pipe(
      map((res) => (res?.data ? this.normalizeCmsConfig(res.data, current) : null)),
      catchError(() => of(null))
    );
  }

  exportPlatformBackup(): Observable<unknown> {
    return this.http.get('/api/v1/admin/backup/export');
  }

  purgeFinishedTermHomework(): Observable<unknown> {
    return this.http.post('/api/v1/admin/maintenance/purge-term-homework', {});
  }

  deleteUnit(unitId: string): Observable<unknown> {
    return this.http.delete(`/api/v1/admin/units/${unitId}`);
  }

  approveDevice(deviceRequestId: string): Observable<unknown> {
    return this.http.patch(`/api/v1/admin/device-requests/${deviceRequestId}/approve`, {});
  }

  rejectDevice(deviceRequestId: string): Observable<unknown> {
    return this.http.patch(`/api/v1/admin/device-requests/${deviceRequestId}/reject`, {});
  }

  private mapStudentSummary(u: any): StudentAdminSummary {
    const role = (u.role || 'STUDENT') as 'STUDENT' | 'PARENT';
    let roleCurriculum = u.curriculum || 'المصري';
    let roleGrade = u.grade_level || '—';
    let defaultCode = u.student_code || (u.is_profile_completed === false ? 'قيد التسجيل' : '—');

    if (role === 'PARENT') {
      roleCurriculum = 'حساب ولي أمر';
      roleGrade = 'متابعة الأبناء';
      defaultCode = '—';
    }

    const studentAvatar = u.avatar_url || u.avatarUrl || u.avatar || undefined;
    return {
      id: u._id,
      name: u.full_name || (role === 'PARENT' ? 'ولي أمر' : 'طالب مسجل'),
      avatarUrl: studentAvatar,
      avatar_url: studentAvatar,
      role,
      haCode: defaultCode,
      email: u.email,
      phone: u.phone,
      parentPhone: u.parent_phone,
      curriculum: roleCurriculum,
      gradeLevel: roleGrade,
      academicTerm: (u.academic_term || u.academicTerm || 'TERM_1') as 'TERM_1' | 'TERM_2',
      country: u.country || 'EG',
      isArchived: !!(u.is_archived ?? u.isArchived),
      archivedAt: u.archived_at || u.archivedAt || null,
      graduationStatus: u.graduation_status || u.graduationStatus || 'ACTIVE',
      graduatedFromGrade: u.graduated_from_grade || u.graduatedFromGrade || null,
      graduatedAt: u.graduated_at || u.graduatedAt || null,
      hasActiveSubscription: !!u.has_active_subscription,
      subscriptionStatus: u.has_active_subscription ? 'ACTIVE' : 'CANCELLED',
      totalXp: u.total_xp || 0,
      approvedDevices: Array.isArray(u.approved_devices) ? u.approved_devices.length : 0,
      approvedDevicesList: Array.isArray(u.approved_devices)
        ? u.approved_devices.map((d: any) => ({
            deviceUuid: d.device_uuid || '',
            deviceType: d.device_type || 'WEB',
            browserInfo: d.browser_info || 'Unknown Browser',
            ipAddress: d.ip_address || '',
            approvedAt: d.approved_at || null
          }))
        : [],
      isLocked: u.account_lock_status === 'LOCKED',
      isLeaderboardHidden: !!u.is_leaderboard_hidden,
      isProfileCompleted: u.is_profile_completed ?? !!u.student_code,
      lastSeenAt: u.last_seen_at || u.lastSeenAt || null,
      isOnline: !!(u.is_online ?? u.isOnline),
      createdAt: u.createdAt
    };
  }

  mapPendingSubmissions(rawSubmissions: any[]): PendingEssayGrading[] {
    return rawSubmissions.map((s) => {
      const assessmentObj = typeof s.assessment_id === 'object' ? s.assessment_id : null;
      const questionsList: any[] = Array.isArray(assessmentObj?.questions)
        ? assessmentObj.questions
        : [];
      const essayQuestions = questionsList.filter((q: any) => {
        const qType = (q?.question_type || q?.type || '').toUpperCase();
        return qType === 'ESSAY_PHOTO' || qType === 'ESSAY';
      });
      const firstEssayIdx = questionsList.findIndex((q: any) => {
        const qType = (q?.question_type || q?.type || '').toUpperCase();
        return qType === 'ESSAY_PHOTO' || qType === 'ESSAY';
      });
      const targetQuestion = firstEssayIdx >= 0 ? questionsList[firstEssayIdx] : questionsList[0];
      const resolvedQuestionNum = firstEssayIdx >= 0 ? firstEssayIdx + 1 : 1;
      const resolvedQuestionText =
        (targetQuestion?.question_text || targetQuestion?.text_ar || targetQuestion?.textAr || '').trim() ||
        assessmentObj?.title_ar ||
        s.assessment_title ||
        'مسألة مقالية بانتظار التصحيح اليدوي';
      const resolvedEssayMaxScore =
        essayQuestions.length > 0
          ? essayQuestions.reduce((sum: number, q: any) => sum + (Number(q.points) || 1), 0)
          : assessmentObj
            ? assessmentObj.total_points ||
              (questionsList.length
                ? questionsList.reduce((sum: number, q: any) => sum + (Number(q.points) || 1), 0)
                : 10)
            : 10;

      return {
        id: s._id,
        studentId: typeof s.student_id === 'object' ? s.student_id?._id : s.student_id,
        studentName:
          typeof s.student_id === 'object'
            ? s.student_id?.full_name
            : s.student_name || 'طالب سبايدر ماث',
        haCode:
          typeof s.student_id === 'object'
            ? s.student_id?.student_code
            : s.student_ha_code || 'HA4920',
        assessmentId: assessmentObj ? assessmentObj._id : s.assessment_id,
        assessmentTitle: assessmentObj ? assessmentObj.title_ar : s.assessment_title || 'تقييم المحاضرة',
        curriculum:
          (assessmentObj ? assessmentObj.curriculum : '') ||
          (typeof s.student_id === 'object' ? s.student_id?.curriculum : '') ||
          '',
        gradeLevel:
          (assessmentObj ? assessmentObj.grade_level : '') ||
          (typeof s.student_id === 'object' ? s.student_id?.grade_level : '') ||
          '',
        academicTerm:
          (assessmentObj ? assessmentObj.academic_term : '') ||
          (typeof s.student_id === 'object' ? s.student_id?.academic_term : '') ||
          '',
        country: typeof s.student_id === 'object' ? s.student_id?.country || '' : '',
        questionNumber: resolvedQuestionNum,
        questionText: resolvedQuestionText,
        studentAnswerImageWebp:
          s.homework_images?.[0]?.image_url || s.uploaded_solution_imgs?.[0]?.image_url || '',
        maxScore: resolvedEssayMaxScore,
        awardedScore: s.essay_manual_score ?? 0,
        generalTeacherNote: s.teacher_feedback_notes || '',
        mistakes: [],
        status:
          s.result_visibility === 'PUBLISHED_TO_STUDENT_AND_PARENT' ? 'PUBLISHED' : 'PENDING',
        submittedAt: new Date(s.createdAt).toLocaleTimeString(this.activeLocale),
        submittedAtIso: s.createdAt || undefined
      };
    });
  }

  normalizeCmsConfig(raw: any, current: CmsConfigAdminItem): CmsConfigAdminItem {
    const pickStr = (camel: unknown, snake: unknown, fallback = ''): string =>
      typeof camel === 'string' ? camel : typeof snake === 'string' ? snake : fallback;

    return {
      announcementBannerText: pickStr(
        raw.announcementBannerText,
        raw.announcement_banner_text,
        current.announcementBannerText || ''
      ),
      announcementBannerTextEn: pickStr(
        raw.announcementBannerTextEn,
        raw.announcement_banner_text_en,
        current.announcementBannerTextEn || ''
      ),
      isAnnouncementActive: raw.isAnnouncementActive ?? raw.is_announcement_active ?? true,

      heroHeadlineAr: raw.heroHeadlineAr || raw.hero_headline_ar || current.heroHeadlineAr,
      heroHeadlineEn: raw.heroHeadlineEn || raw.hero_headline_en || current.heroHeadlineEn,
      heroSubheadlineAr:
        raw.heroSubheadlineAr || raw.hero_subheadline_ar || current.heroSubheadlineAr,
      heroSubheadlineEn:
        raw.heroSubheadlineEn || raw.hero_subheadline_en || current.heroSubheadlineEn,
      heroBadgeAr: pickStr(raw.heroBadgeAr, raw.hero_badge_ar, current.heroBadgeAr || ''),
      heroBadgeEn: pickStr(raw.heroBadgeEn, raw.hero_badge_en, current.heroBadgeEn || ''),
      heroCtaPrimaryAr:
        raw.heroCtaPrimaryAr || raw.hero_cta_primary_ar || current.heroCtaPrimaryAr,
      heroCtaPrimaryEn:
        raw.heroCtaPrimaryEn || raw.hero_cta_primary_en || current.heroCtaPrimaryEn,
      heroCtaSecondaryAr: pickStr(
        raw.heroCtaSecondaryAr,
        raw.hero_cta_secondary_ar,
        current.heroCtaSecondaryAr || ''
      ),
      heroCtaSecondaryEn: pickStr(
        raw.heroCtaSecondaryEn,
        raw.hero_cta_secondary_en,
        current.heroCtaSecondaryEn || ''
      ),
      heroVideoUrl: raw.heroVideoUrl || raw.hero_video_url || current.heroVideoUrl || '',

      aboutHeadlineAr:
        raw.aboutHeadlineAr || raw.about_headline_ar || current.aboutHeadlineAr || '',
      aboutHeadlineEn:
        raw.aboutHeadlineEn || raw.about_headline_en || current.aboutHeadlineEn || '',

      teacherNameAr: raw.teacherNameAr || raw.teacher_name_ar || current.teacherNameAr,
      teacherNameEn: raw.teacherNameEn || raw.teacher_name_en || current.teacherNameEn,
      teacherTitleAr: raw.teacherTitleAr || raw.teacher_title_ar || current.teacherTitleAr,
      teacherTitleEn: raw.teacherTitleEn || raw.teacher_title_en || current.teacherTitleEn,
      teacherBioAr: raw.teacherBioAr || raw.teacher_bio_ar || current.teacherBioAr,
      teacherBioEn: raw.teacherBioEn || raw.teacher_bio_en || current.teacherBioEn,
      teacherQualificationsAr:
        raw.teacherQualificationsAr && raw.teacherQualificationsAr.length > 0
          ? raw.teacherQualificationsAr
          : raw.teacher_qualifications_ar && raw.teacher_qualifications_ar.length > 0
            ? raw.teacher_qualifications_ar
            : current.teacherQualificationsAr,
      teacherQualificationsEn:
        raw.teacherQualificationsEn && raw.teacherQualificationsEn.length > 0
          ? raw.teacherQualificationsEn
          : raw.teacher_qualifications_en && raw.teacher_qualifications_en.length > 0
            ? raw.teacher_qualifications_en
            : current.teacherQualificationsEn,
      teacherWhatsappCtaAr:
        raw.teacherWhatsappCtaAr || raw.teacher_whatsapp_cta_ar || current.teacherWhatsappCtaAr,
      teacherWhatsappCtaEn:
        raw.teacherWhatsappCtaEn || raw.teacher_whatsapp_cta_en || current.teacherWhatsappCtaEn,

      curriculumBadgeAr: pickStr(
        raw.curriculumBadgeAr,
        raw.curriculum_badge_ar,
        current.curriculumBadgeAr || ''
      ),
      curriculumBadgeEn: pickStr(
        raw.curriculumBadgeEn,
        raw.curriculum_badge_en,
        current.curriculumBadgeEn || ''
      ),
      curriculumTitleAr:
        raw.curriculumTitleAr || raw.curriculum_title_ar || current.curriculumTitleAr,
      curriculumTitleEn:
        raw.curriculumTitleEn || raw.curriculum_title_en || current.curriculumTitleEn,
      curriculumSubtitleAr: pickStr(
        raw.curriculumSubtitleAr,
        raw.curriculum_subtitle_ar,
        current.curriculumSubtitleAr || ''
      ),
      curriculumSubtitleEn: pickStr(
        raw.curriculumSubtitleEn,
        raw.curriculum_subtitle_en,
        current.curriculumSubtitleEn || ''
      ),

      placementRibbonAr: pickStr(
        raw.placementRibbonAr,
        raw.placement_ribbon_ar,
        current.placementRibbonAr || ''
      ),
      placementRibbonEn: pickStr(
        raw.placementRibbonEn,
        raw.placement_ribbon_en,
        current.placementRibbonEn || ''
      ),
      placementHeadlineAr:
        raw.placementHeadlineAr || raw.placement_headline_ar || current.placementHeadlineAr,
      placementHeadlineEn:
        raw.placementHeadlineEn || raw.placement_headline_en || current.placementHeadlineEn,
      placementSubtitleAr:
        raw.placementSubtitleAr || raw.placement_subtitle_ar || current.placementSubtitleAr,
      placementSubtitleEn:
        raw.placementSubtitleEn || raw.placement_subtitle_en || current.placementSubtitleEn,
      placementFeature1Ar: pickStr(
        raw.placementFeature1Ar,
        raw.placement_feature_1_ar,
        current.placementFeature1Ar || ''
      ),
      placementFeature1En: pickStr(
        raw.placementFeature1En,
        raw.placement_feature_1_en,
        current.placementFeature1En || ''
      ),
      placementFeature2Ar: pickStr(
        raw.placementFeature2Ar,
        raw.placement_feature_2_ar,
        current.placementFeature2Ar || ''
      ),
      placementFeature2En: pickStr(
        raw.placementFeature2En,
        raw.placement_feature_2_en,
        current.placementFeature2En || ''
      ),
      placementFeature3Ar: pickStr(
        raw.placementFeature3Ar,
        raw.placement_feature_3_ar,
        current.placementFeature3Ar || ''
      ),
      placementFeature3En: pickStr(
        raw.placementFeature3En,
        raw.placement_feature_3_en,
        current.placementFeature3En || ''
      ),
      placementCtaAr: raw.placementCtaAr || raw.placement_cta_ar || current.placementCtaAr,
      placementCtaEn: raw.placementCtaEn || raw.placement_cta_en || current.placementCtaEn,

      supportWhatsapp:
        raw.supportWhatsapp || raw.contact_channels?.support_whatsapp || '01012345678',
      supportTelegram: raw.supportTelegram || raw.contact_channels?.telegram_url || '',
      facebookUrl: raw.facebookUrl || raw.contact_channels?.facebook_url || '',
      youtubeUrl: raw.youtubeUrl || raw.contact_channels?.youtube_channel_url || '',
      activeAcademicYear: raw.activeAcademicYear || raw.active_academic_year || '2026 / 2027',
      activeAcademicTerm:
        raw.activeAcademicTerm || raw.active_academic_term || current.activeAcademicTerm || 'TERM_1',
      landingUnitIds: raw.landingUnitIds || raw.landing_unit_ids || [],
      hallOfFameBadgeAr: pickStr(
        raw.hallOfFameBadgeAr,
        raw.hall_of_fame_badge_ar,
        current.hallOfFameBadgeAr || ''
      ),
      hallOfFameBadgeEn: pickStr(
        raw.hallOfFameBadgeEn,
        raw.hall_of_fame_badge_en,
        current.hallOfFameBadgeEn || ''
      ),
      hallOfFameTitleAr:
        raw.hallOfFameTitleAr || raw.hall_of_fame_title_ar || current.hallOfFameTitleAr || '',
      hallOfFameTitleEn:
        raw.hallOfFameTitleEn || raw.hall_of_fame_title_en || current.hallOfFameTitleEn || '',
      hallOfFameSubtitleAr:
        raw.hallOfFameSubtitleAr ||
        raw.hall_of_fame_subtitle_ar ||
        current.hallOfFameSubtitleAr ||
        '',
      hallOfFameSubtitleEn:
        raw.hallOfFameSubtitleEn ||
        raw.hall_of_fame_subtitle_en ||
        current.hallOfFameSubtitleEn ||
        '',
      honorCtaTitleAr:
        raw.honorCtaTitleAr || raw.honor_cta_title_ar || current.honorCtaTitleAr || '',
      honorCtaTitleEn:
        raw.honorCtaTitleEn || raw.honor_cta_title_en || current.honorCtaTitleEn || '',
      honorCtaSubtitleAr:
        raw.honorCtaSubtitleAr || raw.honor_cta_subtitle_ar || current.honorCtaSubtitleAr || '',
      honorCtaSubtitleEn:
        raw.honorCtaSubtitleEn || raw.honor_cta_subtitle_en || current.honorCtaSubtitleEn || '',
      honorCtaButtonAr:
        raw.honorCtaButtonAr || raw.honor_cta_button_ar || current.honorCtaButtonAr || '',
      honorCtaButtonEn:
        raw.honorCtaButtonEn || raw.honor_cta_button_en || current.honorCtaButtonEn || '',
      testimonialsBadgeAr: pickStr(
        raw.testimonialsBadgeAr,
        raw.testimonials_badge_ar,
        current.testimonialsBadgeAr || ''
      ),
      testimonialsBadgeEn: pickStr(
        raw.testimonialsBadgeEn,
        raw.testimonials_badge_en,
        current.testimonialsBadgeEn || ''
      ),
      testimonialsTitleAr:
        raw.testimonialsTitleAr || raw.testimonials_title_ar || current.testimonialsTitleAr || '',
      testimonialsTitleEn:
        raw.testimonialsTitleEn || raw.testimonials_title_en || current.testimonialsTitleEn || '',
      testimonialsSubtitleAr: pickStr(
        raw.testimonialsSubtitleAr,
        raw.testimonials_subtitle_ar,
        current.testimonialsSubtitleAr || ''
      ),
      testimonialsSubtitleEn: pickStr(
        raw.testimonialsSubtitleEn,
        raw.testimonials_subtitle_en,
        current.testimonialsSubtitleEn || ''
      ),
      honorBoardList: Array.isArray(raw.honorBoardList)
        ? raw.honorBoardList
        : Array.isArray(raw.honor_board_list)
          ? raw.honor_board_list
          : current.honorBoardList || []
    };
  }
}
