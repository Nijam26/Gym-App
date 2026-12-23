import type { EquipmentCondition, Gender, PaymentMethod, StaffStatus } from './constants';
import type { MemberLifecycleStatus, SubscriptionEffectiveStatus } from './membership';

export interface SessionUser {
  id: string;
  username: string;
  fullName: string;
  roleId: string;
  roleName: string;
  permissions: string[];
}

export interface AppSettings {
  gymName: string;
  gymAddress: string;
  gymPhone: string;
  gymEmail: string;
  receiptPrefix: string;
  receiptFooter: string;
  reminderDays: number;
}

export interface SetupStatus {
  needsSetup: boolean;
  gymName: string | null;
}

export interface SetupInput {
  gymName: string;
  fullName: string;
  username: string;
  password: string;
  seedStarterPlans?: boolean;
}

export interface LoginInput {
  username: string;
  password: string;
}

export interface MemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  gender: Gender | null;
  dateOfBirth: string | null;
  address: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  notes: string | null;
  joinedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberListRow {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  joinedAt: string;
  status: MemberLifecycleStatus;
  currentSubscriptionId: string | null;
  currentPlanName: string | null;
  currentEndDate: string | null;
  outstandingPaisa: number;
  totalPaidPaisa: number;
}

export interface MembershipPlan {
  id: string;
  name: string;
  description: string | null;
  durationDays: number;
  pricePaisa: number;
  registrationFeePaisa: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  activeSubscriptions?: number;
}

export interface SubscriptionView {
  id: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  durationDays: number;
  planPricePaisa: number;
  registrationFeePaisa: number;
  discountPaisa: number;
  totalPayablePaisa: number;
  paidPaisa: number;
  duePaisa: number;
  status: SubscriptionEffectiveStatus;
  isSuspended: boolean;
  suspendedAt: string | null;
  suspensionReason: string | null;
  cancelledAt: string | null;
  notes: string | null;
  createdAt: string;
}

export interface PaymentAllocationView {
  id: string;
  subscriptionId: string;
  planName: string;
  periodStart: string;
  periodEnd: string;
  amountPaisa: number;
}

export interface PaymentView {
  id: string;
  receiptNumber: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  amountPaisa: number;
  method: PaymentMethod;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
  status: 'completed';
  createdAt: string;
  createdByName: string;
  allocations: PaymentAllocationView[];
}

export interface MemberDetail extends MemberRow {
  photoDataUrl: string | null;
  status: MemberLifecycleStatus;
  currentSubscriptionId: string | null;
  currentSubscription: SubscriptionView | null;
  outstandingPaisa: number;
  totalPaidPaisa: number;
  subscriptions: SubscriptionView[];
  payments: PaymentView[];
  attendance: AttendanceView[];
}

export interface MemberListFilters {
  q?: string;
  status?: MemberLifecycleStatus | 'all';
  sort?: 'name' | 'joined_desc' | 'joined_asc' | 'expiry_asc' | 'dues_desc';
  limit?: number;
}

export interface MemberCreateInput {
  fullName: string;
  phone: string;
  email?: string | null;
  gender?: Gender | null;
  dateOfBirth?: string | null;
  address?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  notes?: string | null;
  joinedAt?: string;
}

export type MemberUpdateInput = Partial<Omit<MemberCreateInput, 'joinedAt'>>;

export interface MembershipPlanInput {
  name: string;
  description?: string | null;
  durationDays: number;
  pricePaisa: number;
  registrationFeePaisa: number;
  isActive?: boolean;
}

export interface InitialPaymentInput {
  amountPaisa: number;
  method: PaymentMethod;
  referenceNumber?: string | null;
  paidAt?: string;
  notes?: string | null;
}

export interface SubscriptionCreateInput {
  memberId: string;
  planId: string;
  startDate: string;
  discountPaisa?: number;
  registrationFeePaisa?: number;
  notes?: string | null;
  initialPayment?: InitialPaymentInput | null;
  idempotencyKey: string;
}

export interface SubscriptionListFilters {
  q?: string;
  status?: SubscriptionEffectiveStatus | 'all';
  planId?: string | 'all';
  expiringWithinDays?: number;
  memberId?: string;
}

export interface SuspendSubscriptionInput {
  subscriptionId: string;
  reason: string;
}

export interface CancelSubscriptionInput {
  subscriptionId: string;
  reason: string;
}

export interface AttendanceView {
  id: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  date: string;
  checkInAt: string;
  checkOutAt: string | null;
  notes: string | null;
  memberStatus?: MemberLifecycleStatus;
  membershipEndDate?: string | null;
  planName?: string | null;
}

export interface AttendanceFilters {
  date?: string;
  memberId?: string;
  q?: string;
  from?: string;
  to?: string;
}

export interface AttendanceCheckInResult {
  record: AttendanceView;
  warning: string | null;
}

export interface PaymentAllocationInput {
  subscriptionId: string;
  amountPaisa: number;
}

export interface PaymentCreateInput {
  memberId: string;
  amountPaisa: number;
  method: PaymentMethod;
  referenceNumber?: string | null;
  paidAt?: string;
  notes?: string | null;
  allocations: PaymentAllocationInput[];
  idempotencyKey: string;
}

export interface PaymentListFilters {
  q?: string;
  method?: PaymentMethod | 'all';
  from?: string;
  to?: string;
  memberId?: string;
}

export interface TrainerSchedule {
  id: string;
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface TrainerAssignedMember {
  assignmentId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  assignedAt: string;
}

export interface TrainerView {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  specialization: string;
  salaryPaisa: number;
  hireDate: string;
  status: StaffStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  schedules: TrainerSchedule[];
  assignedMembers: TrainerAssignedMember[];
}

export interface TrainerScheduleInput {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

export interface TrainerInput {
  fullName: string;
  phone: string;
  email?: string | null;
  specialization: string;
  salaryPaisa: number;
  hireDate: string;
  status: StaffStatus;
  notes?: string | null;
  schedules: TrainerScheduleInput[];
}

export interface TrainerSalaryPayment {
  id: string;
  trainerId: string;
  trainerName: string;
  amountPaisa: number;
  period: string;
  paidAt: string;
  method: PaymentMethod;
  notes: string | null;
  expenseId: string | null;
  createdAt: string;
  createdByName: string;
}

export interface TrainerSalaryPaymentInput {
  trainerId: string;
  amountPaisa: number;
  period: string;
  paidAt: string;
  method: PaymentMethod;
  notes?: string | null;
}

export interface StaffMember {
  id: string;
  fullName: string;
  position: string;
  phone: string;
  email: string | null;
  salaryPaisa: number;
  hireDate: string;
  status: StaffStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface StaffInput {
  fullName: string;
  position: string;
  phone: string;
  email?: string | null;
  salaryPaisa: number;
  hireDate: string;
  status: StaffStatus;
  notes?: string | null;
}

export interface SalaryPayment {
  id: string;
  staffId: string;
  staffName: string;
  amountPaisa: number;
  period: string;
  paidAt: string;
  method: PaymentMethod;
  notes: string | null;
  expenseId: string | null;
  createdAt: string;
  createdByName: string;
}

export interface SalaryPaymentInput {
  staffId: string;
  amountPaisa: number;
  period: string;
  paidAt: string;
  method: PaymentMethod;
  notes?: string | null;
}

export interface ExpenseCategory {
  id: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  expenseCount?: number;
  totalSpentPaisa?: number;
}

export interface ExpenseView {
  id: string;
  categoryId: string;
  categoryName: string;
  description: string;
  amountPaisa: number;
  expenseDate: string;
  paymentMethod: PaymentMethod | null;
  referenceNumber: string | null;
  notes: string | null;
  sourceType: 'manual' | 'salary' | 'maintenance';
  sourceId: string | null;
  createdAt: string;
  createdByName: string;
}

export interface ExpenseInput {
  categoryId: string;
  description: string;
  amountPaisa: number;
  expenseDate: string;
  paymentMethod?: PaymentMethod | null;
  referenceNumber?: string | null;
  notes?: string | null;
}

export interface ExpenseListFilters {
  q?: string;
  categoryId?: string | 'all';
  from?: string;
  to?: string;
}

export interface EquipmentView {
  id: string;
  name: string;
  category: string;
  brand: string | null;
  serialNumber: string | null;
  purchaseDate: string | null;
  purchaseCostPaisa: number;
  condition: EquipmentCondition;
  location: string | null;
  maintenanceIntervalDays: number | null;
  lastMaintenanceDate: string | null;
  nextMaintenanceDate: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  maintenances: EquipmentMaintenanceView[];
}

export interface EquipmentMaintenanceView {
  id: string;
  equipmentId: string;
  equipmentName: string;
  maintenanceDate: string;
  description: string;
  costPaisa: number;
  performedBy: string | null;
  nextDueDate: string | null;
  expenseId: string | null;
  createdAt: string;
  createdByName: string;
}

export interface EquipmentInput {
  name: string;
  category: string;
  brand?: string | null;
  serialNumber?: string | null;
  purchaseDate?: string | null;
  purchaseCostPaisa: number;
  condition: EquipmentCondition;
  location?: string | null;
  maintenanceIntervalDays?: number | null;
  lastMaintenanceDate?: string | null;
  nextMaintenanceDate?: string | null;
  notes?: string | null;
}

export interface EquipmentMaintenanceInput {
  equipmentId: string;
  maintenanceDate: string;
  description: string;
  costPaisa: number;
  performedBy?: string | null;
  nextDueDate?: string | null;
}

export interface DashboardKpis {
  activeMembers: number;
  todayCheckIns: number;
  currentlyInGym: number;
  todayCollectionPaisa: number;
  todayPaymentCount: number;
  outstandingDuesPaisa: number;
  outstandingMembersCount: number;
  upcomingExpiryCount: number;
}

export interface RevenuePoint {
  month: string;
  label: string;
  collectedPaisa: number;
  billedPaisa: number;
  expensesPaisa: number;
}

export interface MembershipGrowthPoint {
  month: string;
  label: string;
  newMembers: number;
}

export interface UpcomingExpiry {
  subscriptionId: string;
  memberId: string;
  memberName: string;
  memberCode: string;
  planName: string;
  endDate: string;
  daysLeft: number;
  duePaisa: number;
  status: SubscriptionEffectiveStatus;
}

export interface DashboardData {
  kpis: DashboardKpis;
  revenueSeries: RevenuePoint[];
  membershipGrowth: MembershipGrowthPoint[];
  upcomingExpiries: UpcomingExpiry[];
  recentPayments: PaymentView[];
  recentAttendance: AttendanceView[];
}

export interface ReportRange {
  from: string;
  to: string;
}

export interface ReportSummary {
  collectedPaisa: number;
  paymentCount: number;
  billedPaisa: number;
  expensesPaisa: number;
  netPaisa: number;
  newMembers: number;
  newSubscriptions: number;
  attendanceCount: number;
  outstandingPaisa: number;
  outstandingMembersCount: number;
}

export interface ReportDailyPoint {
  date: string;
  collectedPaisa: number;
  billedPaisa: number;
  expensesPaisa: number;
}

export interface ReportMonthlyPoint {
  month: string;
  label: string;
  collectedPaisa: number;
  billedPaisa: number;
  expensesPaisa: number;
  netPaisa: number;
}

export interface ReportMethodPoint {
  method: PaymentMethod;
  amountPaisa: number;
  count: number;
}

export interface ReportCategoryPoint {
  categoryId: string;
  categoryName: string;
  amountPaisa: number;
}

export interface ReportAttendancePoint {
  date: string;
  checkIns: number;
  checkOuts: number;
}

export interface OutstandingRow {
  memberId: string;
  memberName: string;
  memberCode: string;
  phone: string;
  subscriptionId: string;
  planName: string;
  endDate: string;
  totalPayablePaisa: number;
  paidPaisa: number;
  duePaisa: number;
  status: SubscriptionEffectiveStatus;
}

export interface ReportData {
  range: ReportRange;
  summary: ReportSummary;
  daily: ReportDailyPoint[];
  monthly: ReportMonthlyPoint[];
  methods: ReportMethodPoint[];
  expensesByCategory: ReportCategoryPoint[];
  membershipGrowth: MembershipGrowthPoint[];
  expiries: UpcomingExpiry[];
  outstanding: OutstandingRow[];
  attendance: ReportAttendancePoint[];
  payments: PaymentView[];
  expenses: ExpenseView[];
}

export interface AuditLog {
  id: string;
  userId: string | null;
  userName: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  details: string | null;
  createdAt: string;
}

export interface AuditListFilters {
  q?: string;
  limit?: number;
}

export interface RoleView {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  isSystem: boolean;
  userCount: number;
}

export interface RoleInput {
  name: string;
  description?: string | null;
  permissions: string[];
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  roleId: string;
  roleName: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface UserCreateInput {
  username: string;
  fullName: string;
  roleId: string;
  password: string;
}

export interface UserUpdateInput {
  fullName?: string;
  roleId?: string;
  isActive?: boolean;
  password?: string;
}

export interface DatabaseInfo {
  path: string;
  sizeBytes: number;
  backupDirectory: string | null;
}

export interface BackupResult {
  path: string;
  sizeBytes: number;
}

export interface RestoreResult {
  restoredFrom: string;
  safetyBackupPath: string;
}

export interface MemberImportResult {
  memberId: string;
  memberCode: string;
}
