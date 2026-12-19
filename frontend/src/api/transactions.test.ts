import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ErrorResponse, ListTransactionsResponse, TransactionFormValues } from '../types';
import {
    ApiError,
    createTransaction,
    deleteTransaction,
    listTransactions,
    modifyTransaction,
} from './transactions';

function jsonResponse(body: unknown, status = 200, statusText = 'OK'): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    json: async () => body,
  } as Response;
}

const sampleValues: TransactionFormValues = {
  referenceNo: ' REF-1 ',
  sourceAccount: ' ACC-1 ',
  targetAccount: ' ACC-2 ',
  amount: '250.75',
  type: 'TRANSFER',
  status: 'PENDING',
};

describe('transactions api', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lists transactions with offset pagination params', async () => {
    const response: ListTransactionsResponse = { data: [], total: 0 };
    fetchMock.mockResolvedValue(jsonResponse(response));

    await expect(listTransactions(20, 10)).resolves.toEqual(response);
    expect(fetchMock).toHaveBeenCalledWith('/transactions?start=20&pageSize=10', undefined);
  });

  it('creates a transaction as JSON with trimmed fields', async () => {
    fetchMock.mockResolvedValue(jsonResponse(undefined));

    await createTransaction(sampleValues);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/transactions');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
    expect(JSON.parse(init.body)).toEqual({
      referenceNo: 'REF-1',
      sourceAccount: 'ACC-1',
      targetAccount: 'ACC-2',
      amount: '250.75',
      type: 'TRANSFER',
      status: 'PENDING',
    });
  });

  it('sends a null target account when blank', async () => {
    fetchMock.mockResolvedValue(jsonResponse(undefined));

    await createTransaction({ ...sampleValues, type: 'DEPOSIT', targetAccount: '  ' });

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body).targetAccount).toBeNull();
  });

  it('modifies a transaction without sending the immutable referenceNo', async () => {
    fetchMock.mockResolvedValue(jsonResponse(undefined));

    await modifyTransaction('1934567890123456789', sampleValues, 3);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/transactions');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({
      id: '1934567890123456789',
      version: 3,
      sourceAccount: 'ACC-1',
      targetAccount: 'ACC-2',
      amount: '250.75',
      type: 'TRANSFER',
      status: 'PENDING',
    });
  });

  it('deletes a transaction by path id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(undefined));

    await deleteTransaction('1934567890123456789');

    expect(fetchMock).toHaveBeenCalledWith('/transactions/1934567890123456789', { method: 'DELETE' });
  });

  it('throws ApiError carrying the backend message', async () => {
    const error: ErrorResponse = {
      status: 409,
      error: 'Conflict',
      message: 'Transaction with the same reference number already exists',
      timestamp: '2026-12-18T00:00:00Z',
    };
    fetchMock.mockResolvedValue(jsonResponse(error, 409, 'Conflict'));

    await expect(createTransaction(sampleValues)).rejects.toMatchObject({
      status: 409,
      message: error.message,
    });
  });

  it('falls back to status text when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
      statusText: 'Internal Server Error',
      json: async () => {
        throw new Error('not json');
      },
      text: async () => '',
    } as unknown as Response);

    const failure = await createTransaction(sampleValues).catch((cause: unknown) => cause);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({ status: 500, message: 'Internal Server Error' });
  });
});
