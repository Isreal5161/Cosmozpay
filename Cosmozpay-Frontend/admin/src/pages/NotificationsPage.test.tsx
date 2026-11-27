import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import NotificationsPage from './NotificationsPage';
import {
  createNotification,
  fetchNotificationHistory,
  inspectNotificationSubmission,
  reconcileNotificationRecipient,
  type NotificationCampaign,
  type NotificationSubmissionStatus,
} from '../services/adminNotifications';
import {
  makePendingSubmission,
  publishSubmissionStorageEvent,
  readPendingSubmissions,
  savePendingSubmissions,
  type PendingNotificationSubmission,
} from '../services/notificationSubmission';

vi.mock('../auth/AdminAuthContext', () => ({
  useAdminAuth: () => ({
    admin: { id: 'test-admin' },
    isAuthenticated: true,
    isInitializing: false,
  }),
}));

vi.mock('../services/adminNotifications', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/adminNotifications')>();
  return {
    ...actual,
    createNotification: vi.fn(),
    fetchNotificationHistory: vi.fn(),
    inspectNotificationSubmission: vi.fn(),
    reconcileNotificationRecipient: vi.fn(),
  };
});

const mockCreateNotification = vi.mocked(createNotification);
const mockFetchNotificationHistory = vi.mocked(fetchNotificationHistory);
const mockInspectNotificationSubmission = vi.mocked(inspectNotificationSubmission);
const mockReconcileNotificationRecipient = vi.mocked(reconcileNotificationRecipient);

const inAppCampaign: NotificationCampaign = {
  id: 'campaign-1',
  title: 'Service update',
  type: 'Broadcast',
  audience: 'All Users',
  status: 'Created in-app',
  created_at: '2026-11-13T10:00:00Z',
  accepted_at: null,
  sent_at: null,
  recipient_count: 12,
  created_count: 12,
  accepted_count: 0,
  sent_count: 12,
  failed_count: 0,
  rejected_count: 0,
  uncertain_count: 0,
  pending_count: 0,
  replayed: false,
  outcome_uncertain: false,
};

const emailCampaign: NotificationCampaign = {
  ...inAppCampaign,
  type: 'Email',
  status: 'Accepted by email provider',
  accepted_at: '2026-11-13T10:00:00Z',
  sent_at: '2026-11-13T10:00:00Z',
  created_count: 0,
  accepted_count: 12,
  sent_count: 12,
};

const payload = {
  title: '',
  message: '',
  preview: '',
  notification_type: 'Email' as const,
  audience: 'All Users' as const,
};

function submissionStatus(
  campaign: NotificationCampaign,
  overrides: Partial<NotificationSubmissionStatus> = {},
): NotificationSubmissionStatus {
  return {
    ...campaign,
    submission_status: 'processing',
    reconciliation_required: false,
    reconciliation_message: 'The campaign is still processing.',
    can_finalize: false,
    recipient_outcomes: [],
    ...overrides,
  };
}

describe('NotificationsPage', () => {
  let keyNumber = 0;

  beforeEach(() => {
    keyNumber = 0;
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.stubGlobal('crypto', {
      randomUUID: () => `00000000-0000-4000-8000-${String(++keyNumber).padStart(12, '0')}`,
    });
    mockCreateNotification.mockReset();
    mockFetchNotificationHistory.mockReset();
    mockInspectNotificationSubmission.mockReset();
    mockReconcileNotificationRecipient.mockReset();
    mockFetchNotificationHistory.mockResolvedValue({
      items: [],
      page: 1,
      page_size: 100,
      total: 0,
      total_pages: 1,
    });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('loads campaign history and submits the existing form through the backend', async () => {
    mockFetchNotificationHistory.mockResolvedValueOnce({
      items: [inAppCampaign],
      page: 1,
      page_size: 100,
      total: 1,
      total_pages: 1,
    });
    mockCreateNotification.mockResolvedValueOnce(inAppCampaign);
    render(<NotificationsPage />);

    expect(await screen.findByText('Service update')).toBeTruthy();
    expect(screen.getByText('Broadcast')).toBeTruthy();
    expect(screen.getByText('2026-11-13')).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'New notice' } });
    fireEvent.change(screen.getByPlaceholderText('Message'), { target: { value: 'Notice body' } });
    fireEvent.change(screen.getByPlaceholderText('Preview text'), { target: { value: 'Short preview' } });
    fireEvent.change(screen.getByLabelText('Notification type'), { target: { value: 'In-App' } });
    fireEvent.change(screen.getByDisplayValue('All Users'), { target: { value: 'Verified Users' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => expect(mockCreateNotification).toHaveBeenCalledWith({
      title: 'New notice',
      message: 'Notice body',
      preview: 'Short preview',
      notification_type: 'In-App',
      audience: 'Verified Users',
    }, '00000000-0000-4000-8000-000000000002'));
    expect(await screen.findByText('In-app notifications were created for 12 recipients.')).toBeTruthy();
  });

  it('defaults to Email and prevents unsupported Push, SMS, and network-targeted submissions', async () => {
    render(<NotificationsPage />);
    await screen.findByRole('button', { name: 'Send' });
    const channel = screen.getByLabelText('Notification type');
    expect((channel as HTMLSelectElement).value).toBe('Email');
    expect(screen.getByText('Provider acceptance is not confirmation of delivery to the recipient.')).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Push (Not available yet)' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('option', { name: 'SMS (Not available yet)' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('option', { name: 'Users by Network (Not available yet)' })).toHaveProperty('disabled', true);

    fireEvent.change(channel, { target: { value: 'Push' } });
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    fireEvent.change(channel, { target: { value: 'SMS' } });
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    fireEvent.change(channel, { target: { value: 'In-App' } });
    fireEvent.change(screen.getByDisplayValue('All Users'), { target: { value: 'Users by Network' } });
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('finalizes terminal persisted outcomes with the original payload and key after reload', async () => {
    const saved = makePendingSubmission(
      { ...payload, title: 'Terminal campaign', message: 'Already persisted outcomes' },
      '00000000-0000-4000-8000-000000000077',
    );
    savePendingSubmissions(window.sessionStorage, [saved]);
    mockInspectNotificationSubmission.mockResolvedValueOnce(
      submissionStatus(emailCampaign, {
        submission_status: 'processing',
        reconciliation_required: false,
        reconciliation_message: 'All outcomes are terminal.',
        can_finalize: true,
      }),
    );
    mockCreateNotification.mockResolvedValueOnce({
      ...emailCampaign,
      replayed: true,
    });
    render(<NotificationsPage />);

    await screen.findByRole('button', { name: 'Finalize safely' });
    expect(mockCreateNotification).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Finalize safely' }));

    await waitFor(() => expect(mockCreateNotification).toHaveBeenCalledWith(saved.payload, saved.key));
    expect(await screen.findByText(/Email provider result/)).toBeTruthy();
    expect(window.sessionStorage.getItem('cosmozpay.admin.notifications.pendingSubmissions')).toBeNull();
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
  });

  it('reconciles an uncertain recipient using evidence without creating a campaign', async () => {
    const saved = makePendingSubmission(
      { ...payload, title: 'Uncertain campaign', message: 'Check provider evidence' },
      '00000000-0000-4000-8000-000000000066',
    );
    savePendingSubmissions(window.sessionStorage, [saved]);
    const uncertain = {
      notification_id: 'notification-uncertain',
      recipient_id: 'recipient-safe-id',
      status: 'uncertain' as const,
      accepted_at: null,
      delivered_at: null,
      provider_reference: null,
    };
    mockInspectNotificationSubmission.mockResolvedValueOnce(
      submissionStatus({
        ...emailCampaign,
        title: 'Uncertain campaign',
        status: 'Outcome uncertain',
        accepted_count: 0,
        sent_count: 0,
        uncertain_count: 1,
      }, {
        uncertain_count: 1,
        reconciliation_required: true,
        recipient_outcomes: [uncertain],
      }),
    );
    mockReconcileNotificationRecipient.mockResolvedValueOnce(
      submissionStatus(emailCampaign, {
        submission_status: 'processing',
        reconciliation_required: false,
        can_finalize: true,
        reconciliation_message: 'All outcomes are terminal.',
      }),
    );
    render(<NotificationsPage />);

    await screen.findByText(/No provider message reference is available from SMTP/);
    fireEvent.change(screen.getByLabelText('Verified outcome for notification-uncertain'), {
      target: { value: 'accepted' },
    });
    fireEvent.change(screen.getByLabelText('Evidence reference for notification-uncertain'), {
      target: { value: 'provider-log-456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record outcome' }));

    await waitFor(() => expect(mockReconcileNotificationRecipient).toHaveBeenCalledWith(
      saved.key,
      'notification-uncertain',
      'accepted',
      'provider-log-456',
    ));
    expect(await screen.findByRole('button', { name: 'Finalize safely' })).toBeTruthy();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('reuses a key for the same uncertain payload and assigns a new key to changed content', async () => {
    const uncertainCampaign: NotificationCampaign = {
      ...emailCampaign,
      status: 'Outcome uncertain',
      accepted_at: null,
      sent_at: null,
      accepted_count: 0,
      sent_count: 0,
      uncertain_count: 1,
    };
    mockCreateNotification
      .mockResolvedValueOnce(uncertainCampaign)
      .mockRejectedValueOnce(new Error('Network unavailable.'))
      .mockRejectedValueOnce(new Error('Network unavailable.'));
    render(<NotificationsPage />);
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    fireEvent.click(sendButton);
    expect(await screen.findByText(/Provider acceptance is uncertain for 1 recipient/)).toBeTruthy();
    fireEvent.click(sendButton);
    await waitFor(() => expect(mockCreateNotification).toHaveBeenCalledTimes(2));
    expect(mockCreateNotification.mock.calls[0][1]).toBe(mockCreateNotification.mock.calls[1][1]);

    fireEvent.change(screen.getByPlaceholderText('Title'), { target: { value: 'A new campaign' } });
    fireEvent.click(sendButton);
    await screen.findByText('Network unavailable.');
    expect(mockCreateNotification.mock.calls[2][1]).not.toBe(mockCreateNotification.mock.calls[1][1]);
    expect(screen.getAllByRole('button', { name: 'Inspect status' })).toHaveLength(2);
  });

  it('recovers the exact pending payload after reload and inspects its reservation', async () => {
    const pending = makePendingSubmission(
      { ...payload, title: 'Recover me', message: 'Existing submission' },
      '00000000-0000-4000-8000-000000000099',
    );
    savePendingSubmissions(window.sessionStorage, [pending]);
    mockInspectNotificationSubmission.mockResolvedValueOnce(
      submissionStatus({
        ...emailCampaign,
        id: 'recovered-campaign',
        title: 'Recover me',
        pending_count: 1,
        accepted_count: 0,
        reconciliation_required: false,
      }),
    );
    render(<NotificationsPage />);

    expect(await screen.findByDisplayValue('Recover me')).toBeTruthy();
    await waitFor(() => expect(mockInspectNotificationSubmission).toHaveBeenCalledWith(pending.key));
    expect(screen.getByText(/still processing/)).toBeTruthy();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('recovers every unresolved submission after reload and preserves older payload and key', async () => {
    const older = makePendingSubmission(
      { ...payload, title: 'Older unresolved', message: 'Older payload' },
      '00000000-0000-4000-8000-000000000061',
    );
    const newer = makePendingSubmission(
      { ...payload, title: 'Newer unresolved', message: 'Newer payload' },
      '00000000-0000-4000-8000-000000000062',
    );
    savePendingSubmissions(window.sessionStorage, [older, newer]);
    mockInspectNotificationSubmission
      .mockResolvedValueOnce(submissionStatus(emailCampaign, {
        submission_status: 'processing',
        pending_count: 1,
      }))
      .mockResolvedValueOnce(submissionStatus({ ...emailCampaign, uncertain_count: 1 }, {
        uncertain_count: 1,
        reconciliation_required: true,
      }));

    render(<NotificationsPage />);

    await waitFor(() => expect(mockInspectNotificationSubmission).toHaveBeenCalledTimes(2));
    expect(mockInspectNotificationSubmission).toHaveBeenCalledWith(older.key);
    expect(mockInspectNotificationSubmission).toHaveBeenCalledWith(newer.key);
    const recovered = readPendingSubmissions(window.sessionStorage);
    expect(recovered.find((submission) => submission.key === older.key)?.payload).toEqual(older.payload);
    expect(recovered.find((submission) => submission.key === newer.key)?.payload).toEqual(newer.payload);
  });

  it('continues reload recovery when one inspection fails', async () => {
    const first = makePendingSubmission(
      { ...payload, title: 'First', message: 'Inspect failure' },
      '00000000-0000-4000-8000-000000000071',
    );
    const second = makePendingSubmission(
      { ...payload, title: 'Second', message: 'Still inspect' },
      '00000000-0000-4000-8000-000000000072',
    );
    savePendingSubmissions(window.sessionStorage, [first, second]);
    mockInspectNotificationSubmission
      .mockRejectedValueOnce(new Error('Inspection unavailable'))
      .mockResolvedValueOnce(submissionStatus(emailCampaign, {
        submission_status: 'processing',
        pending_count: 1,
      }));

    render(<NotificationsPage />);

    await waitFor(() => expect(mockInspectNotificationSubmission).toHaveBeenCalledTimes(2));
    expect(mockInspectNotificationSubmission).toHaveBeenCalledWith(first.key);
    expect(mockInspectNotificationSubmission).toHaveBeenCalledWith(second.key);
    expect(readPendingSubmissions(window.sessionStorage).some((submission) => submission.key === second.key)).toBe(true);
  });

  it('retains a 404 submission and blocks retry because it may belong to another Admin', async () => {
    const saved = makePendingSubmission(
      { ...payload, title: 'Keep recovery', message: 'Owner-scoped lookup' },
      '00000000-0000-4000-8000-000000000074',
      'test-admin',
    );
    savePendingSubmissions(window.sessionStorage, [saved]);
    mockInspectNotificationSubmission.mockRejectedValueOnce(
      Object.assign(new Error('Not found.'), { status: 404 }),
    );
    render(<NotificationsPage />);

    expect(await screen.findByText(/Saved recovery data was retained/)).toBeTruthy();
    expect(readPendingSubmissions(window.sessionStorage)).toMatchObject([
      { key: saved.key, ownerAdminId: 'test-admin', state: 'unavailable' },
    ]);
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not inspect or send another Admin’s saved submission', async () => {
    const saved = makePendingSubmission(
      { ...payload, title: 'Other Admin', message: 'Keep its recovery' },
      '00000000-0000-4000-8000-000000000075',
      'other-admin',
    );
    savePendingSubmissions(window.sessionStorage, [saved]);
    render(<NotificationsPage />);

    expect(await screen.findByText(/belongs to a different Admin/)).toBeTruthy();
    expect(readPendingSubmissions(window.sessionStorage)).toMatchObject([
      { key: saved.key, ownerAdminId: 'other-admin', state: 'unavailable' },
    ]);
    expect(screen.queryByText('Other Admin')).toBeNull();
    expect((screen.getByPlaceholderText('Title') as HTMLInputElement).value).toBe('');
    expect(mockInspectNotificationSubmission).not.toHaveBeenCalled();
    expect(mockCreateNotification).not.toHaveBeenCalled();
  });

  it('does not trigger a duplicate recovery send or inspection', async () => {
    const pending = makePendingSubmission(
      { ...payload, title: 'Duplicate guard', message: 'Inspect once' },
      '00000000-0000-4000-8000-000000000073',
    );
    savePendingSubmissions(window.sessionStorage, [pending]);
    let resolveInspection!: (status: NotificationSubmissionStatus) => void;
    mockInspectNotificationSubmission.mockReturnValueOnce(
      new Promise<NotificationSubmissionStatus>((resolve) => {
        resolveInspection = resolve;
      }),
    );

    render(<NotificationsPage />);
    await waitFor(() => expect(mockInspectNotificationSubmission).toHaveBeenCalledTimes(1));
    const inspectButton = screen.getByRole('button', { name: 'Checking…' });
    fireEvent.click(inspectButton);
    expect(mockInspectNotificationSubmission).toHaveBeenCalledTimes(1);
    expect(mockCreateNotification).not.toHaveBeenCalled();

    resolveInspection(submissionStatus(emailCampaign, {
      submission_status: 'processing',
      pending_count: 1,
    }));
    await screen.findByText(/still processing/);
  });

  it('discards a conflicted key and generates a new one on the next intentional submission', async () => {
    const conflict = Object.assign(new Error('Idempotency conflict.'), { status: 409 });
    mockCreateNotification.mockRejectedValueOnce(conflict).mockResolvedValueOnce(emailCampaign);
    render(<NotificationsPage />);
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    fireEvent.click(sendButton);
    expect(await screen.findByText(/stale key was discarded/)).toBeTruthy();
    fireEvent.click(sendButton);
    await waitFor(() => expect(mockCreateNotification).toHaveBeenCalledTimes(2));
    expect(mockCreateNotification.mock.calls[0][1]).not.toBe(mockCreateNotification.mock.calls[1][1]);
  });

  it('uses a fresh key for a new campaign after a definitive completion', async () => {
    mockCreateNotification.mockResolvedValueOnce(emailCampaign).mockResolvedValueOnce(emailCampaign);
    render(<NotificationsPage />);
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    fireEvent.click(sendButton);
    await screen.findByText(/Email provider result/);
    fireEvent.click(sendButton);
    await waitFor(() => expect(mockCreateNotification).toHaveBeenCalledTimes(2));
    expect(mockCreateNotification.mock.calls[0][1]).not.toBe(mockCreateNotification.mock.calls[1][1]);
  });

  it('keeps processing submissions from creating a second key or POST', async () => {
    mockCreateNotification.mockResolvedValueOnce({
      ...emailCampaign,
      status: 'Processing',
      accepted_count: 0,
      pending_count: 12,
    });
    render(<NotificationsPage />);
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    fireEvent.click(sendButton);
    expect(await screen.findByText(/still processing/)).toBeTruthy();
    fireEvent.click(sendButton);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
  });

  it('shows cross-tab storage signals without clearing this tab’s session submission', async () => {
    const pending = makePendingSubmission(
      { ...payload, title: 'Keep my key' },
      '00000000-0000-4000-8000-000000000088',
    );
    savePendingSubmissions(window.sessionStorage, [pending]);
    mockInspectNotificationSubmission.mockResolvedValueOnce(
      submissionStatus(emailCampaign, {
        submission_status: 'processing',
        pending_count: 1,
        reconciliation_required: false,
      }),
    );
    render(<NotificationsPage />);
    await screen.findByText(/still processing/);

    publishSubmissionStorageEvent(window.localStorage, pending.key, 'another-tab');
    const raw = window.localStorage.getItem('cosmozpay.admin.notifications.submissionEvent');
    fireEvent(
      window,
      new StorageEvent('storage', {
        key: 'cosmozpay.admin.notifications.submissionEvent',
        newValue: raw,
      }),
    );

    expect(await screen.findByText(/updated in another tab/)).toBeTruthy();
    expect(window.sessionStorage.getItem('cosmozpay.admin.notifications.pendingSubmissions')).toContain(pending.key);
  });

  it('prevents duplicate clicks while a network submission is in progress', async () => {
    let resolveCreate!: (result: NotificationCampaign) => void;
    mockCreateNotification.mockReturnValueOnce(
      new Promise<NotificationCampaign>((resolve) => {
        resolveCreate = resolve;
      }),
    );
    render(<NotificationsPage />);
    const sendButton = await screen.findByRole('button', { name: 'Send' });

    fireEvent.click(sendButton);
    fireEvent.click(sendButton);
    expect(mockCreateNotification).toHaveBeenCalledTimes(1);
    expect(sendButton).toHaveProperty('disabled', true);

    resolveCreate(emailCampaign);
    await waitFor(() => expect(sendButton).toHaveProperty('disabled', false));
    expect(await screen.findByText(/Email provider result/)).toBeTruthy();
  });
});
