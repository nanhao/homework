import type { Transaction } from '../types';
import { formatAmount, formatDateTime } from '../utils/format';

interface TransactionTableProps {
  transactions: Transaction[];
  onEdit: (transaction: Transaction) => void;
  onDelete: (transaction: Transaction) => void;
}

/** Read-only table of the current transaction page with edit/delete actions. */
export function TransactionTable({ transactions, onEdit, onDelete }: TransactionTableProps) {
  return (
    <div className="table-wrapper">
      <table className="transaction-table">
        <thead>
          <tr>
            <th>ID</th>
            <th>Reference No</th>
            <th>Type</th>
            <th>Status</th>
            <th>Source → Target</th>
            <th className="align-right">Amount</th>
            <th>Created At</th>
            <th>Updated At</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td className="mono ellipsis" title={transaction.id}>
                {transaction.id}
              </td>
              <td className="mono">{transaction.referenceNo}</td>
              <td>
                <span className={`badge badge-type-${transaction.type.toLowerCase()}`}>{transaction.type}</span>
              </td>
              <td>
                <span className={`badge badge-status-${transaction.status.toLowerCase()}`}>{transaction.status}</span>
              </td>
              <td className="mono">
                {transaction.sourceAccount}
                {transaction.targetAccount ? ` → ${transaction.targetAccount}` : ''}
              </td>
              <td className="align-right mono">{formatAmount(transaction.amount)}</td>
              <td>{formatDateTime(transaction.createdAt)}</td>
              <td>{formatDateTime(transaction.updatedAt)}</td>
              <td className="actions">
                <button type="button" onClick={() => onEdit(transaction)}>
                  Edit
                </button>
                <button type="button" className="danger" onClick={() => onDelete(transaction)}>
                  Delete
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
