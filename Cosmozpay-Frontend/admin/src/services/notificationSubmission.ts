import {
  notificationPayloadFingerprint,
  normalizeNotificationPayload,
  type NotificationPayload,
} from './adminNotifications';

const SESSION_SUBMISSIONS_KEY = 'cosmozpay.admin.notifications.pendingSubmissions';
export const SUBMISSION_STORAGE_EVENT_KEY = 'cosmozpay.admin.notifications.submissionEvent';

export type SubmissionState = 'unknown' | 'processing' | 'finalizable' | 'uncertain' | 'unavailable';

export interface PendingNotificationSubmission {
  key: string;
  fingerprint: string;
  payload: NotificationPayload;
  state: SubmissionState;
  ownerAdminId?: string;
}

export interface SubmissionStorageEvent {
  key: string;
  source: string;
  eventId: string;
  action: 'updated' | 'completed' | 'conflict' | 'not-found';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUuid(value: unknown): value is string {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function isNotificationPayload(value: unknown): value is NotificationPayload {
  if (!isRecord(value)) return false;
  return typeof value.title === 'string'
    && typeof value.message === 'string'
    && typeof value.preview === 'string'
    && (
      value.notification_type === 'Push'
      || value.notification_type === 'In-App'
      || value.notification_type === 'Email'
      || value.notification_type === 'SMS'
      || value.notification_type === 'Broadcast'
    )
    && (
      value.audience === 'All Users'
      || value.audience === 'Verified Users'
      || value.audience === 'Unverified Users'
      || value.audience === 'Inactive Users'
      || value.audience === 'Users with Wallet Balance'
      || value.audience === 'Users by Network'
    );
}

export function readPendingSubmissions(storage: Storage): PendingNotificationSubmission[] {
  const raw = storage.getItem(SESSION_SUBMISSIONS_KEY);
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    return value.flatMap((item): PendingNotificationSubmission[] => {
      if (!isRecord(item) || !isUuid(item.key) || typeof item.fingerprint !== 'string') return [];
      if (
        item.state !== 'unknown'
        && item.state !== 'processing'
        && item.state !== 'finalizable'
        && item.state !== 'uncertain'
        && item.state !== 'unavailable'
      ) return [];
      if (item.ownerAdminId !== undefined && (typeof item.ownerAdminId !== 'string' || !item.ownerAdminId.trim())) {
        return [];
      }
      if (!isRecord(item.payload) || !isNotificationPayload(item.payload)) return [];
      const payload = normalizeNotificationPayload(item.payload);
      if (notificationPayloadFingerprint(payload) !== item.fingerprint) return [];
      return [{
        key: item.key,
        fingerprint: item.fingerprint,
        payload,
        state: item.state,
        ...(typeof item.ownerAdminId === 'string' ? { ownerAdminId: item.ownerAdminId } : {}),
      }];
    });
  } catch {
    return [];
  }
}

export function savePendingSubmissions(
  storage: Storage,
  submissions: PendingNotificationSubmission[],
): void {
  storage.setItem(SESSION_SUBMISSIONS_KEY, JSON.stringify(submissions));
}

export function clearPendingSubmission(storage: Storage, expectedKey: string): boolean {
  const current = readPendingSubmissions(storage);
  const remaining = current.filter((submission) => submission.key !== expectedKey);
  if (remaining.length === current.length) return false;
  if (remaining.length) savePendingSubmissions(storage, remaining);
  else storage.removeItem(SESSION_SUBMISSIONS_KEY);
  return true;
}

export function upsertPendingSubmission(
  storage: Storage,
  submission: PendingNotificationSubmission,
): PendingNotificationSubmission[] {
  const current = readPendingSubmissions(storage);
  const next = [...current.filter((item) => item.key !== submission.key), submission];
  savePendingSubmissions(storage, next);
  return next;
}

export function makePendingSubmission(
  payload: NotificationPayload,
  key: string,
  ownerAdminId?: string,
): PendingNotificationSubmission {
  const normalizedPayload = normalizeNotificationPayload(payload);
  return {
    key,
    fingerprint: notificationPayloadFingerprint(normalizedPayload),
    payload: normalizedPayload,
    state: 'unknown',
    ...(ownerAdminId ? { ownerAdminId } : {}),
  };
}

export function publishSubmissionStorageEvent(
  storage: Storage,
  key: string,
  source: string,
  action: SubmissionStorageEvent['action'] = 'updated',
): void {
  storage.setItem(
    SUBMISSION_STORAGE_EVENT_KEY,
    JSON.stringify({ key, source, eventId: crypto.randomUUID(), action }),
  );
}

export function parseSubmissionStorageEvent(raw: string | null): SubmissionStorageEvent | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (
      !isRecord(value)
      || !isUuid(value.key)
      || typeof value.source !== 'string'
      || typeof value.eventId !== 'string'
      || (
        value.action !== 'updated'
        && value.action !== 'completed'
        && value.action !== 'conflict'
        && value.action !== 'not-found'
      )
    ) {
      return null;
    }
    return {
      key: value.key,
      source: value.source,
      eventId: value.eventId,
      action: value.action,
    };
  } catch {
    return null;
  }
}
