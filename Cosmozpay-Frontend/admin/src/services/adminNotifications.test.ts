import { beforeEach, describe, expect, it, vi } from 'vitest';
import { requestAdminApi } from './adminAuth';
import {
  createNotification,
  fetchNotificationHistory,
  inspectNotificationSubmission,
  reconcileNotificationRecipient,
} from './adminNotifications';

vi.mock('./adminAuth', () => ({
  requestAdminApi: vi.fn(),
}));

const mockRequestAdminApi = vi.mocked(requestAdminApi);

const campaign = {
  id: 'campaign-1',
  title: 'Service update',
  type: 'Broadcast',
  audience: 'All Users',
  status: 'Accepted by email provider',
  created_at: '2026-11-13T10:00:00Z',
  accepted_at: '2026-11-13T10:00:00Z',
  sent_at: '2026-11-13T10:00:00Z',
  recipient_count: 12,
  created_count: 0,
  accepted_count: 12,
  sent_count: 12,
  failed_count: 0,
  rejected_count: 0,
  uncertain_count: 0,
  pending_count: 0,
};

describe('adminNotifications', () => {
  beforeEach(() => {
    mockRequestAdminApi.mockReset();
  });

  it('loads authenticated paginated notification history', async () => {
    mockRequestAdminApi.mockResolvedValueOnce({
      items: [campaign],
      page: 1,
      page_size: 100,
      total: 1,
      total_pages: 1,
    });

    await expect(fetchNotificationHistory()).resolves.toMatchObject({
      items: [campaign],
      page: 1,
      total: 1,
    });
    expect(mockRequestAdminApi).toHaveBeenCalledWith('/admin/notifications?page=1&page_size=100');
  });

  it('sends the existing form fields through the authenticated admin endpoint', async () => {
    mockRequestAdminApi.mockResolvedValueOnce(campaign);
    const payload = {
      title: 'Service update',
      message: 'A service update is available.',
      preview: 'Service update',
      notification_type: 'Broadcast' as const,
      audience: 'Verified Users' as const,
    };

    await expect(createNotification(payload, 'submission-key')).resolves.toEqual({
      ...campaign,
      replayed: false,
      outcome_uncertain: false,
      submission_status: undefined,
      reconciliation_required: false,
      reconciliation_message: null,
      can_finalize: false,
      recipient_outcomes: [],
    });
    expect(mockRequestAdminApi).toHaveBeenCalledWith(
      '/admin/notifications/broadcast',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': 'submission-key',
        },
        body: JSON.stringify(payload),
      }),
    );
  });

  it('sends normalized payloads and inspects a submission through the authenticated endpoint', async () => {
    mockRequestAdminApi
      .mockResolvedValueOnce(campaign)
      .mockResolvedValueOnce({
        ...campaign,
        submission_status: 'processing',
        reconciliation_required: false,
        reconciliation_message: 'Manual reconciliation required.',
      });

    await createNotification({
      title: '  Service update  ',
      message: '  A service update is available. ',
      preview: '  Preview  ',
      notification_type: 'Email',
      audience: 'All Users',
    }, 'retry-key');
    expect(mockRequestAdminApi).toHaveBeenNthCalledWith(
      1,
      '/admin/notifications/broadcast',
      expect.objectContaining({
        body: JSON.stringify({
          title: 'Service update',
          message: 'A service update is available.',
          preview: 'Preview',
          notification_type: 'Email',
          audience: 'All Users',
        }),
      }),
    );

    await expect(inspectNotificationSubmission('retry-key')).resolves.toMatchObject({
      id: 'campaign-1',
      submission_status: 'processing',
      reconciliation_required: false,
      reconciliation_message: 'Manual reconciliation required.',
    });
    expect(mockRequestAdminApi).toHaveBeenNthCalledWith(
      2,
      '/admin/notifications/submissions/retry-key',
    );
  });

  it('records an evidence-backed recipient outcome without claiming delivery', async () => {
    mockRequestAdminApi.mockResolvedValueOnce({
      ...campaign,
      submission_status: 'processing',
      reconciliation_required: false,
      can_finalize: true,
      recipient_outcomes: [],
    });

    await expect(reconcileNotificationRecipient(
      'retry-key',
      'notification-id',
      'accepted',
      'provider-log-123',
    )).resolves.toMatchObject({
      submission_status: 'processing',
      can_finalize: true,
      recipient_outcomes: [],
    });
    expect(mockRequestAdminApi).toHaveBeenCalledWith(
      '/admin/notifications/submissions/retry-key/recipients/notification-id/reconcile',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          outcome: 'accepted',
          evidence_reference: 'provider-log-123',
        }),
      }),
    );
  });

  it('propagates authenticated API failures and rejects malformed history', async () => {
    mockRequestAdminApi.mockRejectedValueOnce(new Error('Admin authorization required.'));
    await expect(fetchNotificationHistory()).rejects.toThrow('Admin authorization required.');

    mockRequestAdminApi.mockResolvedValueOnce({ items: [{}] });
    await expect(fetchNotificationHistory()).rejects.toThrow('invalid campaign id');
  });
});
