import type {
    ErrorResponse,
    ListTransactionsResponse,
    TransactionFormValues,
} from '../types';

const TRANSACTIONS_URL = '/transactions';

/** Error raised for non-2xx responses, carrying the backend status and message. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  if (!response.ok) {
    throw new ApiError(response.status, await readErrorMessage(response));
  }
  // Mutations return 200 with an empty body, so only parse when content exists.
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as Partial<ErrorResponse>;
    if (typeof body.message === 'string' && body.message.length > 0) {
      return body.message;
    }
  } catch {
    // Fall through to the status text when the body is not a JSON error payload.
  }
  return response.statusText || `Request failed with status ${response.status}`;
}

function toFields(values: TransactionFormValues) {
  return {
    sourceAccount: values.sourceAccount.trim(),
    targetAccount: values.targetAccount.trim() || null,
    amount: values.amount.trim(),
    type: values.type,
    status: values.status,
  };
}

function toPayload(values: TransactionFormValues) {
  return {
    referenceNo: values.referenceNo.trim(),
    ...toFields(values),
  };
}

/** Fetches one page of transactions using the backend `start`/`pageSize` contract. */
export function listTransactions(start: number, pageSize: number): Promise<ListTransactionsResponse> {
  const params = new URLSearchParams({ start: String(start), pageSize: String(pageSize) });
  return request<ListTransactionsResponse>(`${TRANSACTIONS_URL}?${params.toString()}`);
}

/** Creates a transaction; the backend rejects duplicate reference numbers with 409. */
export function createTransaction(values: TransactionFormValues): Promise<void> {
  return request<void>(TRANSACTIONS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(toPayload(values)),
  });
}

/** Modifies an existing transaction; referenceNo is immutable and never sent. The version read with the row acts as an optimistic lock. */
export function modifyTransaction(id: string, values: TransactionFormValues, version: number): Promise<void> {
  return request<void>(TRANSACTIONS_URL, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    // referenceNo is immutable after creation, so PATCH never sends it.
    body: JSON.stringify({ id, version, ...toFields(values) }),
  });
}

/** Deletes the transaction with the given id. */
export function deleteTransaction(id: string): Promise<void> {
  return request<void>(`${TRANSACTIONS_URL}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
