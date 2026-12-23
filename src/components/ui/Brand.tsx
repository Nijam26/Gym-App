import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Dumbbell } from 'lucide-react';

function BrandInner({ subtitle = 'Gym operations' }: { subtitle?: string }) {
  return (
    <>
      <span className="brand-mark" aria-hidden="true">
        <Dumbbell size={20} strokeWidth={2.4} />
      </span>
      <span className="brand-text">
        <span className="brand-name">
          GYM<span className="brand-name__accent">Flow</span>
        </span>
        <span className="brand-sub">{subtitle}</span>
      </span>
    </>
  );
}

export function Brand({
  to,
  subtitle,
  className = ''
}: {
  to?: string;
  subtitle?: string;
  className?: string;
}): ReactNode {
  const content = <BrandInner subtitle={subtitle} />;
  if (to) {
    return (
      <Link to={to} className={`brand${className ? ` ${className}` : ''}`} aria-label="GYMFlow home">
        {content}
      </Link>
    );
  }
  return <div className={`brand${className ? ` ${className}` : ''}`}>{content}</div>;
}
