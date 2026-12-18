import type { TransactionFormValues } from '../types';

/** Per-field validation messages for the transaction form; absent keys are valid. */
export interface TransactionFormErrors {
  referenceNo?: string;
  sourceAccount?: string;
  targetAccount?: string;
  amount?: string;
}

const AMOUNT_PATTERN = /^\d+(\.\d{1,2})?$/;

/**
 * Validates the transaction form before it is sent to the backend.
 * Returns a map of field name to error message; empty when the form is valid.
 */
export function validateTransactionForm(values: TransactionFormValues): TransactionFormErrors {
  const errors: TransactionFormErrors = {};

  if (!values.referenceNo.trim()) {
    errors.referenceNo = 'Reference number is required';
  }
  if (!values.sourceAccount.trim()) {
    errors.sourceAccount = 'Source account is required';
  }
  if ((values.type === 'TRANSFER' || values.type === 'PAYMENT') && !values.targetAccount.trim()) {
    errors.targetAccount = `Target account is required for ${values.type.toLowerCase()} transactions`;
  }

  const amount = values.amount.trim();
  if (!amount) {
    errors.amount = 'Amount is required';
  } else if (!AMOUNT_PATTERN.test(amount)) {
    errors.amount = 'Enter a positive amount with up to 2 decimal places';
  } else if (Number(amount) <= 0) {
    errors.amount = 'Amount must be greater than zero';
  }

  return errors;
}
