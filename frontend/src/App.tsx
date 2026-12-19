import { useCallback, useState } from 'react';
import { createTransaction, deleteTransaction, modifyTransaction } from './api/transactions';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Pagination } from './components/Pagination';
import { Toast, type ToastMessage } from './components/Toast';
import { TransactionFormModal } from './components/TransactionFormModal';
import { TransactionTable } from './components/TransactionTable';
import { useTransactions } from './hooks/useTransactions';
import type { Transaction, TransactionFormValues } from './types';

type FormState = { mode: 'create' } | { mode: 'edit'; transaction: Transaction };

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error ? cause.message : fallback;
}

/** Root page that wires the transaction list, create/edit modal, delete confirmation and pagination together. */
export default function App() {
  const { items, total, page, pageSize, loading, error, setPage, setPageSize, reload } = useTransactions();
  const [formState, setFormState] = useState<FormState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const dismissToast = useCallback(() => setToast(null), []);

  async function handleFormSubmit(values: TransactionFormValues) {
    setSubmitting(true);
    try {
      if (formState?.mode === 'edit') {
        await modifyTransaction(formState.transaction.id, values, formState.transaction.version);
        setToast({ kind: 'success', text: 'Transaction updated' });
      } else {
        await createTransaction(values);
        setToast({ kind: 'success', text: 'Transaction created' });
      }
      setFormState(null);
      reload();
    } catch (cause) {
      // Keep the modal open so the user can correct the input.
      setToast({ kind: 'error', text: errorMessage(cause, 'Failed to save transaction') });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) {
      return;
    }
    setSubmitting(true);
    try {
      await deleteTransaction(deleteTarget.id);
      setToast({ kind: 'success', text: `Transaction ${deleteTarget.referenceNo} deleted` });
      setDeleteTarget(null);
      reload();
    } catch (cause) {
      setToast({ kind: 'error', text: errorMessage(cause, 'Failed to delete transaction') });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Transaction Manager</h1>
          <p className="subtitle">
            {total} transaction{total === 1 ? '' : 's'} recorded
          </p>
        </div>
        <button type="button" className="primary" onClick={() => setFormState({ mode: 'create' })}>
          New Transaction
        </button>
      </header>

      {toast && <Toast message={toast} onDismiss={dismissToast} />}

      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" onClick={reload}>
            Retry
          </button>
        </div>
      )}

      <main>
        {loading && items.length === 0 ? (
          <p className="state-message">Loading transactions…</p>
        ) : items.length === 0 ? (
          <p className="state-message">No transactions yet. Create your first transaction to get started.</p>
        ) : (
          <TransactionTable
            transactions={items}
            onEdit={(transaction) => setFormState({ mode: 'edit', transaction })}
            onDelete={setDeleteTarget}
          />
        )}
      </main>

      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      {formState && (
        <TransactionFormModal
          mode={formState.mode}
          initial={formState.mode === 'edit' ? formState.transaction : undefined}
          submitting={submitting}
          onSubmit={handleFormSubmit}
          onCancel={() => setFormState(null)}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="Delete transaction"
          message={`Delete transaction ${deleteTarget.referenceNo}? This action cannot be undone.`}
          confirmLabel="Delete"
          submitting={submitting}
          onConfirm={handleDeleteConfirm}
          onCancel={() => setDeleteTarget(null)}
        />
      )}
    </div>
  );
}
