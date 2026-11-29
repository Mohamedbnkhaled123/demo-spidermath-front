import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  computed,
  inject,
  viewChild,
  OnInit,
  OnDestroy,
  HostListener,
  WritableSignal
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import {
  AcademicTermCode,
  CurriculumCode,
  IAdminAssessmentQuestion,
  IAssessmentExtractionSource,
  ICachedFileSession,
  ICurriculumDivision,
  ICurriculumStage,
  ICurriculumTrack,
  IGradeOption
} from '@core/models';
import {
  curriculumHasTerms,
  findGulfCountry,
  IGradeLevelMeta,
  IGulfStageDefinition,
  sortGradesDescending
} from '../../../core/constants/curriculum-tree.constant';
import { LangService } from '../../../core/seo-theme-i18n/lang.service';
import { ViewTransitionService } from '../../../core/services/view-transition.service';
import { AssessmentDraftService } from '../../../core/offline-db/assessment-draft.service';
import { AssessmentDraft } from '../../../core/offline-db/assessment-draft.models';
import { AiExtractionSessionService } from '../../../core/offline-db/ai-extraction-session.service';
import { AppIconComponent, AppIconName } from '../../../shared/components/app-icon/app-icon.component';
import { IVisualMathEditorTarget } from '../../../shared/components/math-virtual-keyboard/math-virtual-keyboard.models';
import { VisualMathEditorComponent } from '../../../shared/components/visual-math-editor/visual-math-editor.component';
import { ISliceResult } from '../../../shared/components/manual-image-slicer-modal/manual-image-slicer-modal.models';
import {
  AdminGulfCountryCode,
  AdminIntlDivisionCode
} from '../shared/admin-curriculum-catalog.service';
import { AdminCurriculumFilterBarComponent } from '../shared/admin-curriculum-filter-bar/admin-curriculum-filter-bar.component';
import {
  AdminDraftBannerComponent,
  AdminDraftBannerSummary
} from '../shared/admin-draft-banner/admin-draft-banner.component';
import { AdminConfirmDialogComponent } from '../shared/admin-confirm-dialog/admin-confirm-dialog.component';
import {
  AssessmentItem,
  AssessmentLectureOption,
  AssessmentSettingsFormValue
} from '../assessment-studio/assessment-studio.models';
import { AssessmentEditorStore } from '../assessment-studio/services/assessment-editor.store';
import { AssessmentStudioService } from '../assessment-studio/services/assessment-studio.service';
import { AssessmentCreateModalComponent } from '../assessment-studio/assessment-create-modal/assessment-create-modal.component';
import { AssessmentEditorModalComponent } from '../assessment-studio/assessment-editor-modal/assessment-editor-modal.component';
import { AssessmentPreviewModalComponent } from '../assessment-studio/assessment-preview-modal/assessment-preview-modal.component';
import {
  AssessmentAdminItem,
  LectureAdminItem,
  UnitPackageAdminItem
} from './curriculum-studio.models';
import { CurriculumGradesStore } from './services/curriculum-grades.store';
import { ActiveGradesManagerComponent } from './active-grades-manager/active-grades-manager.component';
import {
  LectureFormValue,
  UnitAndLectureModalsComponent,
  UnitFormValue
} from './unit-and-lecture-modals/unit-and-lecture-modals.component';
import { GradeStudentPreviewModalComponent } from './grade-student-preview-modal/grade-student-preview-modal.component';

export { sortGradesDescending };

@Component({
  selector: 'app-curriculum-studio',
  standalone: true,
  imports: [
    CommonModule,
    AppIconComponent,
    AdminCurriculumFilterBarComponent,
    AdminDraftBannerComponent,
    AdminConfirmDialogComponent,
    ActiveGradesManagerComponent,
    UnitAndLectureModalsComponent,
    AssessmentCreateModalComponent,
    AssessmentEditorModalComponent,
    AssessmentPreviewModalComponent,
    GradeStudentPreviewModalComponent
  ],
  providers: [CurriculumGradesStore, AssessmentEditorStore],
  templateUrl: './curriculum-studio.component.html',
  styleUrl: './curriculum-studio.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class CurriculumStudioComponent implements OnInit, OnDestroy {
  readonly langService = inject(LangService);
  private readonly http = inject(HttpClient);
  readonly draftService = inject(AssessmentDraftService);
  private readonly aiExtractionSessionService = inject(AiExtractionSessionService);
  private readonly assessmentStudioService = inject(AssessmentStudioService);
  readonly gradesStore = inject(CurriculumGradesStore);
  readonly editorStore = inject(AssessmentEditorStore);
  private readonly viewTransition = inject(ViewTransitionService);

  readonly editorModalRef = viewChild(AssessmentEditorModalComponent);

  // Inputs
  readonly units = input.required<UnitPackageAdminItem[]>();
  readonly gradeAssessments = input<AssessmentAdminItem[]>([]);
  readonly selectedCurriculum = input.required<CurriculumCode>();
  readonly selectedGrade = input.required<string>();
  readonly selectedTerm = input.required<AcademicTermCode>();
  readonly activeAcademicTerm = input<AcademicTermCode>('TERM_1');
  readonly isLoading = input<boolean>(false);

  // Outputs
  readonly curriculumChange = output<CurriculumCode>();
  readonly gradeChange = output<string>();
  readonly termChange = output<AcademicTermCode>();
  readonly unitUpdated = output<UnitPackageAdminItem>();
  readonly unitsReordered = output<UnitPackageAdminItem[]>();
  readonly unitDeleted = output<string>();
  readonly unitCreated = output<Partial<UnitPackageAdminItem>>();
  readonly assessmentSaved = output<AssessmentAdminItem>();
  readonly assessmentDeleted = output<string>();
  readonly toastTriggered = output<{ text: string; type: 'success' | 'warning' | 'error' }>();

  // Reordering States
  readonly isReorderingUnit = signal<boolean>(false);
  readonly isReorderingLecture = signal<boolean>(false);

  // Preview Modal State (Section 7 #1 unified preview in curriculum-studio)
  readonly previewAssessment = signal<AssessmentItem | null>(null);
  readonly isPreviewModalOpen = signal<boolean>(false);
  readonly isStudentPreviewOpen = signal<boolean>(false);

  // Draft Banner State
  readonly pendingDraft = signal<AssessmentDraft | null>(null);
  readonly pendingDraftSummary = computed<AdminDraftBannerSummary | null>(() => {
    const d = this.pendingDraft();
    if (!d) return null;
    return {
      draftId: d.draftId,
      titleAr: d.titleAr,
      curriculum: d.curriculum,
      gradeLevel: d.gradeLevel,
      questionsCount: d.questions?.length ?? 0,
      updatedAt: d.updatedAt
    };
  });

  // Confirm Dialog State
  readonly confirmDialog = signal<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    isDestructive: boolean;
    action: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'تأكيد',
    cancelLabel: 'إلغاء',
    isDestructive: false,
    action: () => {}
  });

  // Unit & Lecture Modal State
  readonly isUnitModalOpen = signal<boolean>(false);
  readonly isEditUnitModalOpen = signal<boolean>(false);
  readonly editingUnitId = signal<string>('');
  readonly unitForm = signal<UnitFormValue>(this.emptyUnitForm(300));
  readonly editUnitForm = signal<UnitFormValue>(this.emptyUnitForm(300));

  readonly isLectureModalOpen = signal<boolean>(false);
  readonly isEditLectureModalOpen = signal<boolean>(false);
  readonly editingLectureId = signal<string>('');
  readonly activeUnitForLecture = signal<UnitPackageAdminItem | null>(null);
  readonly lectureForm = signal<LectureFormValue>(this.emptyLectureForm());
  readonly editLectureForm = signal<LectureFormValue>(this.emptyLectureForm());

  // Unified Create Assessment Modal State
  readonly isCreateAssessmentModalOpen = signal<boolean>(false);
  readonly activeUnitForAssessment = signal<UnitPackageAdminItem | null>(null);
  readonly createErrorMessage = signal<string | null>(null);
  readonly isSavingCreateAssessment = signal<boolean>(false);
  readonly isRefSheetActiveInCreateAssessment = signal<boolean>(false);
  readonly newAssessmentForm = signal<{
    titleAr: string;
    type: 'QUIZ' | 'HOMEWORK' | 'COMPREHENSIVE_EXAM';
    durationMinutes: number;
    passPercentage?: number;
    maxAttempts?: number;
    calculatorType: 'NONE' | 'DESMOS';
    xpReward: number | null;
    referenceSheetUrl: string | null;
    requiresTeacherReview: boolean;
    lectureId: string | null;
    isMultiModule: boolean;
    module1TimeMinutes: number;
    module2TimeMinutes: number;
    isScheduled?: boolean;
    availableFrom?: string | null;
    availableUntil?: string | null;
    isPlacementTest?: boolean;
  }>({
    titleAr: '',
    type: 'QUIZ',
    durationMinutes: 20,
    passPercentage: 60,
    maxAttempts: 3,
    calculatorType: 'NONE',
    xpReward: null,
    referenceSheetUrl: null,
    requiresTeacherReview: false,
    lectureId: null,
    isMultiModule: false,
    module1TimeMinutes: 35,
    module2TimeMinutes: 35,
    isScheduled: false,
    availableFrom: null,
    availableUntil: null,
    isPlacementTest: false
  });

  readonly createModalSubtitle = computed<string | null>(() => {
    const unit = this.activeUnitForAssessment();
    if (unit) return unit.titleAr;
    const isAr = this.langService.isArabic();
    const grade = this.selectedGrade();
    if (this.newAssessmentForm().isPlacementTest) {
      return isAr ? `اختبار تحديد المستوى — ${grade}` : `Placement Test — ${grade}`;
    }
    return isAr ? `كويز عام للصف — ${grade}` : `General Grade Quiz — ${grade}`;
  });

  readonly createModalFormValue = computed<AssessmentSettingsFormValue>(() => {
    const f = this.newAssessmentForm();
    const unit = this.activeUnitForAssessment();
    return {
      assessmentType: f.type,
      titleAr: f.titleAr,
      titleEn: f.titleAr,
      curriculum: unit?.curriculum || this.selectedCurriculum(),
      gradeLevel: unit?.gradeLevel || this.selectedGrade(),
      term: unit?.term || this.selectedTerm(),
      unitPackageId: unit?.id || null,
      lectureId: f.lectureId,
      durationMinutes: f.durationMinutes,
      isMultiModule: f.isMultiModule,
      module1TimeMinutes: f.module1TimeMinutes,
      module2TimeMinutes: f.module2TimeMinutes,
      passPercentage: f.passPercentage ?? 60,
      maxAttempts: f.maxAttempts ?? (f.type === 'HOMEWORK' ? 5 : 3),
      isScheduled: !!f.isScheduled,
      availableFrom: f.availableFrom ?? null,
      availableUntil: f.availableUntil ?? null,
      calculatorType: f.calculatorType,
      referenceSheetUrl: f.referenceSheetUrl,
      isPlacementTest: !unit && !!f.isPlacementTest,
      requiresTeacherReview: f.requiresTeacherReview,
      xpReward: f.xpReward
    };
  });

  readonly activeUnitLectureOptions = computed<AssessmentLectureOption[]>(() =>
    (this.activeUnitForAssessment()?.lectures || []).map((l, idx) => ({
      id: l.id,
      order: l.order || idx + 1,
      titleAr: l.titleAr || l.titleEn || `محاضرة ${l.order || idx + 1}`
    }))
  );

  readonly activeEditorLectureOptions = computed<AssessmentLectureOption[]>(() => {
    const unitId = this.editorStore.activeAssessment()?.unitId;
    if (!unitId) return [];
    const unit = (this.units() || []).find((u) => u.id === unitId);
    return (unit?.lectures || []).map((l, idx) => ({
      id: l.id,
      order: l.order || idx + 1,
      titleAr: l.titleAr || l.titleEn || `محاضرة ${l.order || idx + 1}`
    }));
  });

  // Direct Signal References to CurriculumGradesStore
  readonly GULF_COUNTRIES = this.gradesStore.GULF_COUNTRIES;
  readonly activeGrades = this.gradesStore.activeGrades;
  readonly allCurriculaTracks = this.gradesStore.allCurriculaTracks;
  readonly isGradesModalOpen = this.gradesStore.isGradesModalOpen;
  readonly isSavingActiveGrades = this.gradesStore.isSavingActiveGrades;
  readonly isGradesOverviewExpanded = this.gradesStore.isGradesOverviewExpanded;
  readonly selectedGulfCountry = this.gradesStore.selectedGulfCountry;
  readonly modalGulfCountry = this.gradesStore.modalGulfCountry;
  readonly modalAddGradeCountry = this.gradesStore.modalAddGradeCountry;
  readonly modalAddGradeIntlDivision = this.gradesStore.modalAddGradeIntlDivision;
  readonly selectedIntlDivision = this.gradesStore.selectedIntlDivision;
  readonly modalIntlDivision = this.gradesStore.modalIntlDivision;
  readonly gradeModal = this.gradesStore.gradeModal;
  readonly titleEditModal = this.gradesStore.titleEditModal;
  readonly canonicalGradesForModal = this.gradesStore.canonicalGradesForModal;

  readonly currentCurriculumHasTerms = computed<boolean>(() =>
    curriculumHasTerms(this.selectedCurriculum())
  );
  readonly gradeOptions = computed<IGradeOption[]>(() =>
    this.gradesStore.getGradeOptionsForCurriculum(this.selectedCurriculum())
  );

  // General Quizzes (grade-scoped, term-scoped when curriculum has terms, not tied to a unit or placement)
  readonly generalQuizzes = computed<AssessmentAdminItem[]>(() => {
    const curr = this.selectedCurriculum();
    const grade = this.selectedGrade();
    const term = this.selectedTerm();
    const hasTerms = this.currentCurriculumHasTerms();
    return (this.gradeAssessments() || []).filter((asm) => {
      if (asm.unitId || asm.isPlacementTest) return false;
      if (asm.curriculum && asm.curriculum !== curr) return false;
      if (asm.gradeLevel && asm.gradeLevel !== grade) return false;
      if (hasTerms && asm.term && asm.term !== 'ALL_TERMS' && asm.term !== term) return false;
      return true;
    });
  });

  // Placement Tests (filtered strictly by Curriculum + Grade regardless of Term)
  readonly placementTests = computed<AssessmentAdminItem[]>(() => {
    const curr = this.selectedCurriculum();
    const grade = this.selectedGrade();
    return (this.gradeAssessments() || []).filter((asm) => {
      if (!asm.isPlacementTest) return false;
      if (asm.curriculum && asm.curriculum !== curr) return false;
      if (asm.gradeLevel && asm.gradeLevel !== grade) return false;
      return true;
    });
  });

  // Direct Signal References to AssessmentEditorStore
  readonly isAssessmentEditorOpen = this.editorStore.isEditorOpen;
  readonly activeAssessment = this.editorStore.activeAssessment as unknown as WritableSignal<AssessmentAdminItem | null>;
  readonly autoRegradeWarning = this.editorStore.autoRegradeWarning;
  readonly isRefSheetActiveInCurriculum = this.editorStore.isRefSheetActiveInEditor;
  readonly isAiExtractionModalOpen = this.editorStore.isAiExtractionModalOpen;
  readonly isManualSlicerOpen = this.editorStore.isManualSlicerOpen;
  readonly cachedFileSession = this.editorStore.cachedFileSession;
  readonly activeQuestionForSlicing = this.editorStore.activeQuestionForSlicing;
  readonly isMathKeyboardOpen = this.editorStore.isMathKeyboardOpen;
  readonly mathKeyboardTarget = this.editorStore.mathKeyboardTarget;
  readonly editingQuestionId = this.editorStore.editingQuestionId;
  readonly newQuestionType = this.editorStore.newQuestionType;
  readonly newQuestionTextAr = this.editorStore.newQuestionTextAr;
  readonly newQuestionImageUrl = this.editorStore.newQuestionImageUrl;
  readonly newQuestionOptions = this.editorStore.newQuestionOptions;
  readonly newQuestionCorrectIndex = this.editorStore.newQuestionCorrectIndex;
  readonly newQuestionAcceptedAnswers = this.editorStore.newQuestionAcceptedAnswers;
  readonly newQuestionPoints = this.editorStore.newQuestionPoints;
  readonly newQuestionModuleIndex = this.editorStore.newQuestionModuleIndex;
  readonly moduleFilterTab = this.editorStore.moduleFilterTab;
  readonly module1QuestionsCount = this.editorStore.module1QuestionsCount;
  readonly module2QuestionsCount = this.editorStore.module2QuestionsCount;
  readonly filteredQuestions = this.editorStore.editorFilteredQuestions;
  private readonly assessmentFileSessions = this.editorStore.assessmentFileSessions;

  constructor() {
    this.gradesStore.bindCallbacks({
      onToast: (t) => this.toastTriggered.emit(t),
      onConfirm: (title, msg, act, destructive, confirmLbl, cancelLbl) =>
        this.openConfirm(title, msg, act, destructive, confirmLbl, cancelLbl),
      onGradeAutoSelect: (code) => this.gradeChange.emit(code)
    });

    this.editorStore.bindCallbacks({
      modalNavId: 'curriculum-assessment-editor',
      studioContext: 'CURRICULUM_STUDIO',
      getDefaultScope: () => ({
        curriculum: this.selectedCurriculum(),
        gradeLevel: this.selectedGrade(),
        term: this.selectedTerm()
      }),
      onToast: (t) => this.toastTriggered.emit(t),
      onSyncItem: (asm) => {
        this.assessmentSaved.emit(this.toAssessmentAdminItem(asm));
      },
      onSavedSuccess: (savedAsm, wasRegrade) => {
        const finalDuration = savedAsm.isMultiModule
          ? (Number(savedAsm.module1TimeMinutes) || 35) + (Number(savedAsm.module2TimeMinutes) || 35)
          : savedAsm.durationMinutes;
        const adminItem = this.toAssessmentAdminItem({ ...savedAsm, durationMinutes: finalDuration });
        this.pendingDraft.set(null);
        this.assessmentSaved.emit(adminItem);
        this.toastTriggered.emit({
          text: wasRegrade ? 'تم الحفظ وإعادة التصحيح' : 'تم حفظ التقييم بنجاح',
          type: 'success'
        });
      },
      onClosed: () => {},
      onConfirmDeleteQuestion: (order, confirmFn) => {
        this.openConfirm(
          'حذف السؤال',
          `حذف السؤال #${order}؟`,
          confirmFn,
          true,
          'نعم، احذف السؤال',
          'إلغاء'
        );
      },
      onTriggerDraftAutoSave: (immediate) => this.triggerDraftAutoSave(immediate)
    });
  }

  ngOnInit(): void {
    this.loadActiveGrades();
    this.checkForPendingDrafts();
  }

  ngOnDestroy(): void {
    this.editorStore.isDestroyed = true;
    this.isMathKeyboardOpen.set(false);
    this.mathKeyboardTarget.set(null);
  }

  @HostListener('window:beforeunload')
  onBeforeUnload(): void {
    if (this.isAssessmentEditorOpen() && this.activeAssessment()) {
      this.triggerDraftAutoSave(true);
    }
  }

  // =========================================================================
  // Preview Modal
  // =========================================================================

  openPreviewModal(asm: AssessmentItem): void {
    this.viewTransition.run(() => {
      this.previewAssessment.set(asm);
      this.isPreviewModalOpen.set(true);
    });
  }

  openAssessmentPreview(asm: AssessmentAdminItem): void {
    this.openPreviewModal(this.toAssessmentItem(asm));
  }

  formatScheduleDateTime(iso?: string | null): string {
    if (!iso) return '';
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return iso;
    return parsed.toLocaleString(this.langService.isArabic() ? 'ar-EG' : 'en-US', {
      dateStyle: 'short',
      timeStyle: 'short'
    });
  }

  formatScheduleBadge(asm: AssessmentAdminItem): string {
    const isAr = this.langService.isArabic();
    const from = asm.availableFrom ? this.formatScheduleDateTime(asm.availableFrom) : '';
    const until = asm.availableUntil ? this.formatScheduleDateTime(asm.availableUntil) : '';
    if (from && until) {
      return isAr ? `مجدول: ${from} ← ${until}` : `Scheduled: ${from} → ${until}`;
    }
    if (from) {
      return isAr ? `يفتح: ${from}` : `Opens: ${from}`;
    }
    if (until) {
      return isAr ? `يُغلق: ${until}` : `Closes: ${until}`;
    }
    return isAr ? 'مجدول' : 'Scheduled';
  }

  getScheduleTooltip(asm: AssessmentAdminItem): string {
    const isAr = this.langService.isArabic();
    const parts: string[] = [];
    if (asm.availableFrom) {
      parts.push(`${isAr ? 'موعد البدء:' : 'Opens:'} ${this.formatScheduleDateTime(asm.availableFrom)}`);
    }
    if (asm.availableUntil) {
      parts.push(`${isAr ? 'موعد الإغلاق:' : 'Closes:'} ${this.formatScheduleDateTime(asm.availableUntil)}`);
    }
    return parts.join(' • ');
  }

  closePreviewModal(): void {
    this.viewTransition.run(() => {
      this.isPreviewModalOpen.set(false);
      this.previewAssessment.set(null);
    });
  }

  openStudentPreview(): void {
    this.viewTransition.run(() => {
      this.isStudentPreviewOpen.set(true);
    });
  }

  closeStudentPreview(): void {
    this.viewTransition.run(() => {
      this.isStudentPreviewOpen.set(false);
    });
  }

  // =========================================================================
  // Curriculum Filter & Active Grades Delegates
  // =========================================================================

  selectCurriculum(curr: CurriculumCode | 'ALL'): void {
    if (curr === 'ALL') return;
    this.curriculumChange.emit(curr);
    if (curr === 'GULF') {
      const c = findGulfCountry(this.selectedGulfCountry());
      if (c?.grades.length) this.gradeChange.emit(c.grades[0].code);
    } else if (curr === 'INTERNATIONAL') {
      const stages = this.gradesStore.getIntlStagesForSelectedDivision();
      if (stages.length > 0) {
        const grades = this.gradesStore.getGradesForIntlStageInDivision(stages[0]);
        if (grades.length > 0) this.gradeChange.emit(grades[0].code);
      }
    } else {
      const track = this.allCurriculaTracks().find((t) => t.code === curr);
      if (track?.grades.length) this.gradeChange.emit(track.grades[0].code);
    }
  }

  selectGrade(grade: string): void {
    this.gradeChange.emit(grade);
  }

  selectTerm(term: AcademicTermCode | 'ALL'): void {
    if (term === 'ALL') return;
    this.termChange.emit(term);
  }

  selectGulfCountry(code: AdminGulfCountryCode | 'ALL'): void {
    if (code === 'ALL') return;
    this.gradesStore.selectGulfCountry(code, this.selectedGrade());
  }

  selectIntlDivision(code: AdminIntlDivisionCode | 'ALL'): void {
    if (code === 'ALL') return;
    this.gradesStore.selectIntlDivision(code);
  }

  loadActiveGrades(): void {
    this.gradesStore.loadActiveGrades();
  }

  toggleOverviewTrack(trackCode: string): void {
    this.gradesStore.toggleOverviewTrack(trackCode);
  }

  isOverviewTrackExpanded(trackCode: string): boolean {
    return this.gradesStore.isOverviewTrackExpanded(trackCode);
  }

  getActiveGradesCountForList(grades: IGradeOption[]): number {
    return this.gradesStore.getActiveGradesCountForList(grades);
  }

  selectModalGulfCountry(code: AdminGulfCountryCode): void {
    this.gradesStore.selectModalGulfCountry(code);
  }

  selectModalIntlDivision(code: string): void {
    this.gradesStore.selectModalIntlDivision(code);
  }

  getGulfStagesForModal(track?: ICurriculumTrack): ICurriculumStage[] {
    return this.gradesStore.getGulfStagesForModal(track);
  }

  getGradesForGulfStage(stage: { gradeCodes?: readonly string[] }, track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getGradesForGulfStage(stage, track);
  }

  getOtherGulfGrades(track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getOtherGulfGrades(track);
  }

  getDisplayedGradesForTrack(track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getDisplayedGradesForTrack(track);
  }

  getOverviewGradesForTrack(track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getOverviewGradesForTrack(track);
  }

  getIntlDivisions(): { code: AdminIntlDivisionCode; nameAr: string; nameEn: string; iconName?: string; flag: string }[] {
    return this.gradesStore.getIntlDivisions();
  }

  getIntlStagesForSelectedDivision(): { code: string; nameAr: string; nameEn: string; gradeCodes: readonly string[] }[] {
    return this.gradesStore.getIntlStagesForSelectedDivision();
  }

  getGradesForIntlStageInDivision(stage: { gradeCodes: readonly string[] }): IGradeOption[] {
    return this.gradesStore.getGradesForIntlStageInDivision(stage);
  }

  getIntlDivisionsForModal(track: ICurriculumTrack): ICurriculumDivision[] {
    return this.gradesStore.getIntlDivisionsForModal(track);
  }

  getStagesForModalIntlDivision(track: ICurriculumTrack): ICurriculumStage[] {
    return this.gradesStore.getStagesForModalIntlDivision(track);
  }

  getGradesForIntlStage(stage: ICurriculumStage, track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getGradesForIntlStage(stage, track);
  }

  getOtherIntlGrades(track: ICurriculumTrack): IGradeOption[] {
    return this.gradesStore.getOtherIntlGrades(track);
  }

  getDivisionIcon(name?: string, code?: string): AppIconName {
    return this.gradesStore.getDivisionIcon(name, code);
  }

  getCurriculumTrackName(code: CurriculumCode): string {
    return this.gradesStore.getCurriculumTrackName(code);
  }

  openGradesModal(): void {
    this.gradesStore.openGradesModal();
  }

  openAddGrade(trackCode?: CurriculumCode): void {
    this.gradesStore.openAddGrade(trackCode || this.selectedCurriculum() || 'EGYPTIAN');
  }

  openEditGrade(trackCode: CurriculumCode, grade: IGradeOption): void {
    this.gradesStore.openEditGrade(trackCode, grade);
  }

  onModalAddGradeCountryChange(code: AdminGulfCountryCode): void {
    this.gradesStore.onModalAddGradeCountryChange(code);
  }

  onModalGradeChange(code: string): void {
    this.gradesStore.onModalGradeChange(code);
  }

  onCustomGradeCodeChange(val: string): void {
    this.gradesStore.onCustomGradeCodeChange(val);
  }

  saveGradeModal(): void {
    this.gradesStore.saveGradeModal();
  }

  openEditTrackName(trackCode: CurriculumCode): void {
    this.gradesStore.openEditTrackName(trackCode);
  }

  openEditDivisionName(trackCode: CurriculumCode, divisionCode: string): void {
    this.gradesStore.openEditDivisionName(trackCode, divisionCode);
  }

  openEditStageName(trackCode: CurriculumCode, divisionCode: string, stageCode: string): void {
    this.gradesStore.openEditStageName(trackCode, divisionCode, stageCode);
  }

  saveTitleEditModal(): void {
    this.gradesStore.saveTitleEditModal();
  }

  moveGradeUp(trackCode: CurriculumCode, gradeCode: string, event?: Event, viewGrades?: IGradeOption[]): void {
    this.gradesStore.moveGrade(trackCode, gradeCode, -1, event, viewGrades);
  }

  moveGradeDown(trackCode: CurriculumCode, gradeCode: string, event?: Event, viewGrades?: IGradeOption[]): void {
    this.gradesStore.moveGrade(trackCode, gradeCode, 1, event, viewGrades);
  }

  moveStageUp(trackCode: CurriculumCode, divisionCode: string, stageCode: string): void {
    this.gradesStore.moveStage(trackCode, divisionCode, stageCode, -1);
  }

  moveStageDown(trackCode: CurriculumCode, divisionCode: string, stageCode: string): void {
    this.gradesStore.moveStage(trackCode, divisionCode, stageCode, 1);
  }

  moveGulfStageUp(trackCode: CurriculumCode, countryCode: string, stageCode: string): void {
    this.gradesStore.moveGulfStage(trackCode, countryCode, stageCode, -1);
  }

  moveGulfStageDown(trackCode: CurriculumCode, countryCode: string, stageCode: string): void {
    this.gradesStore.moveGulfStage(trackCode, countryCode, stageCode, 1);
  }

  // =========================================================================
  // Confirm Dialog
  // =========================================================================

  openConfirm(
    title: string,
    message: string,
    action: () => void,
    isDestructive = false,
    confirmLabel = 'تأكيد',
    cancelLabel = 'إلغاء'
  ): void {
    this.confirmDialog.set({
      isOpen: true,
      title,
      message,
      confirmLabel,
      cancelLabel,
      isDestructive,
      action
    });
  }

  closeConfirm(): void {
    this.confirmDialog.update((s) => ({ ...s, isOpen: false }));
  }

  proceedConfirm(): void {
    const act = this.confirmDialog().action;
    this.closeConfirm();
    if (act) act();
  }

  // =========================================================================
  // Unit Package CRUD (Section 7 #3: Real Error Handling on HTTP Error)
  // =========================================================================

  togglePublish(unit: UnitPackageAdminItem): void {
    const nextState = !unit.isPublished;
    this.http.patch(`/api/v1/admin/units/${unit.id}`, { is_published: nextState }).subscribe({
      next: () => {
        this.unitUpdated.emit({ ...unit, isPublished: nextState });
        this.toastTriggered.emit({
          text: `تم ${nextState ? 'نشر' : 'إلغاء نشر'} الوحدة`,
          type: 'success'
        });
      },
      error: (err) => {
        const msg =
          err?.error?.error?.message ||
          err?.error?.message ||
          (this.langService.isArabic()
            ? 'تعذر تحديث حالة نشر الوحدة.'
            : 'Failed to update unit publish status.');
        this.toastTriggered.emit({ text: msg, type: 'error' });
      }
    });
  }

  moveUnitUp(index: number): void {
    if (index <= 0 || this.isReorderingUnit()) return;
    this.reorderUnitsByIndex(index, index - 1);
  }

  moveUnitDown(index: number): void {
    if (index >= this.units().length - 1 || this.isReorderingUnit()) return;
    this.reorderUnitsByIndex(index, index + 1);
  }

  private reorderUnitsByIndex(fromIndex: number, toIndex: number): void {
    const originalList = [...this.units()];
    const currentList = [...originalList];
    const temp = currentList[fromIndex];
    const target = currentList[toIndex];
    if (!temp || !target) return;
    currentList[fromIndex] = target;
    currentList[toIndex] = temp;
    const reindexed = currentList.map((u, i) => ({ ...u, order: i + 1 }));
    this.unitsReordered.emit(reindexed);

    this.isReorderingUnit.set(true);
    const payload = {
      unitIds: reindexed.map((u) => u.id),
      items: reindexed.map((u, idx) => ({ id: u.id, order_index: idx + 1, order: idx + 1 }))
    };

    this.http.put<{ success: boolean }>('/api/v1/admin/curriculum-units/reorder', payload).subscribe({
      next: () => {
        this.isReorderingUnit.set(false);
        this.toastTriggered.emit({
          text: this.langService.isArabic() ? 'تم تحديث وترتيب الوحدات بنجاح' : 'Units order updated successfully',
          type: 'success'
        });
      },
      error: (err) => {
        this.isReorderingUnit.set(false);
        this.unitsReordered.emit(originalList);
        this.toastTriggered.emit({
          text:
            err?.error?.message ||
            (this.langService.isArabic() ? 'تعذر حفظ ترتيب الوحدات' : 'Failed to save unit order'),
          type: 'error'
        });
      }
    });
  }

  deleteUnit(unit: UnitPackageAdminItem): void {
    this.openConfirm(
      'حذف الوحدة',
      `حذف الوحدة "${unit.titleAr}" نهائياً؟`,
      () => {
        this.http.delete(`/api/v1/admin/units/${unit.id}`).subscribe({
          next: () => {
            this.unitDeleted.emit(unit.id);
            this.toastTriggered.emit({ text: 'تم حذف الوحدة', type: 'warning' });
          },
          error: (err) => {
            const msg =
              err?.error?.error?.message ||
              err?.error?.message ||
              (this.langService.isArabic() ? 'تعذر حذف الوحدة.' : 'Failed to delete unit.');
            this.toastTriggered.emit({ text: msg, type: 'error' });
          }
        });
      },
      true,
      'نعم، احذف',
      'إلغاء'
    );
  }

  hasDiscount(unit: UnitPackageAdminItem): boolean {
    return !!(unit.isDiscounted || (unit.originalPriceEgp && unit.originalPriceEgp > unit.priceEgp));
  }

  getDiscountPercentage(unit: UnitPackageAdminItem): number {
    if (unit.discountPercentage && unit.discountPercentage > 0) return unit.discountPercentage;
    if (unit.originalPriceEgp && unit.originalPriceEgp > unit.priceEgp) {
      return Math.round(((unit.originalPriceEgp - unit.priceEgp) / unit.originalPriceEgp) * 100);
    }
    return 0;
  }

  onDiscountToggle(isEdit: boolean): void {
    const formSignal = isEdit ? this.editUnitForm : this.unitForm;
    const cur = formSignal();
    if (!cur.isDiscounted) {
      const orig = cur.originalPriceEgp || Math.round(cur.priceEgp * 1.25) || 500;
      const pct = cur.discountPercentage || 20;
      formSignal.set({
        ...cur,
        isDiscounted: true,
        originalPriceEgp: orig,
        discountPercentage: pct,
        priceEgp: Math.round(orig * (1 - pct / 100))
      });
    } else {
      formSignal.set({ ...cur, isDiscounted: false, originalPriceEgp: null, discountPercentage: null });
    }
  }

  onOriginalPriceChange(isEdit: boolean, rawVal: any): void {
    const orig = Number(rawVal) || 0;
    const formSignal = isEdit ? this.editUnitForm : this.unitForm;
    const cur = formSignal();
    if (orig > 0 && cur.discountPercentage && cur.discountPercentage > 0) {
      formSignal.set({ ...cur, originalPriceEgp: orig, priceEgp: Math.round(orig * (1 - cur.discountPercentage / 100)) });
    } else if (orig > cur.priceEgp && cur.priceEgp > 0) {
      formSignal.set({ ...cur, originalPriceEgp: orig, discountPercentage: Math.round(((orig - cur.priceEgp) / orig) * 100) });
    } else {
      formSignal.set({ ...cur, originalPriceEgp: orig });
    }
  }

  onDiscountPercentageChange(isEdit: boolean, rawVal: any): void {
    const pct = Math.min(99, Math.max(1, Number(rawVal) || 0));
    const formSignal = isEdit ? this.editUnitForm : this.unitForm;
    const cur = formSignal();
    formSignal.set({
      ...cur,
      discountPercentage: pct,
      priceEgp: cur.originalPriceEgp && cur.originalPriceEgp > 0 ? Math.round(cur.originalPriceEgp * (1 - pct / 100)) : cur.priceEgp
    });
  }

  onFinalPriceChange(isEdit: boolean, rawVal: any): void {
    const price = Math.max(0, Number(rawVal) || 0);
    const formSignal = isEdit ? this.editUnitForm : this.unitForm;
    const cur = formSignal();
    const pct =
      cur.originalPriceEgp && cur.originalPriceEgp > price
        ? Math.round(((cur.originalPriceEgp - price) / cur.originalPriceEgp) * 100)
        : cur.discountPercentage;
    formSignal.set({ ...cur, priceEgp: price, discountPercentage: pct });
  }

  openCreateUnitModal(): void {
    this.unitForm.set(this.emptyUnitForm(350));
    this.isUnitModalOpen.set(true);
  }

  openEditUnitModal(unit: UnitPackageAdminItem): void {
    const origPrice = unit.originalPriceEgp || null;
    const hasDiscount = !!(unit.isDiscounted || (origPrice && origPrice > unit.priceEgp));
    const pct =
      unit.discountPercentage ||
      (hasDiscount && origPrice && origPrice > unit.priceEgp
        ? Math.round(((origPrice - unit.priceEgp) / origPrice) * 100)
        : null);
    this.editingUnitId.set(unit.id);
    this.editUnitForm.set({
      titleAr: unit.titleAr,
      titleEn: unit.titleEn || '',
      priceEgp: unit.priceEgp || 350,
      originalPriceEgp: origPrice,
      discountPercentage: pct,
      isDiscounted: hasDiscount,
      type: unit.type || 'STUDY_UNIT'
    });
    this.isEditUnitModalOpen.set(true);
  }

  saveUnitPackage(): void {
    const form = this.unitForm();
    if (!form.titleAr.trim()) {
      this.toastTriggered.emit({ text: 'أدخل عنوان الوحدة', type: 'error' });
      return;
    }
    const titleEn = form.titleEn?.trim() || form.titleAr.trim();
    const cleanSlug = titleEn.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'unit';
    const isDiscountActive = form.isDiscounted && !!form.originalPriceEgp && form.originalPriceEgp > form.priceEgp;
    const originalPrice = isDiscountActive ? Number(form.originalPriceEgp) : null;
    const discountPct = isDiscountActive
      ? form.discountPercentage
        ? Number(form.discountPercentage)
        : Math.round(((originalPrice! - form.priceEgp) / originalPrice!) * 100)
      : null;

    const payload = {
      title_ar: form.titleAr.trim(),
      title_en: titleEn,
      slug: `${cleanSlug}-${Date.now().toString(36)}`,
      curriculum: this.selectedCurriculum(),
      grade_level: this.selectedGrade(),
      academic_term: this.selectedTerm(),
      package_type: form.type,
      price_egp: form.priceEgp,
      original_price_egp: originalPrice,
      discount_percentage: discountPct,
      is_discounted: isDiscountActive,
      is_published: true
    };

    this.http.post<{ success: boolean; data: any }>('/api/v1/admin/units', payload).subscribe({
      next: (res) => {
        const c = res?.data;
        this.unitCreated.emit({
          id: c?._id || c?.id,
          order: c?.order_index ?? this.units().length + 1,
          titleAr: c?.title_ar || form.titleAr.trim(),
          titleEn: c?.title_en || titleEn,
          curriculum: c?.curriculum || this.selectedCurriculum(),
          gradeLevel: c?.grade_level || this.selectedGrade(),
          term: c?.academic_term || this.selectedTerm(),
          type: c?.package_type || form.type,
          isPublished: c?.is_published ?? true,
          priceEgp: c?.price_egp ?? form.priceEgp,
          originalPriceEgp: c?.original_price_egp ?? originalPrice,
          discountPercentage: c?.discount_percentage ?? discountPct,
          isDiscounted: c?.is_discounted ?? isDiscountActive,
          lectures: [],
          assessments: []
        });
        this.isUnitModalOpen.set(false);
        this.toastTriggered.emit({ text: 'تم إنشاء الوحدة', type: 'success' });
      },
      error: (err) => {
        this.toastTriggered.emit({
          text: err?.error?.error?.message || err?.error?.message || 'تعذر الإنشاء. راجع البيانات.',
          type: 'error'
        });
      }
    });
  }

  saveEditedUnit(): void {
    const unitId = this.editingUnitId();
    const form = this.editUnitForm();
    if (!unitId || !form.titleAr.trim()) {
      this.toastTriggered.emit({ text: 'أدخل عنوان الوحدة', type: 'error' });
      return;
    }
    const isDiscountActive = form.isDiscounted && !!form.originalPriceEgp && form.originalPriceEgp > form.priceEgp;
    const originalPrice = isDiscountActive ? Number(form.originalPriceEgp) : null;
    const discountPct = isDiscountActive
      ? form.discountPercentage
        ? Number(form.discountPercentage)
        : Math.round(((originalPrice! - form.priceEgp) / originalPrice!) * 100)
      : null;

    const payload = {
      title_ar: form.titleAr.trim(),
      title_en: form.titleEn?.trim() || form.titleAr.trim(),
      package_type: form.type,
      price_egp: form.priceEgp,
      original_price_egp: originalPrice,
      discount_percentage: discountPct,
      is_discounted: isDiscountActive
    };

    this.http.patch<{ success: boolean; data: any }>(`/api/v1/admin/units/${unitId}`, payload).subscribe({
      next: (res) => {
        const u = res?.data;
        const target = this.units().find((item) => item.id === unitId);
        if (target) {
          this.unitUpdated.emit({
            ...target,
            titleAr: u?.title_ar || form.titleAr.trim(),
            titleEn: u?.title_en || form.titleEn?.trim() || target.titleEn,
            priceEgp: u?.price_egp ?? form.priceEgp,
            originalPriceEgp: u?.original_price_egp !== undefined ? u.original_price_egp : originalPrice,
            discountPercentage: u?.discount_percentage !== undefined ? u.discount_percentage : discountPct,
            isDiscounted: u?.is_discounted !== undefined ? u.is_discounted : isDiscountActive,
            type: u?.package_type || form.type
          });
        }
        this.isEditUnitModalOpen.set(false);
        this.toastTriggered.emit({ text: 'تم تحديث الوحدة', type: 'success' });
      },
      error: (err) => {
        this.toastTriggered.emit({
          text: err?.error?.error?.message || err?.error?.message || 'تعذر تحديث الوحدة.',
          type: 'error'
        });
      }
    });
  }

  // =========================================================================
  // Lecture CRUD
  // =========================================================================

  openLectureModal(unit: UnitPackageAdminItem): void {
    if (!unit.id || unit.id.startsWith('unit_')) {
      this.toastTriggered.emit({ text: 'أنشئ وحدة صالحة أولاً', type: 'error' });
      return;
    }
    this.activeUnitForLecture.set(unit);
    this.lectureForm.set(this.emptyLectureForm());
    this.isLectureModalOpen.set(true);
  }

  openEditLectureModal(unit: UnitPackageAdminItem, lec: LectureAdminItem): void {
    this.activeUnitForLecture.set(unit);
    this.editingLectureId.set(lec.id);
    this.editLectureForm.set({
      titleAr: lec.titleAr,
      youtubeUrl: lec.youtubeUrl || '',
      googleDrivePdfFileId: lec.googleDrivePdfFileId || '',
      isPrintAllowed: lec.isPrintAllowed ?? true,
      durationMinutes: lec.durationMinutes || 0,
      isFreeTrial: !!lec.isFreeTrial,
      xpReward: lec.xpReward !== undefined ? lec.xpReward : null
    });
    this.isEditLectureModalOpen.set(true);
  }

  saveLecture(): void {
    const unit = this.activeUnitForLecture();
    const form = this.lectureForm();
    if (!unit || !form.titleAr.trim()) return;
    if (!unit.id || unit.id.startsWith('unit_')) {
      this.toastTriggered.emit({ text: 'أنشئ وحدة صالحة أولاً', type: 'error' });
      return;
    }
    const sanitized = this.validateAndSanitizeLectureForm(form);
    if (!sanitized) return;

    const payload = {
      unitId: unit.id,
      titleAr: form.titleAr.trim(),
      titleEn: form.titleAr.trim(),
      youtubeUrl: (form.youtubeUrl || '').trim(),
      googleDrivePdfFileId: sanitized.driveId,
      isPrintAllowed: form.isPrintAllowed,
      durationMinutes: sanitized.hasVideo ? form.durationMinutes || 45 : 0,
      isFreeTrial: !!form.isFreeTrial,
      xpReward: form.xpReward
    };

    this.http.post<{ success: boolean; data: any }>('/api/v1/admin/lectures', payload).subscribe({
      next: (res) => {
        const c = res?.data;
        const newLec: LectureAdminItem = {
          id: c?._id || c?.id,
          order: c?.order_index || unit.lectures.length + 1,
          titleAr: form.titleAr.trim(),
          titleEn: c?.lecture_title_en || form.titleAr.trim(),
          youtubeUrl: (form.youtubeUrl || '').trim(),
          encryptedVideoId: c?.youtube_encrypted_id || '',
          googleDrivePdfFileId: sanitized.driveId,
          isPrintAllowed: form.isPrintAllowed,
          durationMinutes: sanitized.hasVideo ? form.durationMinutes || 45 : 0,
          isFreeTrial: !!form.isFreeTrial,
          xpReward: form.xpReward
        };
        this.unitUpdated.emit({ ...unit, lectures: [...unit.lectures, newLec] });
        this.isLectureModalOpen.set(false);
        this.toastTriggered.emit({ text: 'تمت إضافة المحاضرة', type: 'success' });
      },
      error: (err) => {
        this.toastTriggered.emit({
          text: err?.error?.error?.message || err?.error?.message || 'تعذر إضافة المحاضرة.',
          type: 'error'
        });
      }
    });
  }

  saveEditedLecture(): void {
    const unit = this.activeUnitForLecture();
    const lectureId = this.editingLectureId();
    const form = this.editLectureForm();
    if (!unit || !lectureId || !form.titleAr.trim()) return;
    const sanitized = this.validateAndSanitizeLectureForm(form);
    if (!sanitized) return;

    const payload = {
      titleAr: form.titleAr.trim(),
      titleEn: form.titleAr.trim(),
      youtubeUrl: (form.youtubeUrl || '').trim(),
      googleDrivePdfFileId: sanitized.driveId,
      isPrintAllowed: form.isPrintAllowed,
      durationMinutes: sanitized.hasVideo ? form.durationMinutes || 45 : 0,
      isFreeTrial: !!form.isFreeTrial,
      xpReward: form.xpReward
    };

    this.http.patch<{ success: boolean; data: any }>(`/api/v1/admin/lectures/${lectureId}`, payload).subscribe({
      next: (res) => {
        const d = res?.data;
        const updatedLectures = unit.lectures.map((l) =>
          l.id === lectureId
            ? {
                ...l,
                titleAr: form.titleAr.trim(),
                titleEn: d?.lecture_title_en || form.titleAr.trim(),
                youtubeUrl: (form.youtubeUrl || '').trim(),
                googleDrivePdfFileId: sanitized.driveId,
                isPrintAllowed: form.isPrintAllowed,
                durationMinutes: sanitized.hasVideo ? form.durationMinutes || 45 : 0,
                isFreeTrial: !!form.isFreeTrial,
                xpReward: form.xpReward,
                encryptedVideoId: d?.youtube_encrypted_id || (form.youtubeUrl?.trim() ? l.encryptedVideoId : '')
              }
            : l
        );
        this.unitUpdated.emit({ ...unit, lectures: updatedLectures });
        this.isEditLectureModalOpen.set(false);
        this.toastTriggered.emit({ text: 'تم تحديث المحاضرة', type: 'success' });
      },
      error: (err) => {
        this.toastTriggered.emit({
          text: err?.error?.error?.message || err?.error?.message || 'تعذر تحديث المحاضرة.',
          type: 'error'
        });
      }
    });
  }

  moveLectureUp(unit: UnitPackageAdminItem, index: number): void {
    if (index <= 0 || this.isReorderingLecture()) return;
    this.reorderLecturesByIndex(unit, index, index - 1);
  }

  moveLectureDown(unit: UnitPackageAdminItem, index: number): void {
    if (index >= (unit.lectures || []).length - 1 || this.isReorderingLecture()) return;
    this.reorderLecturesByIndex(unit, index, index + 1);
  }

  private reorderLecturesByIndex(unit: UnitPackageAdminItem, fromIndex: number, toIndex: number): void {
    const originalLectures = [...(unit.lectures || [])];
    const list = [...originalLectures];
    const temp = list[fromIndex];
    const target = list[toIndex];
    if (!temp || !target) return;
    list[fromIndex] = target;
    list[toIndex] = temp;
    const reindexed = list.map((l, i) => ({ ...l, order: i + 1 }));
    this.unitUpdated.emit({ ...unit, lectures: reindexed });

    this.isReorderingLecture.set(true);
    const payload = {
      unitId: unit.id,
      lectureIds: reindexed.map((l) => l.id),
      items: reindexed.map((l, idx) => ({ id: l.id, order_index: idx + 1, order: idx + 1 }))
    };

    this.http.put<{ success: boolean }>('/api/v1/admin/lectures/reorder', payload).subscribe({
      next: () => {
        this.isReorderingLecture.set(false);
        this.toastTriggered.emit({
          text: this.langService.isArabic() ? 'تم حفظ ترتيب المحاضرات بنجاح' : 'Lectures order saved successfully',
          type: 'success'
        });
      },
      error: (err) => {
        this.isReorderingLecture.set(false);
        this.unitUpdated.emit({ ...unit, lectures: originalLectures });
        this.toastTriggered.emit({
          text:
            err?.error?.message ||
            (this.langService.isArabic() ? 'تعذر حفظ ترتيب المحاضرات' : 'Failed to save lecture order'),
          type: 'error'
        });
      }
    });
  }

  deleteLecture(unit: UnitPackageAdminItem, lectureId: string): void {
    const lec = unit.lectures.find((l) => l.id === lectureId);
    const lecTitle = lec
      ? (this.langService.isArabic() ? lec.titleAr || lec.titleEn : lec.titleEn || lec.titleAr) ||
        `محاضرة ${lec.order || 1}`
      : '';
    this.openConfirm(
      this.langService.isArabic() ? 'حذف المحاضرة' : 'Delete Lecture',
      this.langService.isArabic()
        ? `هل أنتِ متأكدة من حذف المحاضرة "${lecTitle}" نهائياً؟ سيتم فك ارتباط أي كويز أو واجب مرتبط بها.`
        : `Are you sure you want to permanently delete lecture "${lecTitle}"?`,
      () => {
        this.http.delete(`/api/v1/admin/lectures/${lectureId}`).subscribe({
          next: () => {
            const updatedAssessments = (unit.assessments || []).map((a) =>
              a.lectureId === lectureId ? { ...a, lectureId: null } : a
            );
            this.unitUpdated.emit({
              ...unit,
              lectures: unit.lectures.filter((l) => l.id !== lectureId).map((l, idx) => ({ ...l, order: idx + 1 })),
              assessments: updatedAssessments
            });
            this.toastTriggered.emit({
              text: this.langService.isArabic() ? 'تم حذف المحاضرة بنجاح' : 'Lecture deleted successfully',
              type: 'warning'
            });
          },
          error: (err) => {
            this.toastTriggered.emit({
              text: err?.error?.error?.message || err?.error?.message || 'تعذر حذف المحاضرة',
              type: 'error'
            });
          }
        });
      },
      true,
      this.langService.isArabic() ? 'نعم، احذف المحاضرة' : 'Yes, Delete',
      this.langService.isArabic() ? 'إلغاء' : 'Cancel'
    );
  }

  toggleLectureFree(unit: UnitPackageAdminItem, lec: LectureAdminItem, event?: Event): void {
    event?.stopPropagation();
    const prev = !!(lec.isFree || lec.isFreeTrial);
    const next = !prev;
    lec.isFree = next;
    lec.isFreeTrial = next;

    this.http
      .patch<{ success: boolean; data: any; message?: string }>(`/api/v1/admin/lectures/${lec.id}/toggle-free`, {})
      .subscribe({
        next: (res) => {
          this.toastTriggered.emit({
            text:
              res?.message ||
              (next
                ? this.langService.isArabic()
                  ? 'المحاضرة متاحة مجاناً'
                  : 'Lecture is free'
                : this.langService.isArabic()
                  ? 'المحاضرة للمشتركين فقط'
                  : 'Lecture is private'),
            type: 'success'
          });
        },
        error: (err) => {
          lec.isFree = prev;
          lec.isFreeTrial = prev;
          this.toastTriggered.emit({
            text: err?.error?.error?.message || err?.error?.message || 'تعذر تعديل الحالة',
            type: 'error'
          });
        }
      });
  }

  getAssessmentForLecture(unit: UnitPackageAdminItem, lectureId: string): AssessmentAdminItem | undefined {
    return (unit.assessments || []).find((a) => a.lectureId === lectureId);
  }

  // =========================================================================
  // Unified Create & Edit Assessment Modals (Section 7 #1)
  // =========================================================================

  openCreateAssessmentModal(unit: UnitPackageAdminItem, targetLectureId?: string): void {
    this.activeUnitForAssessment.set(unit);
    this.createErrorMessage.set(null);
    this.isRefSheetActiveInCreateAssessment.set(false);
    this.newAssessmentForm.set({
      titleAr: '',
      type: 'QUIZ',
      durationMinutes: 20,
      passPercentage: 60,
      maxAttempts: 3,
      calculatorType: 'NONE',
      xpReward: null,
      referenceSheetUrl: null,
      requiresTeacherReview: false,
      lectureId: targetLectureId || null,
      isMultiModule: false,
      module1TimeMinutes: 35,
      module2TimeMinutes: 35,
      isScheduled: false,
      availableFrom: null,
      availableUntil: null,
      isPlacementTest: false
    });
    this.isCreateAssessmentModalOpen.set(true);
  }

  openCreateGeneralAssessmentModal(): void {
    this.activeUnitForAssessment.set(null);
    this.createErrorMessage.set(null);
    this.isRefSheetActiveInCreateAssessment.set(false);
    this.newAssessmentForm.set({
      titleAr: '',
      type: 'QUIZ',
      durationMinutes: 20,
      passPercentage: 60,
      maxAttempts: 3,
      calculatorType: 'NONE',
      xpReward: null,
      referenceSheetUrl: null,
      requiresTeacherReview: false,
      lectureId: null,
      isMultiModule: false,
      module1TimeMinutes: 35,
      module2TimeMinutes: 35,
      isScheduled: false,
      availableFrom: null,
      availableUntil: null,
      isPlacementTest: false
    });
    this.isCreateAssessmentModalOpen.set(true);
  }

  openCreatePlacementTestModal(): void {
    this.activeUnitForAssessment.set(null);
    this.createErrorMessage.set(null);
    this.isRefSheetActiveInCreateAssessment.set(false);
    this.newAssessmentForm.set({
      titleAr: '',
      type: 'COMPREHENSIVE_EXAM',
      durationMinutes: 45,
      passPercentage: 60,
      maxAttempts: 1,
      calculatorType: 'NONE',
      xpReward: 0,
      referenceSheetUrl: null,
      requiresTeacherReview: false,
      lectureId: null,
      isMultiModule: false,
      module1TimeMinutes: 35,
      module2TimeMinutes: 35,
      isScheduled: false,
      availableFrom: null,
      availableUntil: null,
      isPlacementTest: true
    });
    this.isCreateAssessmentModalOpen.set(true);
  }

  onCreateModalFormChange(next: AssessmentSettingsFormValue): void {
    const prev = this.newAssessmentForm();
    const isStandalone = !this.activeUnitForAssessment();
    let nextIsPlacement = isStandalone && !!next.isPlacementTest;
    let nextType = next.assessmentType;
    let nextRequiresTeacherReview = next.requiresTeacherReview;
    let nextXpReward = next.xpReward ?? null;
    let nextMaxAttempts = next.maxAttempts;

    if (nextType === 'HOMEWORK' && !nextIsPlacement) {
      nextIsPlacement = false;
    } else if (nextIsPlacement && !prev.isPlacementTest) {
      if (nextType === 'HOMEWORK') {
        nextType = 'COMPREHENSIVE_EXAM';
        nextRequiresTeacherReview = false;
        if (nextMaxAttempts === 5) nextMaxAttempts = 1;
      }
      if (nextXpReward === null || nextXpReward === undefined) {
        nextXpReward = 0;
      }
    }

    this.newAssessmentForm.set({
      titleAr: next.titleAr,
      type: nextType,
      durationMinutes: next.durationMinutes,
      passPercentage: next.passPercentage,
      maxAttempts: nextMaxAttempts,
      calculatorType: next.calculatorType,
      xpReward: nextXpReward,
      referenceSheetUrl: next.referenceSheetUrl,
      requiresTeacherReview: nextRequiresTeacherReview,
      lectureId: next.lectureId,
      isMultiModule: next.isMultiModule,
      module1TimeMinutes: next.module1TimeMinutes,
      module2TimeMinutes: next.module2TimeMinutes,
      isScheduled: next.isScheduled,
      availableFrom: next.availableFrom,
      availableUntil: next.availableUntil,
      isPlacementTest: nextIsPlacement
    });
  }

  setAssessmentType(type: 'QUIZ' | 'HOMEWORK' | 'COMPREHENSIVE_EXAM'): void {
    this.newAssessmentForm.update((prev) => ({
      ...prev,
      type,
      durationMinutes: type === 'HOMEWORK' ? 60 : type === 'COMPREHENSIVE_EXAM' ? 45 : 20,
      maxAttempts: type === 'HOMEWORK' ? 5 : prev.type === 'HOMEWORK' ? 3 : (prev.maxAttempts ?? 3),
      requiresTeacherReview: type === 'HOMEWORK' ? true : prev.requiresTeacherReview,
      isMultiModule: type === 'HOMEWORK' ? false : prev.isMultiModule,
      isPlacementTest: type === 'HOMEWORK' ? false : prev.isPlacementTest
    }));
  }

  toggleCreateAssessmentMultiModule(): void {
    this.newAssessmentForm.update((f) => ({
      ...f,
      isMultiModule: !f.isMultiModule,
      module1TimeMinutes: f.module1TimeMinutes || 35,
      module2TimeMinutes: f.module2TimeMinutes || 35
    }));
  }

  setReferenceSheetActiveInCreateAssessment(active: boolean): void {
    this.isRefSheetActiveInCreateAssessment.set(active);
    if (!active) this.newAssessmentForm.update((f) => ({ ...f, referenceSheetUrl: null }));
  }

  onReferenceSheetUploadedInCreateAssessment(url: string): void {
    if (url) {
      this.newAssessmentForm.update((f) => ({ ...f, referenceSheetUrl: url }));
      this.isRefSheetActiveInCreateAssessment.set(true);
      this.toastTriggered.emit({ text: 'تم رفع ورقة القوانين', type: 'success' });
    }
  }

  removeReferenceSheetInCreateAssessment(): void {
    this.newAssessmentForm.update((f) => ({ ...f, referenceSheetUrl: null }));
    this.isRefSheetActiveInCreateAssessment.set(false);
  }

  saveNewAssessment(): void {
    this.createErrorMessage.set(null);
    const unit = this.activeUnitForAssessment();
    const form = this.newAssessmentForm();
    if (!form.titleAr.trim()) {
      const msg = this.langService.isArabic() ? 'أدخل عنوان التقييم' : 'Enter assessment title';
      this.createErrorMessage.set(msg);
      this.toastTriggered.emit({ text: msg, type: 'error' });
      return;
    }
    const isPlacement = !unit && !!form.isPlacementTest;
    const resolvedXpReward =
      isPlacement && (form.xpReward === null || form.xpReward === undefined)
        ? 0
        : form.xpReward;
    if (resolvedXpReward === null || resolvedXpReward === undefined || resolvedXpReward < 0) {
      this.createErrorMessage.set('أدخل نقاط XP للتقييم');
      this.toastTriggered.emit({ text: 'أدخل نقاط XP للتقييم', type: 'warning' });
      return;
    }
    if (unit && (!unit.id || unit.id.startsWith('unit_'))) {
      this.toastTriggered.emit({ text: 'أنشئ وحدة صالحة أولاً', type: 'error' });
      return;
    }

    let fromIso: string | null = null;
    let untilIso: string | null = null;
    if (form.isScheduled) {
      if (!form.availableFrom && !form.availableUntil) {
        this.createErrorMessage.set('اضبط موعد الجدولة.');
        this.toastTriggered.emit({ text: 'اضبط موعد الجدولة.', type: 'error' });
        return;
      }
      const fromDate = form.availableFrom ? new Date(form.availableFrom) : null;
      const untilDate = form.availableUntil ? new Date(form.availableUntil) : null;
      if ((fromDate && isNaN(fromDate.getTime())) || (untilDate && isNaN(untilDate.getTime()))) {
        const msg = this.langService.isArabic() ? 'تاريخ الجدولة غير صالح' : 'Invalid schedule date';
        this.createErrorMessage.set(msg);
        this.toastTriggered.emit({ text: msg, type: 'error' });
        return;
      }
      if (fromDate && untilDate && untilDate <= fromDate) {
        this.createErrorMessage.set('يجب أن يلي الإغلاق البدء.');
        this.toastTriggered.emit({ text: 'يجب أن يلي الإغلاق البدء.', type: 'error' });
        return;
      }
      fromIso = fromDate ? fromDate.toISOString() : null;
      untilIso = untilDate ? untilDate.toISOString() : null;
    }

    const isHw = !isPlacement && form.type === 'HOMEWORK';
    const computedType: 'QUIZ' | 'HOMEWORK' | 'COMPREHENSIVE_EXAM' = isHw
      ? 'HOMEWORK'
      : isPlacement
        ? 'COMPREHENSIVE_EXAM'
        : form.type;
    const isMultiMod = !isHw && !!form.isMultiModule;
    const mod1Time = isMultiMod ? Number(form.module1TimeMinutes) || 35 : null;
    const mod2Time = isMultiMod ? Number(form.module2TimeMinutes) || 35 : null;
    const computedDuration = isMultiMod
      ? (Number(form.module1TimeMinutes) || 35) + (Number(form.module2TimeMinutes) || 35)
      : form.durationMinutes || (isHw ? 60 : 30);
    const passPercentage = form.passPercentage ?? 60;
    const maxAttempts = form.maxAttempts ?? (isHw ? 5 : 3);
    const requiresTeacherReview = isHw ? true : !!form.requiresTeacherReview;
    const scopedCurriculum = unit ? unit.curriculum : this.selectedCurriculum();
    const scopedGrade = unit ? unit.gradeLevel : this.selectedGrade();
    const scopedTerm = unit ? unit.term : this.selectedTerm();

    const payload = {
      unit_package_id: unit ? unit.id : null,
      ...(unit ? { lecture_id: form.lectureId || null } : {}),
      curriculum: scopedCurriculum,
      grade_level: scopedGrade,
      academic_term: scopedTerm,
      title_ar: form.titleAr.trim(),
      title_en: form.titleAr.trim(),
      assessment_type: computedType,
      time_limit_minutes: computedDuration,
      duration_minutes: computedDuration,
      is_multi_module: isMultiMod,
      module_1_time_minutes: mod1Time,
      module_2_time_minutes: mod2Time,
      min_expected_solve_sec: 10,
      pass_percentage: passPercentage,
      max_attempts: maxAttempts,
      graph_calculator: form.calculatorType,
      reference_sheet_url: form.referenceSheetUrl || null,
      available_from: fromIso,
      available_until: untilIso,
      xp_reward: Number(resolvedXpReward),
      is_placement_test: isPlacement,
      is_published: true,
      requires_teacher_review: requiresTeacherReview,
      questions: []
    };

    this.isSavingCreateAssessment.set(true);
    this.http.post<{ success: boolean; data: any }>('/api/v1/admin/assessments', payload).subscribe({
      next: (res) => {
        this.isSavingCreateAssessment.set(false);
        this.assessmentStudioService.invalidateAllCaches();
        const created = res?.data;
        const newAsmId = created?._id || created?.id;
        const newAsm: AssessmentAdminItem = {
          id: newAsmId,
          unitId: unit ? unit.id : '',
          lectureId: unit ? form.lectureId || null : null,
          curriculum: scopedCurriculum,
          gradeLevel: scopedGrade,
          term: scopedTerm,
          titleAr: form.titleAr.trim(),
          titleEn: form.titleAr.trim(),
          type: computedType,
          calculatorType: form.calculatorType,
          durationMinutes: computedDuration,
          isMultiModule: isMultiMod,
          module1TimeMinutes: mod1Time ?? undefined,
          module2TimeMinutes: mod2Time ?? undefined,
          passPercentage,
          maxAttempts,
          isScheduled: !!(fromIso || untilIso),
          availableFrom: fromIso,
          availableUntil: untilIso,
          isPublished: true,
          isPlacementTest: isPlacement,
          isFree: !!(created?.is_free ?? created?.isFree),
          xpReward: resolvedXpReward,
          referenceSheetUrl: form.referenceSheetUrl || null,
          requiresTeacherReview,
          submissionsCount: 0,
          questions: (created?.questions || []).map((q: any, idx: number) => ({
            id: q._id || `q_${idx}`,
            order: idx + 1,
            type:
              q.question_type === 'ESSAY_PHOTO' || q.question_type === 'ESSAY'
                ? 'ESSAY'
                : q.question_type === 'INPUT_TEXT'
                  ? 'INPUT_TEXT'
                  : isHw
                    ? 'ESSAY'
                    : 'MCQ',
            textAr: q.question_text || (isHw ? 'مسألة مقالية' : 'مسألة رياضية'),
            options: q.options || (isHw ? [] : ['أ', 'ب', 'ج', 'د']),
            correctOptionIndex: q.correct_option_index ?? 0,
            acceptedAnswers: q.accepted_answers || [],
            points: q.points || 5,
            moduleIndex: isMultiMod ? ((q.module_index as 1 | 2) || 1) : 1,
            explanationAr: q.model_answer_text || '',
            youtubeSolutionUrl: q.youtube_solution_url || null
          }))
        };

        this.isCreateAssessmentModalOpen.set(false);
        if (!unit) {
          this.assessmentSaved.emit(newAsm);
          this.toastTriggered.emit({
            text: isPlacement
              ? this.langService.isArabic()
                ? 'تم إنشاء اختبار تحديد المستوى'
                : 'Placement test created'
              : this.langService.isArabic()
                ? 'تم إنشاء الكويز العام'
                : 'General quiz created',
            type: 'success'
          });
          this.openAssessmentEditor(newAsm);
          return;
        }
        const updatedLectures = form.lectureId
          ? unit.lectures.map((l) =>
              l.id === form.lectureId ? { ...l, hasAssessment: true, assessmentId: newAsmId } : l
            )
          : unit.lectures;
        this.unitUpdated.emit({
          ...unit,
          lectures: updatedLectures,
          assessments: [...unit.assessments, newAsm]
        });
        this.toastTriggered.emit({ text: isHw ? 'تم إنشاء الواجب' : 'تم إنشاء التقييم', type: 'success' });
        this.openAssessmentEditor(newAsm);
      },
      error: (err) => {
        this.isSavingCreateAssessment.set(false);
        const msg = err?.error?.error?.message || err?.error?.message || 'تعذر إضافة التقييم.';
        this.createErrorMessage.set(msg);
        this.toastTriggered.emit({ text: msg, type: 'error' });
      }
    });
  }

  toggleAssessmentFree(
    asm: AssessmentAdminItem,
    unit: UnitPackageAdminItem | null = null,
    event?: Event
  ): void {
    event?.stopPropagation();
    if (asm.type === 'HOMEWORK') {
      this.toastTriggered.emit({
        text: this.langService.isArabic()
          ? 'الواجب للمشتركين فقط'
          : 'Homework is private for subscribed students',
        type: 'warning'
      });
      return;
    }

    const previousStatus = !!asm.isFree;
    const newStatus = !previousStatus;
    const applyState = (nextFree: boolean): void => {
      if (unit) {
        const latestUnit = (this.units() || []).find((u) => u.id === unit.id) || unit;
        const latestAsm = (latestUnit.assessments || []).find((a) => a.id === asm.id) || asm;
        const updatedAsm: AssessmentAdminItem = { ...latestAsm, isFree: nextFree };
        this.unitUpdated.emit({
          ...latestUnit,
          assessments: (latestUnit.assessments || []).map((a) => (a.id === asm.id ? updatedAsm : a))
        });
      } else {
        const latestAsm = (this.gradeAssessments() || []).find((a) => a.id === asm.id) || asm;
        this.assessmentSaved.emit({ ...latestAsm, isFree: nextFree });
      }
    };

    applyState(newStatus);

    this.assessmentStudioService.toggleFree(asm.id).subscribe({
      next: (res) => {
        this.assessmentStudioService.invalidateAllCaches();
        const serverFree =
          res?.data?.is_free !== undefined
            ? !!res.data.is_free
            : res?.data?.isFree !== undefined
              ? !!res.data.isFree
              : newStatus;
        if (serverFree !== newStatus) {
          applyState(serverFree);
        }
        const text =
          res?.message ||
          (serverFree
            ? this.langService.isArabic()
              ? 'الكويز متاح مجاناً'
              : 'Quiz is now free'
            : this.langService.isArabic()
              ? 'الكويز للمشتركين فقط'
              : 'Quiz is private for subscribers');
        this.toastTriggered.emit({ text, type: 'success' });
      },
      error: (err) => {
        applyState(previousStatus);
        const errMsg = this.assessmentStudioService.extractHttpError(
          err,
          this.langService.isArabic()
            ? 'تعذر تعديل حالة إتاحة التقييم'
            : 'Failed to update assessment free status',
          this.langService.isArabic()
        );
        this.toastTriggered.emit({ text: errMsg, type: 'error' });
      }
    });
  }

  deleteStandaloneAssessment(asm: AssessmentAdminItem): void {
    const asmTitle = asm.titleAr || '';
    this.openConfirm(
      this.langService.isArabic() ? 'حذف التقييم' : 'Delete Assessment',
      this.langService.isArabic()
        ? `هل أنتِ متأكدة من حذف "${asmTitle}" نهائياً؟ سيتم حذف جميع الأسئلة والتسليمات المرتبطة به.`
        : `Are you sure you want to permanently delete "${asmTitle}"?`,
      () => {
        this.http.delete(`/api/v1/admin/assessments/${asm.id}`).subscribe({
          next: () => {
            this.assessmentStudioService.invalidateAllCaches();
            this.draftService.deleteDraft(asm.id).catch(() => {});
            void this.aiExtractionSessionService.deleteSession(asm.id);
            if (
              this.pendingDraft()?.draftId === asm.id ||
              this.pendingDraft()?.assessmentId === asm.id
            ) {
              this.pendingDraft.set(null);
            }
            this.assessmentDeleted.emit(asm.id);
            this.toastTriggered.emit({
              text: this.langService.isArabic() ? 'تم حذف التقييم بنجاح' : 'Assessment deleted successfully',
              type: 'warning'
            });
          },
          error: (err) => {
            this.toastTriggered.emit({
              text: err?.error?.error?.message || err?.error?.message || 'تعذر حذف التقييم',
              type: 'error'
            });
          }
        });
      },
      true,
      this.langService.isArabic() ? 'نعم، احذف التقييم' : 'Yes, Delete',
      this.langService.isArabic() ? 'إلغاء' : 'Cancel'
    );
  }

  deleteAssessment(unit: UnitPackageAdminItem, assessmentId: string): void {
    const asmTitle = unit.assessments.find((a) => a.id === assessmentId)?.titleAr || '';
    this.openConfirm(
      this.langService.isArabic() ? 'حذف التقييم' : 'Delete Assessment',
      this.langService.isArabic()
        ? `هل أنتِ متأكدة من حذف "${asmTitle}" نهائياً؟ سيتم حذف جميع الأسئلة والتسليمات المرتبطة به.`
        : `Are you sure you want to permanently delete "${asmTitle}"?`,
      () => {
        this.http.delete(`/api/v1/admin/assessments/${assessmentId}`).subscribe({
          next: () => {
            this.assessmentStudioService.invalidateAllCaches();
            const updatedLectures = (unit.lectures || []).map((l) =>
              l.assessmentId === assessmentId ? { ...l, hasAssessment: false, assessmentId: undefined } : l
            );
            this.draftService.deleteDraft(assessmentId).catch(() => {});
            void this.aiExtractionSessionService.deleteSession(assessmentId);
            if (
              this.pendingDraft()?.draftId === assessmentId ||
              this.pendingDraft()?.assessmentId === assessmentId
            ) {
              this.pendingDraft.set(null);
            }
            this.unitUpdated.emit({
              ...unit,
              lectures: updatedLectures,
              assessments: unit.assessments.filter((a) => a.id !== assessmentId)
            });
            this.toastTriggered.emit({
              text: this.langService.isArabic() ? 'تم حذف التقييم بنجاح' : 'Assessment deleted successfully',
              type: 'warning'
            });
          },
          error: (err) => {
            this.toastTriggered.emit({
              text: err?.error?.error?.message || err?.error?.message || 'تعذر حذف التقييم',
              type: 'error'
            });
          }
        });
      },
      true,
      this.langService.isArabic() ? 'نعم، احذف التقييم' : 'Yes, Delete',
      this.langService.isArabic() ? 'إلغاء' : 'Cancel'
    );
  }

  // =========================================================================
  // Unified Assessment Editor & Draft Delegates
  // =========================================================================

  openAssessmentEditor(asm: AssessmentAdminItem): void {
    this.editorStore.openEditor(
      this.toAssessmentItem(asm),
      'QUESTIONS',
      this.selectedGulfCountry(),
      this.selectedIntlDivision()
    );
  }

  closeAssessmentEditor(): void {
    this.editorStore.closeEditor();
  }

  saveAssessmentSettings(): void {
    this.editorStore.saveAssessmentEditor();
  }

  addQuestionToAssessment(): boolean {
    return this.editorStore.saveQuestion(true, 'curriculum-question-');
  }

  editQuestion(q: IAdminAssessmentQuestion): void {
    this.editorStore.editQuestion(q, 'curriculum-question-');
  }

  cancelQuestionEdit(): void {
    this.editorStore.cancelQuestionEdit('curriculum-question-');
  }

  toggleEditorMultiModule(): void {
    this.editorStore.toggleEditorMultiModule();
  }

  selectModuleFilterTab(tab: 'ALL' | 1 | 2): void {
    this.editorStore.selectModuleFilterTab(tab);
  }

  selectComposerModule(mod: 1 | 2): void {
    this.editorStore.selectComposerModule(mod);
  }

  onQuestionsExtracted(extracted: IAdminAssessmentQuestion[]): void {
    this.editorStore.onQuestionsExtracted(extracted);
  }

  onFileSessionCached(session: ICachedFileSession): void {
    this.editorStore.onFileSessionCached(session);
  }

  onExtractionSourceUpdated(source: IAssessmentExtractionSource | null): void {
    this.editorStore.onExtractionSourceUpdated(source);
  }

  onManualSliceSaved(result: ISliceResult): void {
    this.editorStore.onManualSliceSaved(result);
  }

  openMathKeyboard(target: HTMLInputElement | HTMLTextAreaElement | IVisualMathEditorTarget): void {
    this.editorModalRef()?.openMathKeyboard(target);
  }

  visualEditors(): readonly VisualMathEditorComponent[] {
    return this.editorModalRef()?.visualEditors() || [];
  }

  triggerDraftAutoSave(immediate = false): void {
    this.editorStore.executeDraftAutoSave(immediate);
  }

  async checkForPendingDrafts(): Promise<void> {
    try {
      const latest = await this.draftService.getLatestDraft();
      if (latest) {
        this.pendingDraft.set(latest);
      }
    } catch (err) {
      console.warn('Failed to check for pending drafts:', err);
    }
  }

  restoreDraft(draft: AssessmentDraft): void {
    const targetId = draft.assessmentId || draft.draftId;
    let existingAsm: AssessmentAdminItem | undefined;
    for (const unit of this.units() || []) {
      const found = (unit.assessments || []).find((a) => a.id === targetId);
      if (found) {
        existingAsm = found;
        break;
      }
    }
    if (!existingAsm) {
      existingAsm = (this.gradeAssessments() || []).find((a) => a.id === targetId);
    }
    const baseItem: AssessmentAdminItem = {
      id: targetId,
      unitId: draft.unitId || existingAsm?.unitId || '',
      lectureId: draft.lectureId !== undefined ? draft.lectureId : (existingAsm?.lectureId ?? null),
      curriculum: draft.curriculum || existingAsm?.curriculum || this.selectedCurriculum(),
      gradeLevel: draft.gradeLevel || existingAsm?.gradeLevel || this.selectedGrade(),
      term: draft.term || existingAsm?.term || this.selectedTerm(),
      titleAr: draft.titleAr || '',
      titleEn: draft.titleEn || '',
      type: (draft.assessmentType as any) || existingAsm?.type || 'QUIZ',
      calculatorType: draft.calculatorType || 'NONE',
      durationMinutes: draft.durationMinutes || 20,
      isMultiModule: !!draft.isMultiModule,
      module1TimeMinutes: draft.module1TimeMinutes ?? 35,
      module2TimeMinutes: draft.module2TimeMinutes ?? 35,
      passPercentage: draft.passPercentage ?? 60,
      maxAttempts: draft.maxAttempts ?? 3,
      isScheduled: !!draft.isScheduled,
      availableFrom: draft.availableFrom ?? null,
      availableUntil: draft.availableUntil ?? null,
      isPublished: existingAsm?.isPublished ?? true,
      isPlacementTest: !!draft.isPlacementTest,
      isFree: existingAsm?.isFree ?? false,
      xpReward: existingAsm?.xpReward ?? null,
      submissionsCount: existingAsm?.submissionsCount ?? 0,
      referenceSheetUrl: draft.referenceSheetUrl || null,
      extractionSource: existingAsm?.extractionSource || null,
      requiresTeacherReview: !!draft.requiresTeacherReview,
      questions: (draft.questions || []).map((q, idx) => ({
        id: q.id || `q_${idx}`,
        order: q.order || idx + 1,
        type: q.type,
        textAr: q.textAr || '',
        questionImageUrl: q.questionImageUrl || null,
        options: q.options || [],
        correctOptionIndex: q.correctOptionIndex ?? 0,
        acceptedAnswers: q.acceptedAnswers || [],
        points: q.points || 5,
        moduleIndex: q.moduleIndex === 2 ? 2 : 1,
        explanationAr: q.explanationAr || '',
        youtubeSolutionUrl: q.youtubeSolutionUrl || null
      }))
    };

    this.openAssessmentEditor(baseItem);
    this.editorStore.restoreComposerFromSnapshot(draft.composerSnapshot);
    this.pendingDraft.set(null);
    this.toastTriggered.emit({
      text: this.langService.isArabic() ? 'تمت استعادة المسودة بنجاح' : 'Draft restored successfully',
      type: 'success'
    });
  }

  async discardDraft(draftId: string): Promise<void> {
    await this.draftService.deleteDraft(draftId);
    this.pendingDraft.set(null);
    this.toastTriggered.emit({
      text: this.langService.isArabic() ? 'تم حذف المسودة' : 'Draft discarded',
      type: 'warning'
    });
  }

  // =========================================================================
  // Internal Mapping & Validation Helpers
  // =========================================================================

  private toAssessmentItem(asm: AssessmentAdminItem): AssessmentItem {
    const resolvedTerm: AcademicTermCode =
      asm.term && asm.term !== 'ALL_TERMS' ? asm.term : this.selectedTerm();
    return {
      id: asm.id,
      unitId: asm.unitId || null,
      lectureId: asm.lectureId ?? null,
      titleAr: asm.titleAr || '',
      titleEn: asm.titleEn || asm.titleAr || '',
      curriculum: asm.curriculum || this.selectedCurriculum(),
      gradeLevel: asm.gradeLevel || this.selectedGrade(),
      term: resolvedTerm,
      calculatorType: asm.calculatorType || 'NONE',
      referenceSheetUrl: asm.referenceSheetUrl || null,
      extractionSource: asm.extractionSource || null,
      durationMinutes: asm.durationMinutes || 30,
      isMultiModule: !!asm.isMultiModule,
      module1TimeMinutes: asm.module1TimeMinutes ?? 35,
      module2TimeMinutes: asm.module2TimeMinutes ?? 35,
      passPercentage: asm.passPercentage ?? 60,
      maxAttempts: asm.maxAttempts ?? (asm.type === 'HOMEWORK' ? 5 : 3),
      isScheduled: asm.isScheduled ?? !!(asm.availableFrom || asm.availableUntil),
      availableFrom: asm.availableFrom ?? null,
      availableUntil: asm.availableUntil ?? null,
      totalPoints: (asm.questions || []).reduce((sum, q) => sum + (q.points || 1), 0),
      isPublished: asm.isPublished ?? true,
      isPlacementTest: !!asm.isPlacementTest,
      isFree: !!asm.isFree,
      assessmentType: asm.type || 'QUIZ',
      type: asm.type || 'QUIZ',
      xpReward: asm.xpReward ?? null,
      requiresTeacherReview: !!asm.requiresTeacherReview,
      submissionsCount: asm.submissionsCount || 0,
      questions: asm.questions || []
    };
  }

  private toAssessmentAdminItem(asm: AssessmentItem): AssessmentAdminItem {
    return {
      id: asm.id,
      unitId: asm.unitId || '',
      lectureId: asm.lectureId ?? null,
      curriculum: asm.curriculum,
      gradeLevel: asm.gradeLevel,
      term: asm.term,
      titleAr: asm.titleAr || '',
      titleEn: asm.titleEn || '',
      type: (asm.type || asm.assessmentType || 'QUIZ') as 'QUIZ' | 'HOMEWORK' | 'COMPREHENSIVE_EXAM',
      calculatorType: asm.calculatorType || 'NONE',
      durationMinutes: asm.durationMinutes || 30,
      isMultiModule: !!asm.isMultiModule,
      module1TimeMinutes: asm.module1TimeMinutes,
      module2TimeMinutes: asm.module2TimeMinutes,
      passPercentage: asm.passPercentage ?? 60,
      maxAttempts: asm.maxAttempts ?? (asm.type === 'HOMEWORK' ? 5 : 3),
      isScheduled: asm.isScheduled ?? !!(asm.availableFrom || asm.availableUntil),
      availableFrom: asm.availableFrom ?? null,
      availableUntil: asm.availableUntil ?? null,
      isPublished: asm.isPublished ?? true,
      isPlacementTest: !!asm.isPlacementTest,
      isFree: !!asm.isFree,
      xpReward: asm.xpReward ?? null,
      referenceSheetUrl: asm.referenceSheetUrl || null,
      extractionSource: asm.extractionSource || null,
      requiresTeacherReview: !!asm.requiresTeacherReview,
      submissionsCount: asm.submissionsCount || 0,
      questions: asm.questions || []
    };
  }

  private validateAndSanitizeLectureForm(
    form: LectureFormValue
  ): { driveId: string; hasVideo: boolean } | null {
    if (form.xpReward === null || form.xpReward === undefined || form.xpReward < 0) {
      this.toastTriggered.emit({ text: 'أدخل نقاط XP للمحاضرة', type: 'warning' });
      return null;
    }
    let driveId = (form.googleDrivePdfFileId || '').trim();
    if (driveId) {
      if (driveId.includes('drive.google.com')) {
        const match = driveId.match(/[-\w]{25,}/);
        if (match) driveId = match[0];
      }
      if (driveId.match(/\.(exe|zip|rar|mp4|avi|docx|xlsx|pptx|png|jpg|jpeg)$/i)) {
        this.toastTriggered.emit({ text: 'مسموح بملفات PDF فقط', type: 'error' });
        return null;
      }
    }
    if (!form.youtubeUrl?.trim() && !driveId) {
      this.toastTriggered.emit({ text: 'أدخل رابط فيديو أو ملف PDF على الأقل', type: 'warning' });
      return null;
    }
    return { driveId, hasVideo: !!(form.youtubeUrl && form.youtubeUrl.trim()) };
  }

  private emptyUnitForm(price: number): UnitFormValue {
    return {
      titleAr: '',
      titleEn: '',
      priceEgp: price,
      originalPriceEgp: null,
      discountPercentage: null,
      isDiscounted: false,
      type: 'STUDY_UNIT'
    };
  }

  private emptyLectureForm(): LectureFormValue {
    return {
      titleAr: '',
      youtubeUrl: '',
      googleDrivePdfFileId: '',
      isPrintAllowed: true,
      durationMinutes: 0,
      isFreeTrial: false,
      xpReward: null
    };
  }
}
