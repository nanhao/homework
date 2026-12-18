import { useEffect } from 'react';

/** Notification shown by {@link Toast} with a visual kind and display text. */
export interface ToastMessage {
  kind: 'success' | 'error';
  text: string;
}

interface ToastProps {
  message: ToastMessage;
  onDismiss: () => void;
}

/** Auto-dismissing notification for mutation results and API errors. */
export function Toast({ message, onDismiss }: ToastProps) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 4000);
    return () => clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div className={`toast toast-${message.kind}`} role={message.kind === 'error' ? 'alert' : 'status'}>
      {message.text}
    </div>
  );
}
