import { useEffect, useMemo, useState } from 'react';
import AdminFeedback, { presentAdminError, type AdminErrorPresentation } from '../components/AdminFeedback';
import AdminLoadingState from '../components/AdminLoadingState';
import AdminPageHeader from '../components/AdminPageHeader';
import {
  fetchSupportAssignees,
  fetchSupportTickets,
  replyToSupportTicket,
  type SupportAssignee,
  type SupportFilters,
  type SupportPriority,
  type SupportStatus,
  type SupportTicket,
  updateSupportTicket,
} from '../services/adminSupport';

const initialFilters: SupportFilters = { page: 1, page_size: 10 };

function SupportPage() {
  const [filters, setFilters] = useState<SupportFilters>(initialFilters);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<AdminErrorPresentation | null>(null);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [pendingUpdate, setPendingUpdate] = useState<string | null>(null);
  const [assignees, setAssignees] = useState<SupportAssignee[]>([]);
  const [assigneesLoading, setAssigneesLoading] = useState(true);
  const [assigneeError, setAssigneeError] = useState<AdminErrorPresentation | null>(null);
  const [assigneeRefreshVersion, setAssigneeRefreshVersion] = useState(0);
  const [assignmentSelection, setAssignmentSelection] = useState('');
  const [assignmentUpdating, setAssignmentUpdating] = useState(false);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyMode, setReplyMode] = useState<'customer' | 'internal'>('customer');
  const [replying, setReplying] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    fetchSupportTickets(filters)
      .then((data) => {
        if (!active) return;
        setTickets(data.items);
        setTotalPages(Math.max(1, data.total_pages || 1));
        setSelectedTicket((current) => current && data.items.some((item) => item.id === current.id) ? current : (data.items[0] ?? null));
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setError(presentAdminError(requestError, 'Support tickets could not be loaded.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, refreshVersion]);

  useEffect(() => {
    let active = true;
    setAssigneesLoading(true);
    fetchSupportAssignees()
      .then((items) => {
        if (active) setAssignees(items);
      })
      .catch((requestError: unknown) => {
        if (active) {
          setAssigneeError(presentAdminError(requestError, 'Eligible administrators could not be loaded.'));
        }
      })
      .finally(() => {
        if (active) setAssigneesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [assigneeRefreshVersion]);

  useEffect(() => {
    setAssignmentSelection('');
  }, [selectedTicket?.id]);

  const selectedSummary = useMemo(
    () => selectedTicket ? `${selectedTicket.messages.length} messages` : 'No ticket selected',
    [selectedTicket],
  );

  const updateFilter = (key: keyof SupportFilters, value: string | number | undefined) => {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  };

  async function handleStatusChange(ticketId: string, status: SupportStatus) {
    setPendingUpdate(ticketId);
    setError(null);
    try {
      const updated = await updateSupportTicket(ticketId, { status });
      setTickets((current) => current.map((item) => item.id === ticketId ? updated : item));
      setSelectedTicket((current) => current && current.id === ticketId ? updated : current);
    } catch (requestError) {
      setError(presentAdminError(requestError, 'The ticket status could not be updated. Try again.'));
    } finally {
      setPendingUpdate(null);
    }
  }

  async function handlePriorityChange(ticketId: string, priority: SupportPriority) {
    setPendingUpdate(ticketId);
    setError(null);
    try {
      const updated = await updateSupportTicket(ticketId, { priority });
      setTickets((current) => current.map((item) => item.id === ticketId ? updated : item));
      setSelectedTicket((current) => current && current.id === ticketId ? updated : current);
    } catch (requestError) {
      setError(presentAdminError(requestError, 'The ticket priority could not be updated. Try again.'));
    } finally {
      setPendingUpdate(null);
    }
  }

  async function saveAssignment(assigneeId: string | null) {
    if (!selectedTicket || assignmentUpdating) return;
    const ticketId = selectedTicket.id;
    setAssignmentUpdating(true);
    setAssigneeError(null);
    try {
      const updated = await updateSupportTicket(ticketId, { assignee_id: assigneeId });
      setTickets((current) => current.map((item) => item.id === updated.id ? updated : item));
      setSelectedTicket((current) => current?.id === ticketId ? updated : current);
      setAssignmentSelection('');
    } catch (requestError) {
      setAssigneeError(presentAdminError(requestError, 'The ticket assignment could not be updated. Try again.'));
    } finally {
      setAssignmentUpdating(false);
    }
  }

  async function handleReplySubmit() {
    if (!selectedTicket || !replyDraft.trim()) return;
    setReplying(true);
    setError(null);
    try {
      const updated = await replyToSupportTicket(selectedTicket.id, { content: replyDraft.trim(), is_internal: replyMode === 'internal' });
      setReplyDraft('');
      setReplyMode('customer');
      setTickets((current) => current.map((item) => item.id === selectedTicket.id ? updated : item));
      setSelectedTicket(updated);
    } catch (requestError) {
      setError(presentAdminError(requestError, 'The reply could not be sent. Check the conversation and try again.'));
    } finally {
      setReplying(false);
    }
  }

  return (
    <main className="admin-page support-page">
      <AdminPageHeader
        title="Customer Support"
        description="Review customer requests, coordinate assignments, and respond to support conversations."
        actions={<button type="button" onClick={() => setRefreshVersion((version) => version + 1)} disabled={loading}>Refresh</button>}
      />

      <section className="panel" aria-label="Support filters">
        <div className="support-filters">
          <label>
            Search
            <input
              aria-label="Search support tickets"
              value={filters.search ?? ''}
              onChange={(event) => updateFilter('search', event.target.value)}
            />
          </label>
          <label>
            Status
            <select value={filters.status ?? ''} onChange={(event) => updateFilter('status', event.target.value)}>
              <option value="">All</option>
              <option value="open">Open</option>
              <option value="in_progress">In progress</option>
              <option value="waiting_customer">Waiting customer</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          <label>
            Priority
            <select value={filters.priority ?? ''} onChange={(event) => updateFilter('priority', event.target.value)}>
              <option value="">All</option>
              <option value="low">Low</option>
              <option value="normal">Normal</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </label>
        </div>
      </section>

      {error && (
        <AdminFeedback
          kind="error"
          title="Support operation needs attention"
          message={error.message}
          diagnostic={error.diagnostic}
          onRetry={() => setRefreshVersion((version) => version + 1)}
        />
      )}

      {loading ? (
        <AdminLoadingState label="Loading support tickets…" />
      ) : tickets.length === 0 ? (
        <div className="panel admin-empty-state">
          <h2>No support tickets match the current filters.</h2>
          <p>No tickets match the current filters. Adjust the filters or check again later.</p>
        </div>
      ) : (
        <div className="support-ticket-layout">
          <section className="panel">
            <h2 className="section-title">Tickets</h2>
            <div className="admin-table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>User</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {tickets.map((ticket) => (
                    <tr key={ticket.id} className={selectedTicket?.id === ticket.id ? 'support-selected-ticket' : undefined} onClick={() => setSelectedTicket(ticket)}>
                      <td>{ticket.subject}</td>
                      <td>{ticket.user_name}</td>
                      <td>
                        <span className={`support-badge support-priority-${ticket.priority}`}>
                          {ticket.priority}
                        </span>
                      </td>
                      <td>
                        <span className={`support-badge support-status-${ticket.status}`}>
                          {ticket.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td>{new Date(ticket.updated_at).toLocaleString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="support-pagination">
              <button type="button" disabled={filters.page <= 1} onClick={() => setFilters((current) => ({ ...current, page: Math.max(1, current.page - 1) }))}>Previous</button>
              <span>Page {filters.page} of {totalPages}</span>
              <button type="button" disabled={filters.page >= totalPages} onClick={() => setFilters((current) => ({ ...current, page: current.page + 1 }))}>Next</button>
            </div>
          </section>

          <aside className="panel">
            {selectedTicket ? (
              <>
                <h2 className="section-title">{selectedTicket.subject}</h2>
                <p className="admin-secondary-text">{selectedTicket.user_name} · {selectedTicket.category}</p>
                <p><strong>Summary:</strong> {selectedSummary}</p>
                <div className="support-initial-message">
                  <strong>Initial customer message</strong>
                  <div>{selectedTicket.initial_message}</div>
                </div>

                <div className="support-ticket-controls">
                  <select value={selectedTicket.status} onChange={(event) => handleStatusChange(selectedTicket.id, event.target.value as SupportStatus)} disabled={pendingUpdate === selectedTicket.id}>
                    <option value="open">Open</option>
                    <option value="in_progress">In progress</option>
                    <option value="waiting_customer">Waiting customer</option>
                    <option value="resolved">Resolved</option>
                    <option value="closed">Closed</option>
                  </select>
                  <select value={selectedTicket.priority} onChange={(event) => handlePriorityChange(selectedTicket.id, event.target.value as SupportPriority)} disabled={pendingUpdate === selectedTicket.id}>
                    <option value="low">Low</option>
                    <option value="normal">Normal</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <section aria-label="Ticket assignment" className="support-detail-section">
                  <p><strong>Current assignee:</strong> {selectedTicket.assignee_name ?? 'Unassigned'}</p>
                  {assigneeError && (
                    <AdminFeedback
                      kind="error"
                      message={assigneeError.message}
                      diagnostic={assigneeError.diagnostic}
                      onRetry={() => setAssigneeRefreshVersion((version) => version + 1)}
                    />
                  )}
                  {assigneesLoading ? (
                    <p role="status" aria-live="polite">Loading eligible administrators…</p>
                  ) : (
                    <>
                      <label htmlFor="support-assignee">Assign to</label>
                      <select
                        id="support-assignee"
                        value={assignmentSelection}
                        onChange={(event) => setAssignmentSelection(event.target.value)}
                        disabled={assignmentUpdating || assignees.length === 0}
                      >
                        <option value="">Select an active administrator</option>
                        {assignees.map((assignee) => (
                          <option key={assignee.id} value={assignee.id}>{assignee.display_name}</option>
                        ))}
                      </select>
                      {assignees.length === 0 && !assigneeError && (
                        <p>No eligible active administrators are available.</p>
                      )}
                      <div className="support-assignment-actions">
                        <button
                          type="button"
                          onClick={() => void saveAssignment(assignmentSelection)}
                          disabled={
                            assignmentUpdating
                            || assigneesLoading
                            || !assignmentSelection
                            || assignmentSelection === selectedTicket.assignee_id
                          }
                        >
                          {assignmentUpdating ? 'Saving assignment…' : selectedTicket.assignee_id ? 'Reassign ticket' : 'Assign ticket'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveAssignment(null)}
                          disabled={assignmentUpdating || !selectedTicket.assignee_id}
                        >
                          Unassign
                        </button>
                      </div>
                    </>
                  )}
                </section>

                <div className="support-detail-section support-messages">
                  {selectedTicket.messages.map((message) => (
                    <div
                      key={message.id}
                      className={`support-message${message.is_internal ? ' is-internal' : message.sender_type === 'admin' ? ' is-admin' : ''}`}
                    >
                      <div className="support-message-heading">
                        <span>{message.sender_name}</span>
                        <span>
                          {message.is_internal ? 'Internal note' : message.sender_type === 'admin' ? 'Support reply' : 'Customer message'}
                        </span>
                      </div>
                      <div className="support-message-date">{new Date(message.created_at).toLocaleString()}</div>
                      <div className="support-message-content">{message.content}</div>
                    </div>
                  ))}
                </div>

                <div className="support-detail-section">
                  <h3 className="section-title support-reply-title">Send a reply</h3>
                  <div className="support-reply-mode">
                    <label htmlFor="reply-mode">Message type</label>
                    <select id="reply-mode" value={replyMode} onChange={(event) => setReplyMode(event.target.value as 'customer' | 'internal')}>
                      <option value="customer">Customer-visible reply</option>
                      <option value="internal">Internal note</option>
                    </select>
                  </div>
                  <textarea
                    value={replyDraft}
                    onChange={(event) => setReplyDraft(event.target.value)}
                    rows={4}
                    placeholder={replyMode === 'customer' ? 'Write a customer-visible reply…' : 'Write an internal admin note…'}
                    className="support-reply-input"
                  />
                  <div className="support-reply-actions">
                    <button type="button" onClick={handleReplySubmit} disabled={replying || !replyDraft.trim()}>
                      {replying ? 'Sending…' : replyMode === 'customer' ? 'Send reply' : 'Save internal note'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <p>Select a ticket to view the conversation.</p>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}

export default SupportPage;
