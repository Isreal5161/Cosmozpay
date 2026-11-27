import { describe, expect, it } from 'vitest';
import { notificationPayloadFingerprint } from './adminNotifications';
import {
  clearPendingSubmission,
  makePendingSubmission,
  parseSubmissionStorageEvent,
  publishSubmissionStorageEvent,
  readPendingSubmissions,
  savePendingSubmissions,
  type PendingNotificationSubmission,
} from './notificationSubmission';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    this.values.set(key, String(value));
  }
}

const payload = {
  title: 'Service update',
  message: 'A new update is available.',
  preview: 'Update',
  notification_type: 'Email' as const,
  audience: 'All Users' as const,
};

describe('notificationSubmission', () => {
  it('associates the retry key with the exact normalized payload fingerprint', () => {
    const submission = makePendingSubmission(
      { ...payload, title: '  Service update  ', message: ' A new update is available. ' },
      '00000000-0000-4000-8000-000000000001',
    );

    expect(submission.fingerprint).toBe(notificationPayloadFingerprint(payload));
    expect(makePendingSubmission(
      { ...payload, message: 'Different content' },
      '00000000-0000-4000-8000-000000000002',
    ).fingerprint).not.toBe(submission.fingerprint);
  });

  it('recovers persisted submissions and removes only the matching key', () => {
    const storage = new MemoryStorage();
    const first = makePendingSubmission(payload, '00000000-0000-4000-8000-000000000001');
    const second: PendingNotificationSubmission = {
      ...makePendingSubmission({ ...payload, title: 'Another campaign' }, '00000000-0000-4000-8000-000000000002'),
      state: 'uncertain',
    };
    const finalizable: PendingNotificationSubmission = {
      ...makePendingSubmission({ ...payload, title: 'Terminal campaign' }, '00000000-0000-4000-8000-000000000003'),
      state: 'finalizable',
    };
    savePendingSubmissions(storage, [first, second, finalizable]);

    expect(readPendingSubmissions(storage)).toEqual([first, second, finalizable]);
    expect(clearPendingSubmission(storage, first.key)).toBe(true);
    expect(readPendingSubmissions(storage)).toEqual([second, finalizable]);
  });

  it('keeps independent tab stores separate and parses cross-tab change signals', () => {
    const firstTab = new MemoryStorage();
    const secondTab = new MemoryStorage();
    const first = makePendingSubmission(payload, '00000000-0000-4000-8000-000000000001');
    const second = makePendingSubmission(
      { ...payload, title: 'Another tab' },
      '00000000-0000-4000-8000-000000000002',
    );
    savePendingSubmissions(firstTab, [first]);
    savePendingSubmissions(secondTab, [second]);

    publishSubmissionStorageEvent(firstTab, first.key, 'tab-one');
    const rawEvent = firstTab.getItem('cosmozpay.admin.notifications.submissionEvent');
    expect(parseSubmissionStorageEvent(rawEvent)).toMatchObject({
      key: first.key,
      source: 'tab-one',
      action: 'updated',
    });
    expect(readPendingSubmissions(secondTab)).toEqual([second]);
    expect(parseSubmissionStorageEvent('{invalid')).toBeNull();
  });
});
