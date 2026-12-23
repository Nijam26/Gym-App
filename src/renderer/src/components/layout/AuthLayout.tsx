import type { ReactNode } from 'react';
import { CalendarCheck, ShieldCheck, WalletCards } from 'lucide-react';
import { Brand } from '../ui/Brand';
import { ThemeToggle } from '../ui/ThemeToggle';

export function AuthLayout({
  title,
  subtitle,
  children
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-shell">
      <aside className="auth-story">
        <Brand subtitle="Gym operations" className="brand--auth" />
        <div className="auth-story__body">
          <div className="auth-story__eyebrow">GYM OPERATIONS, SIMPLIFIED</div>
          <h1 className="auth-story__title">
            Run the gym.
            <span>Not the paperwork.</span>
          </h1>
          <p className="auth-story__copy">
            Memberships, payments, attendance and reports in one focused workspace — built for the front desk and
            the back office.
          </p>
          <ul className="auth-story__points">
            <li>
              <CalendarCheck size={17} aria-hidden="true" />
              <span>Check members in without waiting on paperwork</span>
            </li>
            <li>
              <WalletCards size={17} aria-hidden="true" />
              <span>Collect dues and print receipts in seconds</span>
            </li>
            <li>
              <ShieldCheck size={17} aria-hidden="true" />
              <span>Your gym's data stays on this computer</span>
            </li>
          </ul>
        </div>
        <div className="auth-story__footer">
          <span className="auth-story__dot" aria-hidden="true" />
          Local-first · Works offline · SQLite database
        </div>
      </aside>
      <main className="auth-panel">
        <div className="auth-panel__top">
          <ThemeToggle />
        </div>
        <div className="auth-card">
          <div className="auth-card__mobile-brand">
            <Brand subtitle="Gym operations" />
          </div>
          <h2 className="auth-card__title">{title}</h2>
          <p className="auth-card__subtitle">{subtitle}</p>
          {children}
        </div>
      </main>
    </div>
  );
}
