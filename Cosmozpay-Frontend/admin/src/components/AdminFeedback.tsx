export type AdminFeedbackKind = 'error' | 'success' | 'info';

export interface AdminErrorPresentation {
  message: string;
  diagnostic?: string;
}

interface AdminFeedbackProps {
  kind: AdminFeedbackKind;
  message: string;
  title?: string;
  diagnostic?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

const KNOWN_MESSAGES: Record<string, string> = {
  'configured provider record was not found':
    'This provider has not been configured yet. Configure the provider before starting catalogue synchronization.',
  'unknown provider':
    'Provider information is unavailable. Check the provider configuration and try again.',
  'unable to connect to the server. please try again.':
    'The Admin service could not be reached. Check your connection and try again.',
  'choose a customer product to map this discovery.':
    'Choose a customer product to map this discovery.',
  'enter a product code and name.':
    'Enter a product code and name.',
  'validity days must be a positive whole number.':
    'Validity days must be a positive whole number.',
};

function safeDiagnostic(value: string): string | undefined {
  const detail = value.trim();
  if (
    detail.length === 0
    || detail.length > 240
    || /[\r\n]|https?:\/\/|\b(password|token|secret|authorization|sql|database|traceback|stack trace|api.?key|smtp)\b/i.test(detail)
  ) {
    return undefined;
  }
  return detail;
}

export function presentAdminError(cause: unknown, fallback: string): AdminErrorPresentation {
  const raw = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
  const normalized = raw.replace(/\s+/g, ' ').trim();
  const mappedMessage = KNOWN_MESSAGES[normalized.toLowerCase()];
  const message = mappedMessage ?? fallback;
  const diagnostic = message === normalized ? undefined : safeDiagnostic(normalized);

  return {
    message,
    ...(diagnostic ? { diagnostic } : {}),
  };
}

function AdminFeedback({
  kind,
  message,
  title,
  diagnostic,
  onRetry,
  retryLabel = 'Try again',
}: AdminFeedbackProps) {
  const isError = kind === 'error';
  return (
    <div
      className={`admin-feedback is-${kind}`}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      <div className="admin-feedback-copy">
        {title && <strong>{title}</strong>}
        <p>{message}</p>
        {diagnostic && (
          <details>
            <summary>Diagnostic details</summary>
            <code>{diagnostic}</code>
          </details>
        )}
      </div>
      {onRetry && (
        <button type="button" className="admin-feedback-action" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export default AdminFeedback;
