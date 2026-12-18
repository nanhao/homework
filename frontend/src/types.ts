export type TransactionType = 'DEPOSIT' | 'WITHDRAWAL' | 'TRANSFER' | 'PAYMENT';

export type TransactionStatus = 'PENDING' | 'COMPLETED' | 'FAILED' | 'REVERSED';

export const TRANSACTION_TYPES: TransactionType[] = ['DEPOSIT', 'WITHDRAWAL', 'TRANSFER', 'PAYMENT'];

export const TRANSACTION_STATUSES: TransactionStatus[] = ['PENDING', 'COMPLETED', 'FAILED', 'REVERSED'];

export interface Transaction {
  /** 64-bit id serialized as a string by the backend to avoid precision loss in JavaScript. */
  id: string;
  referenceNo: string;
  sourceAccount: string;
  targetAccount: string | null;
  amount: number;
  type: TransactionType;
  status: TransactionStatus;
  createdAt: string;
  updatedAt: string;
  version: number;
}

/** Raw form state; amount stays a string until submission to avoid floating point rounding. */
export interface TransactionFormValues {
  referenceNo: string;
  sourceAccount: string;
  targetAccount: string;
  amount: string;
  type: TransactionType;
  status: TransactionStatus;
}

export interface ListTransactionsResponse {
  data: Transaction[];
  total: number;
}

export interface ErrorResponse {
  status: number;
  error: string;
  message: string;
  timestamp: string;
}
