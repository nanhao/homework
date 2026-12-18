import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Pagination } from './Pagination';

describe('Pagination', () => {
  it('shows the visible range and disables Previous on the first page', () => {
    render(<Pagination page={0} pageSize={10} total={42} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);

    expect(screen.getByText('Showing 1–10 of 42')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 5')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
  });

  it('disables Next on the last page and requests the previous page', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={4} pageSize={10} total={42} onPageChange={onPageChange} onPageSizeChange={vi.fn()} />);

    expect(screen.getByText('Showing 41–42 of 42')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous' }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it('requests the next page', async () => {
    const user = userEvent.setup();
    const onPageChange = vi.fn();
    render(<Pagination page={1} pageSize={10} total={42} onPageChange={onPageChange} onPageSizeChange={vi.fn()} />);

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(onPageChange).toHaveBeenCalledWith(2);
  });

  it('changes the page size', async () => {
    const user = userEvent.setup();
    const onPageSizeChange = vi.fn();
    render(<Pagination page={0} pageSize={10} total={42} onPageChange={vi.fn()} onPageSizeChange={onPageSizeChange} />);

    await user.selectOptions(screen.getByLabelText('Rows per page'), '20');
    expect(onPageSizeChange).toHaveBeenCalledWith(20);
  });

  it('renders an empty summary when there are no transactions', () => {
    render(<Pagination page={0} pageSize={10} total={0} onPageChange={vi.fn()} onPageSizeChange={vi.fn()} />);

    expect(screen.getByText('No transactions')).toBeInTheDocument();
    expect(screen.getByText('Page 1 of 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  });
});
