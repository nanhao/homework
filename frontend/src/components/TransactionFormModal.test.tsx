import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Transaction } from '../types';
import { TransactionFormModal } from './TransactionFormModal';

const existingTransaction: Transaction = {
  id: '1934567890123456789',
  referenceNo: 'REF-OLD',
  sourceAccount: 'ACC-1',
  targetAccount: 'ACC-2',
  amount: 250.75,
  type: 'TRANSFER',
  status: 'PENDING',
  createdAt: '2026-12-18T00:00:00Z',
  updatedAt: '2026-12-18T00:00:00Z',
  version: 0,
};

function renderCreateModal() {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  render(<TransactionFormModal mode="create" submitting={false} onSubmit={onSubmit} onCancel={onCancel} />);
  return { onSubmit, onCancel };
}

async function fillRequiredFields(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText('Reference No'), 'REF-1');
  await user.type(screen.getByLabelText('Source Account'), 'ACC-1');
  await user.type(screen.getByLabelText('Target Account'), 'ACC-2');
  await user.type(screen.getByLabelText('Amount'), '100.50');
}

describe('TransactionFormModal', () => {
  it('shows validation errors and does not submit when fields are empty', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderCreateModal();

    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(screen.getByText('Reference number is required')).toBeInTheDocument();
    expect(screen.getByText('Source account is required')).toBeInTheDocument();
    expect(screen.getByText('Target account is required for transfer transactions')).toBeInTheDocument();
    expect(screen.getByText('Amount is required')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects amounts with more than two decimals', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderCreateModal();

    await fillRequiredFields(user);
    const amountInput = screen.getByLabelText('Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '12.345');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(screen.getByText('Enter a positive amount with up to 2 decimal places')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('rejects zero and negative amounts', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderCreateModal();

    await fillRequiredFields(user);
    const amountInput = screen.getByLabelText('Amount');
    await user.clear(amountInput);
    await user.type(amountInput, '0');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getByText('Amount must be greater than zero')).toBeInTheDocument();

    await user.clear(amountInput);
    await user.type(amountInput, '-5');
    await user.click(screen.getByRole('button', { name: 'Create' }));
    expect(screen.getByText('Enter a positive amount with up to 2 decimal places')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('submits a valid create payload', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderCreateModal();

    await fillRequiredFields(user);
    await user.selectOptions(screen.getByLabelText('Type'), 'PAYMENT');
    await user.selectOptions(screen.getByLabelText('Status'), 'COMPLETED');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(onSubmit).toHaveBeenCalledWith({
      referenceNo: 'REF-1',
      sourceAccount: 'ACC-1',
      targetAccount: 'ACC-2',
      amount: '100.50',
      type: 'PAYMENT',
      status: 'COMPLETED',
    });
  });

  it('disables the target account for deposit and submits it blank', async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderCreateModal();

    await user.type(screen.getByLabelText('Reference No'), 'REF-2');
    await user.type(screen.getByLabelText('Source Account'), 'ACC-1');
    await user.selectOptions(screen.getByLabelText('Type'), 'DEPOSIT');

    expect(screen.getByLabelText('Target Account')).toBeDisabled();

    await user.type(screen.getByLabelText('Amount'), '50');
    await user.click(screen.getByRole('button', { name: 'Create' }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'DEPOSIT', targetAccount: '' }));
  });

  it('locks referenceNo in edit mode and submits the updated values', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <TransactionFormModal
        mode="edit"
        initial={existingTransaction}
        submitting={false}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Edit Transaction' })).toBeInTheDocument();
    const referenceInput = screen.getByLabelText('Reference No');
    expect(referenceInput).toHaveValue('REF-OLD');
    expect(referenceInput).toBeDisabled();

    const amountInput = screen.getByLabelText('Amount');
    expect(amountInput).toHaveValue('250.75');
    await user.clear(amountInput);
    await user.type(amountInput, '300');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ referenceNo: 'REF-OLD', amount: '300' }));
  });

  it('calls onCancel when Cancel is clicked', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderCreateModal();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledOnce();
  });
});
