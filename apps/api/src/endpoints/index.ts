// S12 — API read and file endpoints (transport-agnostic; HTTP routing joins in A01).
export { ApiError } from './errors';
export { findDuplicateMatches, readQrState, readRepairDuplicates, readRepairOptions, type DuplicateMatch, type QrState } from './repair';
export { authenticate, verifyCompanySignIn, type Caller } from './authenticate';
export { consoleLogger, type ApiLogger, type LogFields } from './log';
export type { ApiDeps, SignedUrlRequest, StorageBucket, StorageFile, TokenVerifier, UrlSigner, VerifiedToken } from './deps';
export { countAwaitingConfirmation, getRequestDetail, listComments, listGmHistory, listHistory, listMyRequests, listWaitingIntervals, markSeen, type MyRequestCard } from './requests';
export { createUploadUrl, createViewUrl, finalizeUpload, type UploadPurpose, type UploadUrl, type ViewUrl } from './files';
export { previewRelated, previewWaiting } from './previews';
export { storageUrlSigner } from './url-signer';
export { MAX_PUBLIC_CONTACTS, PUBLIC_CONTACT_TTL_MS, publicContactSource, publicContactsOf, type PublicContactSource } from './public-contact';
export { readViewerCounts, type ViewerCounts } from './viewer';
export { markGmSeen, readGmSeen, readJobPage } from './job-page';
export { readGmMembers, type GmMemberView } from './gm-members';
export { readGmBoards } from './gm-trello';
export { readWorkCalendar, type WorkCalendarView } from './work-calendar';
