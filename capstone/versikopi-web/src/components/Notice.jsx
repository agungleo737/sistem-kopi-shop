import { useEffect } from 'react';

export default function Notice({ notice, onDismiss }) {
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => onDismiss(null), 4000);
    return () => clearTimeout(timer);
  }, [notice, onDismiss]);

  if (!notice) return null;
  const isError = notice.type === 'error';
  return (
    <div className="toast-root">
      <div className={isError ? 'toast error' : 'toast success'} role={isError ? 'alert' : 'status'}>
        {notice.text}
      </div>
    </div>
  );
}
