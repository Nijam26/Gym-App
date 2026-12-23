import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import type { AppSettings, PaymentView } from '@shared/types';
import { formatDate, formatDateTime, formatTime } from '@shared/dates';
import { formatMoney } from '@shared/money';
import { paymentMethodLabel } from '../../lib/format';
import { Button } from '../ui/Button';

export function ReceiptModal({
  payment,
  settings,
  open,
  onClose
}: {
  payment: PaymentView | null;
  settings: AppSettings | null;
  open: boolean;
  onClose: () => void;
}) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  if (!open || !payment) return null;

  const gymName = settings?.gymName || 'GYMFlow';
  const now = new Date();
  const nowIso = now.toISOString();

  return createPortal(
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCloseRef.current();
      }}
    >
      <section className="receipt-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="receipt-modal__bar">
          <div>
            <h2 className="modal__title" id={titleId}>
              Payment receipt
            </h2>
            <p className="receipt-modal__sub">{payment.receiptNumber}</p>
          </div>
          <div className="receipt-modal__bar-actions">
            <Button
              variant="secondary"
              size="sm"
              icon={<Printer size={14} aria-hidden="true" />}
              onClick={() => window.print()}
            >
              Print
            </Button>
            <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close receipt">
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </header>
        <div className="receipt-modal__scroll">
          <div className="receipt receipt-print">
            <div className="receipt__gym">
              <h3 className="receipt__gym-name">{gymName}</h3>
              {settings?.gymAddress ? <p>{settings.gymAddress}</p> : null}
              {settings?.gymPhone || settings?.gymEmail ? (
                <p>{[settings?.gymPhone, settings?.gymEmail].filter(Boolean).join(' · ')}</p>
              ) : null}
            </div>
            <div className="receipt__meta">
              <div>
                <span>Receipt no.</span>
                <strong>{payment.receiptNumber}</strong>
              </div>
              <div>
                <span>Payment date</span>
                <strong>{formatDate(payment.paidAt)}</strong>
              </div>
              <div>
                <span>Time</span>
                <strong>{formatTime(payment.paidAt)}</strong>
              </div>
            </div>
            <div className="receipt__member">
              <div>
                <span>Received from</span>
                <strong>{payment.memberName}</strong>
              </div>
              <div>
                <span>Member ID</span>
                <strong>{payment.memberCode}</strong>
              </div>
            </div>
            <table className="receipt__table">
              <thead>
                <tr>
                  <th>Applied to</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {payment.allocations.map((allocation) => (
                  <tr key={allocation.id}>
                    <td>
                      <strong>{allocation.planName}</strong>
                      <span>
                        {formatDate(allocation.periodStart)} — {formatDate(allocation.periodEnd)}
                      </span>
                    </td>
                    <td className="num">{formatMoney(allocation.amountPaisa)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="receipt__total">
              <span>Total received</span>
              <strong>{formatMoney(payment.amountPaisa)}</strong>
            </div>
            <div className="receipt__meta receipt__meta--payment">
              <div>
                <span>Method</span>
                <strong>{paymentMethodLabel(payment.method)}</strong>
              </div>
              <div>
                <span>Reference</span>
                <strong>{payment.referenceNumber ?? '—'}</strong>
              </div>
              <div>
                <span>Received by</span>
                <strong>{payment.createdByName}</strong>
              </div>
            </div>
            {payment.notes ? (
              <p className="receipt__note">
                <span>Note:</span> {payment.notes}
              </p>
            ) : null}
            <div className="receipt__footer">
              {settings?.receiptFooter || 'Thank you for training with us.'}
              <span>Printed {formatDateTime(nowIso)}</span>
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body
  );
}
