import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import type { ErrorResponse, ListTransactionsResponse, Transaction } from './types';

interface FakeServer {
  transactions: Transaction[];
  nextId: number;
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 409 ? 'Conflict' : status === 404 ? 'Not Found' : 'OK',
    text: async () => (body === undefined ? '' : JSON.stringify(body)),
    json: async () => body,
  } as Response;
}

function errorResponse(status: number, error: string, message: string): Response {
  const body: ErrorResponse = { status, error, message, timestamp: '2026-12-18T00:00:00Z' };
  return jsonResponse(body, status);
}

/** Minimal in-memory imitation of the Spring Boot API for App-level flow tests. */
function createFakeFetch(server: FakeServer) {
  return vi.fn(async (input: string, init?: RequestInit): Promise<Response> => {
    const url = new URL(input, 'http://localhost');
    const method = init?.method ?? 'GET';

    if (method === 'GET' && url.pathname === '/transactions') {
      const start = Number(url.searchParams.get('start') ?? '0');
      const pageSize = Number(url.searchParams.get('pageSize') ?? '0');
      const response: ListTransactionsResponse = {
        data: server.transactions.slice(start, start + pageSize),
        total: server.transactions.length,
      };
      return jsonResponse(response);
    }

    if (method === 'POST' && url.pathname === '/transactions') {
      const payload = JSON.parse(String(init?.body));
      if (server.transactions.some((transaction) => transaction.referenceNo === payload.referenceNo)) {
        return errorResponse(409, 'Conflict', 'Transaction with the same reference number already exists');
      }
      server.transactions.unshift({
        id: String(server.nextId++),
        referenceNo: payload.referenceNo,
        sourceAccount: payload.sourceAccount,
        targetAccount: payload.targetAccount,
        amount: Number(payload.amount),
        type: payload.type,
        status: payload.status,
        createdAt: '2026-12-18T00:00:00Z',
        updatedAt: '2026-12-18T00:00:00Z',
        version: 0,
      });
      return jsonResponse(undefined);
    }

    if (method === 'PATCH' && url.pathname === '/transactions') {
      const payload = JSON.parse(String(init?.body));
      const index = server.transactions.findIndex((transaction) => transaction.id === payload.id);
      if (index === -1) {
        return errorResponse(404, 'Not Found', 'Transaction not found');
      }
      const original = server.transactions[index];
      if (payload.version !== original.version) {
        return errorResponse(409, 'Conflict', 'Transaction was modified by another request; reload and retry');
      }
      server.transactions[index] = {
        ...original,
        ...payload,
        amount: Number(payload.amount),
        version: original.version + 1,
      };
      return jsonResponse(undefined);
    }

    if (method === 'DELETE' && url.pathname.startsWith('/transactions/')) {
      const id = decodeURIComponent(url.pathname.slice('/transactions/'.length));
      const index = server.transactions.findIndex((transaction) => transaction.id === id);
      if (index === -1) {
        return errorResponse(404, 'Not Found', 'Transaction not found');
      }
      server.transactions.splice(index, 1);
      return jsonResponse(undefined);
    }

    return errorResponse(404, 'Not Found', 'Not found');
  });
}

function makeTransaction(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: '1934567890123456789',
    referenceNo: 'REF-20261218-0001',
    sourceAccount: 'ACC-001',
    targetAccount: 'ACC-002',
    amount: 250.75,
    type: 'TRANSFER',
    status: 'PENDING',
    createdAt: '2026-12-18T00:00:00Z',
    updatedAt: '2026-12-18T00:00:00Z',
    version: 0,
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App', () => {
  it('renders transactions and creates a new one', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    vi.stubGlobal('fetch', createFakeFetch(server));

    render(<App />);

    expect(await screen.findByText('REF-20261218-0001')).toBeInTheDocument();
    expect(screen.getByText('ACC-001 → ACC-002')).toBeInTheDocument();
    expect(screen.getByText('250.75')).toBeInTheDocument();
    expect(screen.getByText('1 transaction recorded')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New Transaction' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reference No'), 'REF-NEW-0002');
    await user.type(within(dialog).getByLabelText('Source Account'), 'ACC-010');
    await user.type(within(dialog).getByLabelText('Target Account'), 'ACC-020');
    await user.type(within(dialog).getByLabelText('Amount'), '99.99');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(await screen.findByText('Transaction created')).toBeInTheDocument();
    expect(await screen.findByText('REF-NEW-0002')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText('2 transactions recorded')).toBeInTheDocument();
    expect(server.transactions).toHaveLength(2);
  });

  it('edits an existing transaction without changing referenceNo', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    vi.stubGlobal('fetch', createFakeFetch(server));

    render(<App />);
    await screen.findByText('REF-20261218-0001');

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    const referenceInput = within(dialog).getByLabelText('Reference No');
    expect(referenceInput).toHaveValue('REF-20261218-0001');
    expect(referenceInput).toBeDisabled();

    const amountInput = within(dialog).getByLabelText('Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '300');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Transaction updated')).toBeInTheDocument();
    expect(await screen.findByText('300.00')).toBeInTheDocument();
    expect(server.transactions[0].referenceNo).toBe('REF-20261218-0001');
    expect(server.transactions[0].amount).toBe(300);
    expect(server.transactions[0].version).toBe(1);
  });

  it('shows a conflict error and keeps the form open when the row changed meanwhile', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    vi.stubGlobal('fetch', createFakeFetch(server));

    render(<App />);
    await screen.findByText('REF-20261218-0001');

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    const dialog = screen.getByRole('dialog');
    // Another client modifies the row after the form was opened at version 0.
    server.transactions[0] = { ...server.transactions[0], amount: 999, version: 1 };

    const amountInput = within(dialog).getByLabelText('Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '300');
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('Transaction was modified by another request; reload and retry'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(server.transactions[0].amount).toBe(999);
    expect(server.transactions[0].version).toBe(1);
  });

  it('deletes a transaction after confirmation', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    vi.stubGlobal('fetch', createFakeFetch(server));

    render(<App />);
    await screen.findByText('REF-20261218-0001');

    await user.click(screen.getByRole('button', { name: 'Delete' }));
    const confirmDialog = screen.getByRole('alertdialog');
    expect(within(confirmDialog).getByText(/REF-20261218-0001/)).toBeInTheDocument();

    await user.click(within(confirmDialog).getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Transaction REF-20261218-0001 deleted')).toBeInTheDocument();
    expect(await screen.findByText(/No transactions yet/)).toBeInTheDocument();
    expect(server.transactions).toHaveLength(0);
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('shows the backend error message and keeps the form open on duplicate reference', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    vi.stubGlobal('fetch', createFakeFetch(server));

    render(<App />);
    await screen.findByText('REF-20261218-0001');

    await user.click(screen.getByRole('button', { name: 'New Transaction' }));
    const dialog = screen.getByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reference No'), 'REF-20261218-0001');
    await user.type(within(dialog).getByLabelText('Source Account'), 'ACC-010');
    await user.type(within(dialog).getByLabelText('Target Account'), 'ACC-020');
    await user.type(within(dialog).getByLabelText('Amount'), '10');
    await user.click(within(dialog).getByRole('button', { name: 'Create' }));

    expect(
      await screen.findByText('Transaction with the same reference number already exists'),
    ).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(server.transactions).toHaveLength(1);
  });

  it('shows an error banner with retry when loading fails', async () => {
    const user = userEvent.setup();
    const server: FakeServer = { transactions: [makeTransaction()], nextId: 1000 };
    const fakeFetch = createFakeFetch(server);
    let failNext = true;
    const flakyFetch = vi.fn(async (input: string, init?: RequestInit) => {
      if (failNext && (init?.method ?? 'GET') === 'GET') {
        failNext = false;
        throw new Error('Network error');
      }
      return fakeFetch(input, init);
    });
    vi.stubGlobal('fetch', flakyFetch);

    render(<App />);

    expect(await screen.findByText('Network error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('REF-20261218-0001')).toBeInTheDocument();
    expect(screen.queryByText('Network error')).not.toBeInTheDocument();
  });
});
