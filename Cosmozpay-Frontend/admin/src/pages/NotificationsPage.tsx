import { useEffect, useRef, useState } from 'react';
import AdminFeedback, { presentAdminError } from '../components/AdminFeedback';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminPageHeader from '../components/AdminPageHeader';
import Toast from '../components/Toast';
import { useAdminAuth } from '../auth/AdminAuthContext';
import {
  createNotification,
  fetchNotificationHistory,
  inspectNotificationSubmission,
  notificationPayloadFingerprint,
  normalizeNotificationPayload,
  reconcileNotificationRecipient,
  type NotificationAudience,
  type NotificationCampaign,
  type NotificationPayload,
  type NotificationReconciliationOutcome,
  type NotificationSubmissionStatus,
} from '../services/adminNotifications';
import {
  clearPendingSubmission,
  makePendingSubmission,
  parseSubmissionStorageEvent,
  publishSubmissionStorageEvent,
  readPendingSubmissions,
  SUBMISSION_STORAGE_EVENT_KEY,
  upsertPendingSubmission,
  type PendingNotificationSubmission,
} from '../services/notificationSubmission';

function getErrorStatus(error: unknown): number | undefined {
  if (error instanceof Error && 'status' in error && typeof error.status === 'number') {
    return error.status;
  }
  return undefined;
}

function defaultForm(): NotificationPayload {
  return {
    title: '',
    message: '',
    notification_type: 'Email',
    audience: 'All Users',
    preview: '',
  };
}

function NotificationsPage() {
  const { admin } = useAdminAuth();
  const [notifications, setNotifications] = useState<NotificationCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyRefreshVersion, setHistoryRefreshVersion] = useState(0);
  const [sending, setSending] = useState(false);
  const [checkingKeys, setCheckingKeys] = useState<string[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [pendingSubmissions, setPendingSubmissions] = useState<PendingNotificationSubmission[]>(
    () => readPendingSubmissions(window.sessionStorage),
  );
  const [submissionStatuses, setSubmissionStatuses] = useState<Record<string, NotificationSubmissionStatus>>({});
  const [reconciliationChoices, setReconciliationChoices] = useState<
    Record<string, NotificationReconciliationOutcome | ''>
  >({});
  const [evidenceReferences, setEvidenceReferences] = useState<Record<string, string>>({});
  const initialOwnedSubmission = [...pendingSubmissions]
    .reverse()
    .find((submission) => submission.ownerAdminId && submission.ownerAdminId === admin?.id);
  const [form, setForm] = useState<NotificationPayload>(
    () => initialOwnedSubmission?.payload ?? defaultForm(),
  );
  const [externalSubmissionKeys, setExternalSubmissionKeys] = useState<string[]>([]);
  const pendingRef = useRef(pendingSubmissions);
  const sendingRef = useRef(false);
  const recoveryInFlightRef = useRef(new Set<string>());
  const recoverySignatureRef = useRef<string | null>(null);
  const pageActiveRef = useRef(true);
  const [tabId] = useState(() => crypto.randomUUID());

  const persistSubmission = (submission: PendingNotificationSubmission): void => {
    const updated = upsertPendingSubmission(window.sessionStorage, submission);
    pendingRef.current = updated;
    setPendingSubmissions(updated);
    try {
      publishSubmissionStorageEvent(window.localStorage, submission.key, tabId);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to notify other tabs about this submission.');
    }
  };

  const removeSubmission = (key: string, action: 'completed' | 'conflict'): void => {
    if (!clearPendingSubmission(window.sessionStorage, key)) return;
    const updated = readPendingSubmissions(window.sessionStorage);
    pendingRef.current = updated;
    setPendingSubmissions(updated);
    setSubmissionStatuses((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setExternalSubmissionKeys((current) => current.filter((item) => item !== key));
    try {
      publishSubmissionStorageEvent(window.localStorage, key, tabId, action);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to notify other tabs about this submission.');
    }
  };

  const applyCampaign = (campaign: NotificationCampaign): void => {
    setNotifications((current) => [
      campaign,
      ...current.filter((item) => item.id !== campaign.id),
    ]);
  };

  const refreshHistory = async (): Promise<void> => {
    const data = await fetchNotificationHistory();
    setNotifications(data.items);
  };

  const applySubmissionStatus = (
    submission: PendingNotificationSubmission,
    status: NotificationSubmissionStatus,
  ): void => {
    setSubmissionStatuses((current) => ({ ...current, [submission.key]: status }));
    applyCampaign(status);

    if (status.uncertain_count > 0 || status.reconciliation_required) {
      persistSubmission({ ...submission, state: 'uncertain' });
      setToast(status.reconciliation_message || 'Provider outcomes require reconciliation. Do not resend uncertain recipients.');
    } else if (status.can_finalize) {
      persistSubmission({ ...submission, state: 'finalizable' });
      setToast('All recipient outcomes are terminal. Finalize safely with the original key; recipients will not be resent.');
    } else if (status.pending_count > 0 || status.submission_status === 'processing') {
      persistSubmission({ ...submission, state: 'processing' });
      setToast(status.reconciliation_message || 'This campaign is still processing. Do not start it with a new key.');
    } else if (status.submission_status === 'completed') {
      removeSubmission(submission.key, 'completed');
      setToast(`Submission is complete: ${status.accepted_count} accepted, ${status.rejected_count} rejected, ${status.failed_count} failed.`);
    }
  };

  const inspectSubmission = async (submission: PendingNotificationSubmission): Promise<void> => {
    if (!admin?.id) {
      setToast('Sign in as the Admin who created this submission to inspect or continue it.');
      return;
    }
    if (submission.ownerAdminId && submission.ownerAdminId !== admin.id) {
      persistSubmission({ ...submission, state: 'unavailable' });
      setToast('This saved submission belongs to a different Admin. Its recovery data was retained; sign in as its owner to inspect it.');
      return;
    }
    if (recoveryInFlightRef.current.has(submission.key)) return;
    recoveryInFlightRef.current.add(submission.key);
    setCheckingKeys((current) => (
      current.includes(submission.key) ? current : [...current, submission.key]
    ));
    try {
      const status = await inspectNotificationSubmission(submission.key);
      if (!pageActiveRef.current) return;
      setExternalSubmissionKeys((current) => current.filter((key) => key !== submission.key));
      const verifiedSubmission = {
        ...submission,
        ownerAdminId: submission.ownerAdminId ?? admin.id,
      };
      if (
        !submission.ownerAdminId
        && pendingRef.current[pendingRef.current.length - 1]?.key === submission.key
      ) {
        setForm((current) => (
          notificationPayloadFingerprint(current) === notificationPayloadFingerprint(defaultForm())
            ? submission.payload
            : current
        ));
      }
      applySubmissionStatus(
        verifiedSubmission,
        status,
      );
    } catch (error) {
      if (!pageActiveRef.current) return;
      if (getErrorStatus(error) === 404) {
        persistSubmission({ ...submission, state: 'unavailable' });
        setToast('This submission is not visible to the current Admin. Saved recovery data was retained; sign in as the submitting Admin before retrying.');
      } else {
        setToast(error instanceof Error ? error.message : 'Unable to inspect this notification submission.');
      }
    } finally {
      recoveryInFlightRef.current.delete(submission.key);
      if (!pageActiveRef.current) return;
      setCheckingKeys((current) => current.filter((key) => key !== submission.key));
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setHistoryError(null);
      try {
        const data = await fetchNotificationHistory();
        if (active) setNotifications(data.items);
      } catch (error) {
        if (active) {
          setHistoryError(presentAdminError(error, 'Notification history could not be loaded. Refresh and try again.').message);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [admin?.id, historyRefreshVersion]);

  useEffect(() => {
    pageActiveRef.current = true;
    return () => {
      pageActiveRef.current = false;
      recoveryInFlightRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent): void => {
      if (event.key !== SUBMISSION_STORAGE_EVENT_KEY) return;
      const update = parseSubmissionStorageEvent(event.newValue);
      if (!update || update.source === tabId) return;
      if (pendingRef.current.some((submission) => submission.key === update.key)) {
        setExternalSubmissionKeys((current) => (
          current.includes(update.key) ? current : [...current, update.key]
        ));
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (!admin?.id) return;
    const submissions = readPendingSubmissions(window.sessionStorage);
    const unresolved = submissions.filter((submission) => (
      submission.state !== 'finalizable'
      || !submission.ownerAdminId
      || submission.ownerAdminId !== admin.id
    ));
    const signature = `${admin.id}:${unresolved.map((submission) => submission.key).sort().join('|')}`;
    if (!signature || recoverySignatureRef.current === signature) return;
    recoverySignatureRef.current = signature;
    void Promise.allSettled(unresolved.map((submission) => inspectSubmission(submission)));
  }, [admin?.id]);

  const submitExistingSubmission = async (
    submission: PendingNotificationSubmission,
  ): Promise<void> => {
    if (sendingRef.current) return;
    if (!admin?.id || submission.ownerAdminId !== admin.id || submission.state === 'unavailable') {
      setToast('This saved submission cannot be retried by the current Admin. Inspect it while signed in as its owner.');
      return;
    }
    if (notificationPayloadFingerprint(submission.payload) !== submission.fingerprint) {
      setToast('The saved submission payload no longer matches its fingerprint. No request was sent.');
      return;
    }

    sendingRef.current = true;
    setSending(true);
    try {
      const campaign = await createNotification(submission.payload, submission.key);
      applyCampaign(campaign);
      if (campaign.status === 'Processing' || campaign.pending_count > 0) {
        persistSubmission({ ...submission, state: 'processing' });
        setToast('This campaign is still processing. Inspect its status; do not submit it with a new key.');
      } else if (campaign.uncertain_count > 0) {
        persistSubmission({ ...submission, state: 'uncertain' });
        const recipientLabel = campaign.uncertain_count === 1 ? 'recipient' : 'recipients';
        setToast(`Provider acceptance is uncertain for ${campaign.uncertain_count} ${recipientLabel}. Retrying with the same key will not resend automatically.`);
      } else {
        removeSubmission(submission.key, 'completed');
        if (campaign.type === 'Email') {
          setToast(`Email provider result: ${campaign.accepted_count} accepted, ${campaign.rejected_count} rejected, ${campaign.failed_count} failed. Provider acceptance does not confirm delivery.`);
        } else if (campaign.status === 'Created in-app') {
          setToast(`In-app notifications were created for ${campaign.created_count} recipients.`);
        } else {
          setToast(`Notification campaign completed: ${campaign.failed_count} failed.`);
        }
      }
      void refreshHistory().catch((error: unknown) => {
        setToast(error instanceof Error ? error.message : 'Unable to refresh notification history.');
      });
    } catch (error) {
      if (getErrorStatus(error) === 409) {
        removeSubmission(submission.key, 'conflict');
        setToast('This idempotency key conflicts with a different request. The stale key was discarded; inspect the campaign before starting another.');
      } else {
        const current = pendingRef.current.find((item) => item.key === submission.key);
        if (current) persistSubmission({ ...current, state: 'uncertain' });
        setToast(error instanceof Error ? error.message : 'The submission outcome is uncertain. Retry the same payload or inspect its status.');
      }
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const finalizeSubmission = async (submission: PendingNotificationSubmission): Promise<void> => {
    if (submission.state !== 'finalizable') return;
    await submitExistingSubmission(submission);
  };

  const reconcileRecipient = async (
    submission: PendingNotificationSubmission,
    notificationId: string,
  ): Promise<void> => {
    if (!admin?.id || submission.ownerAdminId !== admin.id) {
      setToast('Sign in as the Admin who created this submission before recording a reconciliation outcome.');
      return;
    }
    const choice = reconciliationChoices[notificationId];
    const evidenceReference = evidenceReferences[notificationId]?.trim();
    if (!choice || !evidenceReference) {
      setToast('Choose an outcome and enter a non-secret provider log or incident reference.');
      return;
    }
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const status = await reconcileNotificationRecipient(
        submission.key,
        notificationId,
        choice,
        evidenceReference,
      );
      setReconciliationChoices((current) => {
        const next = { ...current };
        delete next[notificationId];
        return next;
      });
      setEvidenceReferences((current) => {
        const next = { ...current };
        delete next[notificationId];
        return next;
      });
      applySubmissionStatus(submission, status);
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Unable to record the reconciliation outcome.');
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const send = async (): Promise<void> => {
    if (sendingRef.current) return;
    if (!admin?.id) {
      setToast('Sign in as an active Admin before creating a notification campaign.');
      return;
    }
    if (form.notification_type === 'Push' || form.notification_type === 'SMS') {
      setToast(`${form.notification_type} broadcasts are not available yet. Select Email or In-App.`);
      return;
    }
    if (form.audience === 'Users by Network') {
      setToast('Network targeting is not available yet. Select another audience.');
      return;
    }

    const payload = normalizeNotificationPayload(form);
    const fingerprint = notificationPayloadFingerprint(payload);
    const matchingSubmissions = pendingRef.current.filter((item) => item.fingerprint === fingerprint);
    const submission = matchingSubmissions.find((item) => item.ownerAdminId === admin.id);
    if (!submission && matchingSubmissions.some((item) => !item.ownerAdminId || item.ownerAdminId !== admin.id)) {
      setToast('A saved submission with this payload belongs to another or unverified Admin. Inspect it as its owner before creating another campaign.');
      return;
    }
    if (submission?.state === 'processing') {
      setToast('This exact campaign is still processing. Inspect its status before continuing.');
      return;
    }
    if (submission?.state === 'unavailable') {
      setToast('This submission is not visible to the current Admin. Sign in as its owner before retrying.');
      return;
    }
    if (submission?.state === 'finalizable') {
      setToast('This campaign is ready for safe finalization. Use its Finalize safely action.');
      return;
    }
    if (!submission) {
      const newSubmission = makePendingSubmission(payload, crypto.randomUUID(), admin.id);
      try {
        persistSubmission(newSubmission);
      } catch (error) {
        setToast(error instanceof Error ? error.message : 'Unable to safely save this submission before sending.');
        return;
      }
      await submitExistingSubmission(newSubmission);
      return;
    }

    await submitExistingSubmission(submission);
  };

  const unsupportedChannel = form.notification_type === 'Push' || form.notification_type === 'SMS';
  const unsupportedAudience = form.audience === 'Users by Network';
  const formFingerprint = notificationPayloadFingerprint(form);
  const inaccessibleSubmissionForForm = pendingSubmissions.some(
    (submission) => submission.fingerprint === formFingerprint
      && (
        submission.state === 'unavailable'
        || !submission.ownerAdminId
        || submission.ownerAdminId !== admin?.id
      ),
  );

  return (
    <main className="admin-page notifications-page">
      <AdminPageHeader
        title="Notifications"
        description="Create supported campaigns and review their persisted submission status."
        actions={<button type="button" onClick={() => setHistoryRefreshVersion((version) => version + 1)} disabled={loading}>Refresh history</button>}
      />
      <section className="panel">
        <h2 className="section-title">Send Notification</h2>
        <div className="notification-form-grid">
          <label className="notification-field" htmlFor="notification-title">Title
            <input id="notification-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" />
          </label>
          <label className="notification-field" htmlFor="notification-message">Message
            <textarea id="notification-message" value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Message" />
          </label>
          <label className="notification-field" htmlFor="notification-preview">Preview text
            <input id="notification-preview" value={form.preview} onChange={(e) => setForm({ ...form, preview: e.target.value })} placeholder="Preview text" />
          </label>
          <label className="notification-field" htmlFor="notification-type">Notification type
            <select id="notification-type" aria-label="Notification type" value={form.notification_type} onChange={(e) => setForm({ ...form, notification_type: e.target.value as NotificationPayload['notification_type'] })}>
              <option value="Push" disabled>Push (Not available yet)</option><option value="In-App">In-App</option><option value="Email">Email</option><option value="SMS" disabled>SMS (Not available yet)</option><option value="Broadcast">Broadcast (In-App)</option>
            </select>
          </label>
          <label className="notification-field" htmlFor="notification-audience">Audience
            <select id="notification-audience" value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value as NotificationAudience })}>
              <option>All Users</option><option>Verified Users</option><option>Unverified Users</option><option>Inactive Users</option><option>Users with Wallet Balance</option><option value="Users by Network" disabled>Users by Network (Not available yet)</option>
            </select>
          </label>
          {unsupportedChannel && <div role="status">Push and SMS broadcasts are not available yet. Select Email or In-App.</div>}
          {unsupportedAudience && <div role="status">Network targeting is not available yet. Select another audience.</div>}
          {form.notification_type === 'Email' && <div role="status">Provider acceptance is not confirmation of delivery to the recipient.</div>}
          <div className="notification-form-actions">
            <button type="button" className="admin-button-primary" onClick={() => void send()} disabled={sending || unsupportedChannel || unsupportedAudience || inaccessibleSubmissionForForm} aria-busy={sending}>
              {sending ? 'Sending…' : 'Send'}
            </button>
          </div>
        </div>
      </section>
      {historyError && (
        <AdminFeedback
          kind="error"
          title="Notification history needs attention"
          message={historyError}
          onRetry={() => setHistoryRefreshVersion((version) => version + 1)}
        />
      )}
      {pendingSubmissions.length > 0 && (
        <section className="panel notification-submissions">
          <h2 className="section-title">Submissions needing review</h2>
          <ul>
            {pendingSubmissions.map((submission) => (
              <li key={submission.key}>
                {!admin?.id || !submission.ownerAdminId || submission.ownerAdminId !== admin.id
                  ? `Saved submission — ${submission.state}`
                  : `${submission.payload.title || 'Untitled notification'} — ${submission.state}`}
                {externalSubmissionKeys.includes(submission.key) && ' — updated in another tab'}
                {submission.state === 'finalizable' && (
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => void finalizeSubmission(submission)}
                  >
                    Finalize safely
                  </button>
                )}
                {submission.state === 'unavailable' && (
                  <p role="status">Saved state retained. Sign in as the submitting Admin before retrying or reconciling.</p>
                )}
                <button
                  type="button"
                  disabled={checkingKeys.includes(submission.key)}
                  onClick={() => void inspectSubmission(submission)}
                >
                  {checkingKeys.includes(submission.key) ? 'Checking…' : 'Inspect status'}
                </button>
                {submissionStatuses[submission.key]?.recipient_outcomes?.length ? (
                  <ul>
                    {submissionStatuses[submission.key].recipient_outcomes.map((recipient) => {
                      const unresolved = recipient.status === 'pending' || recipient.status === 'uncertain';
                      const choice = reconciliationChoices[recipient.notification_id] ?? '';
                      return (
                        <li key={recipient.notification_id}>
                          Recipient {recipient.recipient_id} — {recipient.status}; notification {recipient.notification_id}.
                          {recipient.provider_reference
                            ? ` Provider reference: ${recipient.provider_reference}.`
                            : ' No provider message reference is available from SMTP.'}
                          {unresolved && (
                            <div>
                              <select
                                aria-label={`Verified outcome for ${recipient.notification_id}`}
                                value={choice}
                                onChange={(event) => setReconciliationChoices((current) => ({
                                  ...current,
                                  [recipient.notification_id]: event.target.value as NotificationReconciliationOutcome | '',
                                }))}
                              >
                                <option value="">Select outcome</option>
                                {recipient.status === 'pending' ? (
                                  <option value="uncertain">Mark uncertain; keep blocked</option>
                                ) : (
                                  <>
                                    <option value="accepted">Accepted by provider</option>
                                    <option value="rejected">Rejected by provider</option>
                                    <option value="failed">Failed; not accepted</option>
                                  </>
                                )}
                              </select>
                              <input
                                aria-label={`Evidence reference for ${recipient.notification_id}`}
                                value={evidenceReferences[recipient.notification_id] ?? ''}
                                onChange={(event) => setEvidenceReferences((current) => ({
                                  ...current,
                                  [recipient.notification_id]: event.target.value,
                                }))}
                                placeholder="Non-secret provider log or incident ID"
                              />
                              <button
                                type="button"
                                disabled={sending || !choice || !(evidenceReferences[recipient.notification_id] ?? '').trim()}
                                onClick={() => void reconcileRecipient(submission, recipient.notification_id)}
                              >
                                Record outcome
                              </button>
                              <small>Accepted means provider acceptance, not delivery. Do not use this workflow without supporting evidence.</small>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="panel">
        <h2 className="section-title">Notification History</h2>
        {loading ? <AdminLoadingState label="Loading notification history…" /> : (
          <div className="admin-table-scroll">
            <table className="table">
              <thead><tr><th>Title</th><th>Type</th><th>Audience</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {notifications.map((notif) => <tr key={notif.id}><td>{notif.title}</td><td>{notif.type}</td><td>{notif.audience}</td><td>{notif.status}</td><td>{(notif.created_at ?? notif.sent_at)?.slice(0, 10) ?? '—'}</td></tr>)}
                {!notifications.length && <tr><td colSpan={5} className="admin-table-empty">{historyError ? 'History is unavailable.' : 'No notifications have been recorded.'}</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {toast && <Toast message={toast} onClose={() => setToast(null)} />}
    </main>
  );
}

export default NotificationsPage;
