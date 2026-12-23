import type {
  AppSettings,
  AttendanceCheckInResult,
  AttendanceFilters,
  AttendanceView,
  AuditListFilters,
  AuditLog,
  BackupResult,
  CancelSubscriptionInput,
  DashboardData,
  DatabaseInfo,
  EquipmentInput,
  EquipmentMaintenanceInput,
  EquipmentView,
  ExpenseCategory,
  ExpenseInput,
  ExpenseListFilters,
  ExpenseView,
  LoginInput,
  MemberCreateInput,
  MemberDetail,
  MemberListFilters,
  MemberListRow,
  MemberUpdateInput,
  MembershipPlan,
  MembershipPlanInput,
  PaymentCreateInput,
  PaymentListFilters,
  PaymentView,
  ReportData,
  ReportRange,
  RestoreResult,
  RoleInput,
  RoleView,
  SalaryPayment,
  SalaryPaymentInput,
  SessionUser,
  SetupInput,
  SetupStatus,
  StaffInput,
  StaffMember,
  SubscriptionCreateInput,
  SubscriptionListFilters,
  SubscriptionView,
  SuspendSubscriptionInput,
  TrainerInput,
  TrainerSalaryPayment,
  TrainerSalaryPaymentInput,
  TrainerView,
  UserAccount,
  UserCreateInput,
  UserUpdateInput
} from './types';

export interface CsvExportResult {
  canceled: boolean;
  path?: string;
}

export interface BackupDialogResult {
  canceled: boolean;
  result?: BackupResult;
}

export interface RestoreDialogResult {
  canceled: boolean;
  result?: RestoreResult;
}

export interface GymFlowApi {
  auth: {
    setupStatus(): Promise<SetupStatus>;
    setup(input: SetupInput): Promise<SessionUser>;
    login(input: LoginInput): Promise<SessionUser>;
    logout(): Promise<void>;
    me(): Promise<SessionUser | null>;
  };
  members: {
    list(filters?: MemberListFilters): Promise<MemberListRow[]>;
    get(id: string): Promise<MemberDetail>;
    create(input: MemberCreateInput): Promise<MemberDetail>;
    update(id: string, input: MemberUpdateInput): Promise<MemberDetail>;
    choosePhoto(id: string): Promise<MemberDetail | null>;
    removePhoto(id: string): Promise<MemberDetail>;
    exportCsv(filters?: MemberListFilters): Promise<CsvExportResult>;
  };
  plans: {
    list(): Promise<MembershipPlan[]>;
    create(input: MembershipPlanInput): Promise<MembershipPlan>;
    update(id: string, input: Partial<MembershipPlanInput>): Promise<MembershipPlan>;
  };
  subscriptions: {
    list(filters?: SubscriptionListFilters): Promise<SubscriptionView[]>;
    get(id: string): Promise<SubscriptionView>;
    create(input: SubscriptionCreateInput): Promise<SubscriptionView>;
    suspend(input: SuspendSubscriptionInput): Promise<SubscriptionView>;
    resume(id: string): Promise<SubscriptionView>;
    cancel(input: CancelSubscriptionInput): Promise<SubscriptionView>;
  };
  payments: {
    list(filters?: PaymentListFilters): Promise<PaymentView[]>;
    get(id: string): Promise<PaymentView>;
    create(input: PaymentCreateInput): Promise<PaymentView>;
  };
  attendance: {
    list(filters?: AttendanceFilters): Promise<AttendanceView[]>;
    checkIn(input: { memberId: string; notes?: string | null }): Promise<AttendanceCheckInResult>;
    checkOut(id: string): Promise<AttendanceView>;
  };
  trainers: {
    list(): Promise<TrainerView[]>;
    create(input: TrainerInput): Promise<TrainerView>;
    update(id: string, input: Partial<TrainerInput>): Promise<TrainerView>;
    assign(trainerId: string, memberId: string): Promise<TrainerView>;
    unassign(assignmentId: string): Promise<void>;
    salaries(trainerId?: string): Promise<TrainerSalaryPayment[]>;
    paySalary(input: TrainerSalaryPaymentInput): Promise<TrainerSalaryPayment>;
  };
  staff: {
    list(): Promise<StaffMember[]>;
    create(input: StaffInput): Promise<StaffMember>;
    update(id: string, input: Partial<StaffInput>): Promise<StaffMember>;
    salaries(staffId?: string): Promise<SalaryPayment[]>;
    paySalary(input: SalaryPaymentInput): Promise<SalaryPayment>;
  };
  expenses: {
    list(filters?: ExpenseListFilters): Promise<ExpenseView[]>;
    categories(): Promise<ExpenseCategory[]>;
    createCategory(name: string): Promise<ExpenseCategory>;
    updateCategory(id: string, input: { name?: string; isActive?: boolean }): Promise<ExpenseCategory>;
    create(input: ExpenseInput): Promise<ExpenseView>;
    update(id: string, input: Partial<ExpenseInput>): Promise<ExpenseView>;
    delete(id: string): Promise<void>;
  };
  equipment: {
    list(): Promise<EquipmentView[]>;
    create(input: EquipmentInput): Promise<EquipmentView>;
    update(id: string, input: Partial<EquipmentInput>): Promise<EquipmentView>;
    addMaintenance(input: EquipmentMaintenanceInput): Promise<EquipmentView>;
  };
  reports: {
    dashboard(): Promise<DashboardData>;
    data(range: ReportRange): Promise<ReportData>;
  };
  settings: {
    get(): Promise<AppSettings>;
    update(input: AppSettings): Promise<AppSettings>;
    backup(): Promise<BackupDialogResult>;
    restore(): Promise<RestoreDialogResult>;
    databaseInfo(): Promise<DatabaseInfo>;
  };
  users: {
    list(): Promise<UserAccount[]>;
    create(input: UserCreateInput): Promise<UserAccount>;
    update(id: string, input: UserUpdateInput): Promise<UserAccount>;
  };
  roles: {
    list(): Promise<RoleView[]>;
    create(input: RoleInput): Promise<RoleView>;
    update(id: string, input: Partial<RoleInput>): Promise<RoleView>;
  };
  audit: {
    list(filters?: AuditListFilters): Promise<AuditLog[]>;
  };
}
