// @gm/contracts — schemas shared by web, API and worker (Part 6 §6.3).
// Health response from S00; persisted calendar snapshot and SLA unit contracts added in S02;
// command contracts, persisted request and public summary added in S08.

export const SERVICE_NAMES = ['gm-api', 'gm-worker'] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

/** Both services (Cloud Run start-up check, FU-88): not `/healthz`, a path Cloud Run may answer itself. */
export const HEALTH_PATH = '/health';

export interface HealthResponse {
  readonly status: 'ok';
  readonly service: ServiceName;
}

export function healthResponse(service: ServiceName): HealthResponse {
  return { status: 'ok', service };
}
export {
  canonicalCalendarSnapshotJson,
  type CalendarSnapshotContent,
  type CalendarSnapshotDocument,
  type SlaDurationUnit,
} from './calendar';
export { canonicalJson } from './canonical-json';
export { ContractRejected, type ContractCode } from './strict';
export {
  COMMAND_TYPES,
  LIFECYCLE_COMMAND_TYPES,
  WAITING_COMMAND_TYPES,
  isLifecycleCommand,
  isWaitingCommand,
  parseCommand,
  commandNeedsRepairIntake,
  parseRelatedPreview,
  parseWaitingPreview,
  type AcceptRequestPayload,
  type AssignRequestPayload,
  type DelegateRequestPayload,
  type CommandEnvelope,
  type CommandType,
  type CompleteRequestPayload,
  type ConfirmCompletionPayload,
  type LifecycleCommandEnvelope,
  type LifecycleCommandType,
  type ReasonPayload,
  type ReportNotResolvedPayload,
  type RevisionedPayload,
  type SetRepairDetailsPayload,
  type SetRequestLabelsPayload,
  type CreateGmTaskPayload,
  type CreateMaintenancePayload,
  type CreateOnBehalfPayload,
  type DocumentDetailsPayload,
  type MaintenanceDetailsPayload,
  type MaintenanceSelection,
  type OnBehalfRequesterPayload,
  type WatchRequestPayload,
  type AddCommentPayload,
  type AllowCardBoardPayload,
  type AddRelatedPersonsPayload,
  type FollowUpPayload,
  type MarkConfidentialPayload,
  type RemoveRelatedPersonPayload,
  type RespondWaitingPartyPayload,
  type WaitingCommandEnvelope,
  type WaitingCommandType,
  type WaitingOnPayload,
  type WaitingPartyPayload,
  type WaitingPreviewBody,
} from './commands';
export {
  requesterNoticeFields,
  requesterNoticeStateOf,
  type RequesterNotNotifiedDocument,
  GM_ONLY_REQUEST_FIELDS,
  REQUEST_DOCUMENT_FIELDS,
  joinRequestRecord,
  splitRequestRecord,
  type GmOnlyRequestField,
  type GmRequestDetailDocument,
  type RequestDocument,
  type RequestRecord,
  type WaitingOnDocument,
} from './request-document';
export {
  TECHNICIANS_COLLECTION,
  TECHNICIAN_COMMAND_TYPES,
  TECHNICIAN_KEYS,
  parseTechnicianCommand,
  technicianDetailsOf,
  technicianFields,
  technicianOf,
  type SaveTechnicianPayload,
  type TechnicianCommand,
  type TechnicianDocument,
  type TechnicianFieldsDocument,
} from './technicians';
export { REPAIR_DETAIL_KEYS, gmRepairSummary, repairDetailsDocument, repairDetailsOf, type GmRepairSummary, type RepairDetailsDocument } from './repair-details';
export {
  PRIVATE_REQUEST_FIELDS,
  PUBLIC_WAITING_LABELS,
  REQUEST_SUMMARY_FIELDS,
  isAwaitingConfirmation,
  publicWaitingLabel,
  toRequestSummaryDocument,
  watcherCount,
  type RequestSummaryDocument,
} from './request-summary';
export { PERSON_EMAIL_DOMAIN, isPersonId, personIdFromCsvEmail } from './person-id';
export { ARCHIVE_PAGE_SIZE, MAX_LIST_LIMIT, pageLimit } from './query-limits';
export {
  BOARD_SECTIONS,
  boardHistoryQuery,
  boardSectionQuery,
  VIEWER_LATEST_JOBS,
  viewerFinishedQuery,
  viewerLatestQuery,
  viewerMaintenanceQuery,
  viewerOpenQuery,
  type BoardHistoryStatus,
  type BoardQuery,
  type BoardSectionKey,
} from './board-queries';
export { isCorporateGoogleToken, type SignInClaims } from './auth-token';
export {
  ATTACHMENT_CONTENT_TYPES,
  MAX_ATTACHMENT_BYTES,
  MAX_PHOTOS_PER_SUBMISSION,
  UPLOAD_URL_TTL_SECONDS,
  VIEW_URL_TTL_SECONDS,
  attachmentObjectPath,
  imageTypeFromBytes,
  parseAttachmentObjectPath,
  type AttachmentContentType,
} from './attachments';
export {
  REQUEST_DISPLAY_FIELDS,
  UNKNOWN_PERSON_DISPLAY_NAME,
  buildRequestProjections,
  toBoardCountersDocument,
  toGmRequestSummaryDocument,
  toRequestDetailDocument,
  type BoardCountersDocument,
  type GmRequestSummaryDocument,
  type PersonDisplay,
  type ProjectionContext,
  type RequestDetailDocument,
  type RequestProjections,
} from './projections';
export { MAX_CONTACT_URL_CHARS, contactUrlHref, isContactPhone, telHref, type PublicContact, type PublicContactResponse } from './public-contact';
export {
  CONTENT_LISTS,
  PRELOGIN_PAGE_PATH,
  TEAM_LISTS,
  TEAM_PAGE_PATH,
  contentEntryOf,
  contentListOf,
  contentProblem,
  fieldRulesOf,
  teamPageOf,
  type ContentEntry,
  type ContentList,
  type ContentProblem,
  type TeamPage,
} from './content-pages';
export { GM_PROFILES_COLLECTION, GM_PROFILE_COMMAND_TYPES, gmProfileOf, parseGmProfileCommand, withGmProfile, type GmProfileCommand, type GmProfileFieldsDocument } from './gm-profile';
export { ADMIN_COMMAND_TYPES, adminCommandNeedsRepairIntake, parseAdminCommand, type AdminCommand, type AdminCommandType, type SlaPolicyPayload } from './admin-commands';
export type {
  AdminAreaView,
  AdminCalendarView,
  AdminHealthView,
  AdminLocationView,
  AdminPlacesView,
  AdminQrView,
  AdminSlaPolicyView,
  AdminSlaView,
  AdminTrelloBoardView,
  AdminPendingGrantView,
  AdminTrelloPersonView,
  AdminTrelloAttentionView,
  AdminUnclassifiedCardView,
  AdminTrelloView,
  AdminTickView,
} from './admin-views';
export { parseCsv } from './csv';
export {
  MAX_IMPORT_ROWS,
  MAX_PERSON_NAME_CHARS,
  MAX_TEAM_LABEL_CHARS,
  checkPeopleRows,
  parsePeopleImportBody,
  peopleRowsFromTable,
  type CheckedPerson,
  type PeopleColumnMapping,
  type PeopleImportBody,
  type PeopleImportRow,
  type PeopleRowError,
  type PeopleRowProblem,
} from './people-import';
export {
  currentSlaTarget,
  gmSlaSummary,
  slaFactsOf,
  slaStandingDocument,
  slaStandingOf,
  slaTargetDocument,
  slaTargetOf,
  waitingIntervalsForSla,
  type GmSlaSummary,
  type SlaAdjustmentDocument,
  type SlaPolicyDocument,
  type SlaSnapshotDocument,
  type SlaStandingDocument,
  type SlaTargetDocument,
  type StoppedIntervalDocument,
} from './sla';
export { holdIntervalsForSla, type HoldIntervalDocument } from './hold-intervals';
export {
  jobComments,
  jobEvents,
  jobHold,
  jobNotice,
  jobWait,
  waitedPartyName,
  type GmBoardsView,
  type JobCardViewState,
  type JobCommentView,
  type JobDetailView,
  type JobEventView,
  type JobHoldView,
  type JobNames,
  type JobNoticeView,
  type JobPageView,
  type JobTrelloView,
  type CardWaitsView,
  type JobWaitView,
} from './job-page';
export { VIEWER_JOB_FIELDS, toViewerJobDocument, viewerDisclosureOf, type ViewerJobDocument } from './viewer-jobs';
