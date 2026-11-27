import { requestAdminApi } from './adminAuth';

export type AdminNotificationType = 'Push' | 'In-App' | 'Email' | 'SMS' | 'Broadcast';
export type NotificationAudience =
  | 'All Users'
  | 'Verified Users'
  | 'Unverified Users'
  | 'Inactive Users'
  | 'Users with Wallet Balance'
  | 'Users by Network';

export interface NotificationPayload {
  title: string;
  message: string;
  preview: string;
  notification_type: AdminNotificationType;
  audience: NotificationAudience;
}

export function normalizeNotificationPayload(payload: NotificationPayload): NotificationPayload {
  return {
    title: payload.title.trim() || 'CosmozPay Notification',
    message: payload.message.trim(),
    preview: payload.preview.trim(),
    notification_type: payload.notification_type,
    audience: payload.audience,
  };
}

export function notificationPayloadFingerprint(payload: NotificationPayload): string {
  const normalized = normalizeNotificationPayload(payload);
  return JSON.stringify({
    title: normalized.title,
    message: normalized.message,
    preview: normalized.preview,
    notification_type: normalized.notification_type,
    audience: normalized.audience,
  });
}

export interface NotificationCampaign {
  id: string;
  title: string;
  type: string;
  audience: string;
  status: string;
  created_at: string | null;
  accepted_at: string | null;
  sent_at: string | null;
  recipient_count: number;
  created_count: number;
  accepted_count: number;
  sent_count: number;
  failed_count: number;
  rejected_count: number;
  uncertain_count: number;
  pending_count: number;
  replayed?: boolean;
  outcome_uncertain?: boolean;
  submission_status?: 'processing' | 'completed';
  reconciliation_required?: boolean;
  reconciliation_message?: string | null;
  can_finalize?: boolean;
  recipient_outcomes?: NotificationRecipientOutcome[];
}

export type NotificationRecipientStatus =
  | 'pending'
  | 'accepted'
  | 'sent'
  | 'rejected'
  | 'failed'
  | 'uncertain';

export interface NotificationRecipientOutcome {
  notification_id: string;
  recipient_id: string;
  status: NotificationRecipientStatus;
  accepted_at: string | null;
  delivered_at: string | null;
  provider_reference: string | null;
}

export type NotificationSubmissionStatus = NotificationCampaign & {
  submission_status: 'processing' | 'completed';
  reconciliation_required: boolean;
  reconciliation_message: string | null;
  can_finalize: boolean;
  recipient_outcomes: NotificationRecipientOutcome[];
};

export type NotificationReconciliationOutcome = 'uncertain' | 'accepted' | 'rejected' | 'failed';

export interface NotificationHistory {
  items: NotificationCampaign[];
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`The notification service returned an invalid ${label}.`);
  }
  return value;
}

function count(value: unknown, label: string): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`The notification service returned an invalid ${label}.`);
  }
  return parsed;
}

function nullableString(value: unknown, label: string): string | null {
  if (value === null || value === undefined) return null;
  return requiredString(value, label);
}

function parseRecipientOutcome(value: unknown): NotificationRecipientOutcome {
  const outcome = isRecord(value) ? value : null;
  if (!outcome) throw new Error('The notification service returned an invalid recipient outcome.');
  const status = outcome.status;
  if (
    status !== 'pending'
    && status !== 'accepted'
    && status !== 'sent'
    && status !== 'rejected'
    && status !== 'failed'
    && status !== 'uncertain'
  ) {
    throw new Error('The notification service returned an invalid recipient status.');
  }
  return {
    notification_id: requiredString(outcome.notification_id, 'notification identifier'),
    recipient_id: requiredString(outcome.recipient_id, 'recipient identifier'),
    status,
    accepted_at: nullableString(outcome.accepted_at, 'recipient acceptance timestamp'),
    delivered_at: nullableString(outcome.delivered_at, 'recipient delivery timestamp'),
    provider_reference: nullableString(outcome.provider_reference, 'provider reference'),
  };
}

function parseCampaign(value: unknown): NotificationCampaign {
  const campaign = isRecord(value) ? value : null;
  if (!campaign) throw new Error('The notification service returned an invalid campaign.');
  return {
    id: requiredString(campaign.id, 'campaign id'),
    title: requiredString(campaign.title, 'campaign title'),
    type: requiredString(campaign.type, 'notification type'),
    audience: requiredString(campaign.audience, 'campaign audience'),
    status: requiredString(campaign.status, 'campaign status'),
    created_at: campaign.created_at === null ? null : requiredString(campaign.created_at, 'campaign creation timestamp'),
    accepted_at: campaign.accepted_at === null ? null : requiredString(campaign.accepted_at, 'provider acceptance timestamp'),
    sent_at: campaign.sent_at === null ? null : requiredString(campaign.sent_at, 'campaign timestamp'),
    recipient_count: count(campaign.recipient_count, 'recipient count'),
    created_count: count(campaign.created_count, 'created count'),
    accepted_count: count(campaign.accepted_count, 'provider-accepted count'),
    sent_count: count(campaign.sent_count, 'sent count'),
    failed_count: count(campaign.failed_count, 'failed count'),
    rejected_count: count(campaign.rejected_count ?? 0, 'rejected count'),
    uncertain_count: count(campaign.uncertain_count, 'uncertain count'),
    pending_count: count(campaign.pending_count, 'pending count'),
    replayed: campaign.replayed === true,
    outcome_uncertain: campaign.outcome_uncertain === true,
    submission_status:
      campaign.submission_status === 'processing' || campaign.submission_status === 'completed'
        ? campaign.submission_status
        : undefined,
    reconciliation_required: campaign.reconciliation_required === true,
    reconciliation_message:
      typeof campaign.reconciliation_message === 'string'
        ? campaign.reconciliation_message
        : null,
    can_finalize: campaign.can_finalize === true,
    recipient_outcomes: Array.isArray(campaign.recipient_outcomes)
      ? campaign.recipient_outcomes.map(parseRecipientOutcome)
      : [],
  };
}

export function parseNotificationHistory(value: unknown): NotificationHistory {
  const history = isRecord(value) ? value : null;
  if (!history || !Array.isArray(history.items)) {
    throw new Error('The notification service returned an invalid history response.');
  }
  return {
    items: history.items.map(parseCampaign),
    page: count(history.page, 'page'),
    page_size: count(history.page_size, 'page size'),
    total: count(history.total, 'history total'),
    total_pages: count(history.total_pages, 'total pages'),
  };
}

export async function fetchNotificationHistory(): Promise<NotificationHistory> {
  const data = await requestAdminApi('/admin/notifications?page=1&page_size=100');
  return parseNotificationHistory(data);
}

export async function createNotification(
  payload: NotificationPayload,
  idempotencyKey: string,
): Promise<NotificationCampaign> {
  const normalizedPayload = normalizeNotificationPayload(payload);
  const data = await requestAdminApi('/admin/notifications/broadcast', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(normalizedPayload),
  });
  return parseCampaign(data);
}

export async function inspectNotificationSubmission(
  idempotencyKey: string,
): Promise<NotificationSubmissionStatus> {
  const data = await requestAdminApi(
    `/admin/notifications/submissions/${encodeURIComponent(idempotencyKey)}`,
  );
  const campaign = parseCampaign(data);
  if (
    campaign.submission_status !== 'processing'
    && campaign.submission_status !== 'completed'
  ) {
    throw new Error('The notification service returned an invalid submission status.');
  }
  return {
    ...campaign,
    submission_status: campaign.submission_status,
    reconciliation_required: campaign.reconciliation_required === true,
    reconciliation_message: campaign.reconciliation_message ?? null,
    can_finalize: campaign.can_finalize === true,
    recipient_outcomes: campaign.recipient_outcomes ?? [],
  };
}

export async function reconcileNotificationRecipient(
  idempotencyKey: string,
  notificationId: string,
  outcome: NotificationReconciliationOutcome,
  evidenceReference: string,
): Promise<NotificationSubmissionStatus> {
  const data = await requestAdminApi(
    `/admin/notifications/submissions/${encodeURIComponent(idempotencyKey)}/recipients/${encodeURIComponent(notificationId)}/reconcile`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        outcome,
        evidence_reference: evidenceReference.trim(),
      }),
    },
  );
  const campaign = parseCampaign(data);
  if (
    campaign.submission_status !== 'processing'
    && campaign.submission_status !== 'completed'
  ) {
    throw new Error('The notification service returned an invalid submission status.');
  }
  return {
    ...campaign,
    submission_status: campaign.submission_status,
    reconciliation_required: campaign.reconciliation_required === true,
    reconciliation_message: campaign.reconciliation_message ?? null,
    can_finalize: campaign.can_finalize === true,
    recipient_outcomes: campaign.recipient_outcomes ?? [],
  };
}
