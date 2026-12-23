import { Banknote, CreditCard, Landmark, Smartphone, type LucideIcon } from 'lucide-react';
import type { PaymentMethod } from '@shared/constants';

export const PAYMENT_ICONS: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  card: CreditCard,
  bank: Landmark,
  mobile: Smartphone
};
