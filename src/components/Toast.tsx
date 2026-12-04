import React from 'react';

interface ToastProps {
  message: string;
  visible: boolean;
  variant: 'default' | 'error';
}

export const Toast: React.FC<ToastProps> = ({ message, visible, variant }) => {
  const classes = [
    'toast',
    visible ? '' : 'is-hidden',
    variant === 'error' ? 'toast-error' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} id="toast" role="status" aria-live="polite">
      {message}
    </div>
  );
};
