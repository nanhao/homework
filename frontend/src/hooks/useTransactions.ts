import { useCallback, useEffect, useState } from 'react';
import { listTransactions } from '../api/transactions';
import type { Transaction } from '../types';

/** State and pagination controls returned by {@link useTransactions}. */
export interface UseTransactionsResult {
  items: Transaction[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  error: string | null;
  setPage: (page: number) => void;
  setPageSize: (pageSize: number) => void;
  reload: () => void;
}

/**
 * Loads a page of transactions and keeps list state in sync with the
 * backend pagination parameters (offset `start` and `pageSize`).
 */
export function useTransactions(initialPageSize = 10): UseTransactionsResult {
  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSizeState] = useState(initialPageSize);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listTransactions(page * pageSize, pageSize)
      .then((response) => {
        if (cancelled) return;
        setItems(response.data);
        setTotal(response.total);
        setError(null);
        // If the current page is now past the end (e.g. the last row was deleted), step back.
        const lastPage = Math.max(0, Math.ceil(response.total / pageSize) - 1);
        if (page > lastPage) {
          setPage(lastPage);
        }
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'Failed to load transactions');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [page, pageSize, reloadToken]);

  const reload = useCallback(() => {
    setReloadToken((token) => token + 1);
  }, []);

  const changePageSize = useCallback((size: number) => {
    setPageSizeState(size);
    setPage(0);
  }, []);

  return {
    items,
    total,
    page,
    pageSize,
    loading,
    error,
    setPage,
    setPageSize: changePageSize,
    reload,
  };
}
