/**
 * Spider Math Educational Platform (v2.2)
 * Phase 14: Curriculum Studio Models
 */

import {
  AcademicTermCode,
  CurriculumCode,
  IBaseAdminAssessment
} from '@core/models';

export type AssessmentAdminType = 'QUIZ' | 'HOMEWORK' | 'COMPREHENSIVE_EXAM';

export interface AssessmentAdminItem extends IBaseAdminAssessment {
  unitId: string;
  curriculum?: CurriculumCode;
  gradeLevel?: string;
  term?: AcademicTermCode | 'ALL_TERMS';
  type?: AssessmentAdminType;
  xpReward?: number | null;
  passPercentage?: number;
  maxAttempts?: number;
  isScheduled?: boolean;
  availableFrom?: string | null;
  availableUntil?: string | null;
  isPublished?: boolean;
  isPlacementTest?: boolean;
  isFree?: boolean;
}

export interface LectureAdminItem {
  id: string;
  order: number;
  titleAr: string;
  titleEn?: string;
  youtubeUrl: string;
  encryptedVideoId: string;
  googleDrivePdfFileId: string;
  isPrintAllowed: boolean;
  durationMinutes: number;
  isFree?: boolean;
  isFreeTrial?: boolean;
  xpReward?: number | null;
  hasAssessment?: boolean;
  assessmentId?: string;
}

export interface UnitPackageAdminItem {
  id: string;
  order?: number;
  titleAr: string;
  titleEn: string;
  curriculum: CurriculumCode;
  gradeLevel: string;
  term: AcademicTermCode;
  type: 'STUDY_UNIT' | 'REVISION_PACKAGE';
  isPublished: boolean;
  priceEgp: number;
  originalPriceEgp?: number | null;
  discountPercentage?: number | null;
  isDiscounted?: boolean;
  lectures: LectureAdminItem[];
  assessments: AssessmentAdminItem[];
}
