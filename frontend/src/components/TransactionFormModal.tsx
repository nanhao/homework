import { useState, type FormEvent } from 'react';
import {
    TRANSACTION_STATUSES,
    TRANSACTION_TYPES,
    type Transaction,
    type TransactionFormValues,
    type TransactionStatus,
    type TransactionType,
} from '../types';
import { validateTransactionForm, type TransactionFormErrors } from '../utils/validation';

interface TransactionFormModalProps {
  mode: 'create' | 'edit';
  initial?: Transaction;
  submitting: boolean;
  onSubmit: (values: TransactionFormValues) => void;
  onCancel: () => void;
}

const EMPTY_VALUES: TransactionFormValues = {
  referenceNo: '',
  sourceAccount: '',
  targetAccount: '',
  amount: '',
  type: 'TRANSFER',
  status: 'PENDING',
};

function toFormValues(transaction?: Transaction): TransactionFormValues {
  if (!transaction) {
    return EMPTY_VALUES;
  }
  return {
    referenceNo: transaction.referenceNo,
    sourceAccount: transaction.sourceAccount,
    targetAccount: transaction.targetAccount ?? '',
    amount: String(transaction.amount),
    type: transaction.type,
    status: transaction.status,
  };
}

/** Shared create/edit form. Edit mode locks referenceNo because it is immutable after creation. */
export function TransactionFormModal({ mode, initial, submitting, onSubmit, onCancel }: TransactionFormModalProps) {
  const [values, setValues] = useState<TransactionFormValues>(() => toFormValues(initial));
  const [errors, setErrors] = useState<TransactionFormErrors>({});

  const targetDisabled = values.type === 'DEPOSIT' || values.type === 'WITHDRAWAL';

  function handleChange<K extends keyof TransactionFormValues>(field: K, value: TransactionFormValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = { ...values, targetAccount: targetDisabled ? '' : values.targetAccount };
    const validationErrors = validateTransactionForm(candidate);
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) {
      return;
    }
    onSubmit(candidate);
  }

  const title = mode === 'create' ? 'New Transaction' : 'Edit Transaction';
  const submitLabel = mode === 'create' ? 'Create' : 'Save changes';

  return (
    <div className="modal-backdrop">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="transaction-form-title">
        <h2 id="transaction-form-title">{title}</h2>
        <form onSubmit={handleSubmit} noValidate>
          <div className="form-grid">
            <div className="form-field">
              <label htmlFor="referenceNo">Reference No</label>
              <input
                id="referenceNo"
                name="referenceNo"
                value={values.referenceNo}
                disabled={mode === 'edit'}
                onChange={(event) => handleChange('referenceNo', event.target.value)}
                aria-invalid={errors.referenceNo ? true : undefined}
              />
              {errors.referenceNo && <span className="field-error">{errors.referenceNo}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="sourceAccount">Source Account</label>
              <input
                id="sourceAccount"
                name="sourceAccount"
                value={values.sourceAccount}
                onChange={(event) => handleChange('sourceAccount', event.target.value)}
                aria-invalid={errors.sourceAccount ? true : undefined}
              />
              {errors.sourceAccount && <span className="field-error">{errors.sourceAccount}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="targetAccount">Target Account</label>
              <input
                id="targetAccount"
                name="targetAccount"
                value={targetDisabled ? '' : values.targetAccount}
                disabled={targetDisabled}
                onChange={(event) => handleChange('targetAccount', event.target.value)}
                aria-invalid={errors.targetAccount ? true : undefined}
              />
              {errors.targetAccount && <span className="field-error">{errors.targetAccount}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="amount">Amount</label>
              <input
                id="amount"
                name="amount"
                inputMode="decimal"
                placeholder="0.00"
                value={values.amount}
                onChange={(event) => handleChange('amount', event.target.value)}
                aria-invalid={errors.amount ? true : undefined}
              />
              {errors.amount && <span className="field-error">{errors.amount}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="type">Type</label>
              <select
                id="type"
                name="type"
                value={values.type}
                onChange={(event) => handleChange('type', event.target.value as TransactionType)}
              >
                {TRANSACTION_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="status">Status</label>
              <select
                id="status"
                name="status"
                value={values.status}
                onChange={(event) => handleChange('status', event.target.value as TransactionStatus)}
              >
                {TRANSACTION_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="form-actions">
            <button type="button" onClick={onCancel} disabled={submitting}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={submitting}>
              {submitting ? 'Saving…' : submitLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
