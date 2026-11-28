export type LanguageCode = 'bn' | 'as' | 'hi' | 'ne' | 'en';
export type StateCode = 'WB' | 'AS';
export type FontScale = 'normal' | 'large' | 'xl';

export type ThreeValued = 'yes' | 'no' | 'unknown';
export type SchemeOutcome = 'eligible' | 'maybe' | 'not_eligible';
export type SchemeStatus = 'active' | 'paused' | 'closed' | 'unverified';

export type RuleOperator = '==' | '!=' | '>=' | '<=' | '>' | '<' | 'in' | 'contains';

export interface RuleLeaf {
  field: string;
  op: RuleOperator;
  value: string | number | boolean | Array<string | number | boolean>;
}

export interface RuleAll {
  all: RuleNode[];
}

export interface RuleAny {
  any: RuleNode[];
}

export interface RuleNot {
  not: RuleNode;
}

export type RuleNode = RuleLeaf | RuleAll | RuleAny | RuleNot;

export interface FailedCondition {
  field: string;
  op: RuleOperator;
  expected: string | number | boolean | Array<string | number | boolean>;
  actual: unknown;
}

export interface EvalResult {
  status: ThreeValued;
  missing: string[];
  failedReasons: FailedCondition[];
  matchedReasons: FailedCondition[];
}

export type DocumentRequirement =
  | { id: string }
  | { any_of: string[] };

export interface LocalizedText {
  en: string;
  bn?: string;
  as?: string;
  [key: string]: string | undefined;
}

export interface SchemeTestCase {
  profile: Record<string, unknown>;
  expect: SchemeOutcome;
  missing?: string[];
}

export interface Scheme {
  id: string;
  level: 'state' | 'central';
  state?: StateCode | null;
  status: SchemeStatus;
  version: string;
  name: LocalizedText;
  benefit: LocalizedText;
  eligibility: RuleNode;
  documents: DocumentRequirement[];
  where: {
    office_type: string[];
    portal_url?: string;
  };
  cost: 'free' | 'paid' | string;
  deadline: string | null;
  source_url: string;
  last_verified: string | null;
  verified_by: string | null;
  owner: string | null;
  target_groups: string[];
  steps?: {
    en: string[];
    bn?: string[];
    as?: string[];
    hi?: string[];
    ne?: string[];
  };
  tests?: SchemeTestCase[];
}

export interface SchemePack {
  packId: string;
  state: 'CENTRAL' | StateCode;
  version: string;
  updatedAt: string;
  schemes: Scheme[];
}

export interface FieldDefinition {
  id: string;
  type: 'number' | 'enum' | 'string' | 'boolean' | 'list';
  values?: Array<string | number>;
  question_type:
    | 'number_picker'
    | 'buttons'
    | 'gps_or_buttons'
    | 'list'
    | 'icons'
    | 'yes_no'
    | 'checklist_with_icons';
  sensitive?: boolean;
  note?: string;
}

export interface TargetGroup {
  id: string;
  name: LocalizedText;
  description: string;
  profile_fields: string[];
  benefit_types: string[];
  common_documents: string[];
  rollout_phase: string;
  reach_channels: string[];
  prefill?: Record<string, unknown>;
  sensitive?: boolean;
}

export interface DocumentCatalogItem {
  id: string;
  name: LocalizedText;
  how_to_get: LocalizedText;
  issuing_office: LocalizedText;
  cost: LocalizedText;
  typical_days: number | null;
}

export interface OfficeLocation {
  id: string;
  type: string;
  name: string;
  name_bn?: string;
  name_as?: string;
  name_hi?: string;
  name_ne?: string;
  address: string;
  lat: number;
  lng: number;
  timings: string;
  phone?: string;
  district: string;
  state: StateCode;
  verified_at: string | null;
}

export interface RejectionGuide {
  id: string;
  scheme_id: string;
  reason: LocalizedText;
  fix_steps: LocalizedText;
}

export interface CitizenProfile {
  id: string;
  relation: 'self' | 'spouse' | 'parent' | 'child' | 'other';
  name_or_nickname: string;
  age?: number;
  gender?: 'female' | 'male' | 'transgender' | 'other' | '__prefer_not_to_say';
  state?: StateCode;
  home_state?: StateCode;
  district?: string;
  occupation?: string;
  category?: string;
  income_band?: number;
  marital_status?: string;
  is_disabled?: boolean | '__prefer_not_to_say';
  has_ration_card?: boolean;
  has_other_pension?: boolean;
  owns_land?: boolean;
  has_bank_account?: boolean;
  documents_held: string[];
  group_tags: string[];
  selected_groups?: string[];
  excluded_group_tags?: string[];
  created_at: string;
  consent_given_at?: string;
  [key: string]: unknown;
}

export interface SchemeEvaluation {
  scheme: Scheme;
  outcome: SchemeOutcome;
  evalResult: EvalResult;
  docsHave: string[];
  docsMissing: DocumentRequirement[];
  isStale: boolean;
  isMigrantHomeStateMatch?: boolean;
}

export interface DocumentUnlockAggregate {
  docId: string;
  unlocksCount: number;
  schemeIds: string[];
  schemes: Scheme[];
}

export interface DocumentGapResult {
  perScheme: Record<
    string,
    {
      have: string[];
      missing: DocumentRequirement[];
    }
  >;
  missingRanked: DocumentUnlockAggregate[];
}

export type CaseStage = 'docs_ready' | 'applied' | 'app_no_saved' | 'follow_up' | 'outcome';

export interface CaseRecord {
  id: string;
  profile_id: string;
  scheme_id: string;
  scheme_version: string;
  stage: CaseStage;
  app_no: string;
  outcome_status?: 'pending' | 'approved' | 'rejected';
  next_followup: string | null;
  notes: string;
  updated_at: string;
}

export interface ReminderRecord {
  id: string;
  case_id: string;
  profile_id: string;
  scheme_id: string;
  title: string;
  fire_at: string;
  completed: boolean;
}

export interface AppSettings {
  language: LanguageCode;
  font_scale: FontScale;
  speech_enabled: boolean;
  slow_speech: boolean;
  auto_read_questions?: boolean;
  consent_at: string | null;
  strict_verified_only: boolean;
  helper_mode: boolean;
  low_bandwidth: boolean;
  pack_versions: Record<string, string>;
  active_profile_id?: string;
}
