/**
 * Unified Contract Ledger Types (Phase B — ADR-018 / ADR-020).
 * Single Source of Truth supporting:
 * - 'vendor' (קבלן / ספק — expense)
 * - 'client' (לקוח / מזמין — income)
 * - 'rental' (שכירות דירה / נכס — bidirectional: Landlord = income, Tenant = expense)
 */

export type ContractLedgerProfile = 'vendor' | 'client' | 'rental';
export type ContractLedgerDirection = 'expense' | 'income';

/**
 * DRY Single Source of Truth for all supported document/CAD/Office/image file types
 * across Contract Ledgers and the isolated Counterparty Portal (`/contract/[code]`).
 */
export const CONTRACT_DOCUMENT_ACCEPT =
  'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.dwg,.dwf,.dwfx,.dxf,.txt,.csv,.zip';
export type ContractPaymentMethod = 'transfer' | 'cash' | 'check' | 'bit' | 'credit';
export type UtilityBillType = 'arnona' | 'electricity' | 'water' | 'vaad' | 'gas' | 'other';
export type ContractPropertyExpenseCategory =
  | 'repair'
  | 'insurance'
  | 'management'
  | 'legal'
  | 'equipment'
  | 'other';

/**
 * Property / Contract maintenance & deductible expense (e.g. plumber, AC repair, insurance)
 * recorded directly inside an income/rental ContractLedger for accurate Net & Annual Tax Reporting.
 * Respects per-card `partnerShares` (or single-partner 100% override) and rolls up to Main Finance.
 */
export interface ContractPropertyExpense {
  id: string;
  title: string;
  supplier?: string;
  category: ContractPropertyExpenseCategory;
  amount: number;
  date: string; // YYYY-MM-DD
  payerId: string;
  payerName: string;
  /** 'card_shares' uses ledger.partnerShares (or Space default); 'payer_only' assigns 100% to payerId; 'custom' uses custom per-expense sharesSnapshot */
  shareMode?: 'card_shares' | 'payer_only' | 'custom';
  sharesSnapshot?: Record<string, number>;
  attachmentUrl?: string;
  note?: string;
  isTaxDeductible?: boolean;
  rolledUpInvoiceId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ContractAttachmentItem {
  id: string;
  kind: 'contract' | 'entry_video' | 'check' | 'utility' | 'other';
  title: string;
  url: string;
  thumbnailUrl?: string;
  mimeType?: string;
  fileSize?: number;
  utilityType?: UtilityBillType;
  periodLabel?: string; // e.g., "ינואר–פברואר 2026"
  amount?: number;
  uploadedBy: string;
  uploadedByName: string;
  uploadedAt: string;
}

export interface ContractMilestone {
  id: string;
  title: string;
  percent?: number;
  amount: number;
  dueDate?: string; // YYYY-MM-DD (connects to Calendar & Phase C Gantt!)
  paidAmount: number;
  status: 'pending' | 'partial' | 'paid';
  reminderLoggedToCalendar?: boolean;
  notes?: string;
}

/**
 * Invoice / Payment Request submitted by Vendor (or Manager).
 * NEVER counted in the main Partner Settlement until actually paid by a Space Partner!
 */
export interface ContractInvoiceClaim {
  id: string;
  title: string;
  amount: number;
  paidAmount: number;
  date: string; // YYYY-MM-DD
  attachmentUrl?: string;
  invoiceNumber?: string;
  milestoneId?: string;
  status: 'open' | 'partial' | 'paid';
  submittedBy: string;
  submittedByName: string;
  notes?: string;
  createdAt: string;
}

/**
 * Actual Payment executed by a Space Partner (or received from Client/Tenant).
 * Rolls up automatically to the main Partner Settlement (if syncToMainFinance is true)
 * and logs to the Space Calendar. Carries independent Counterparty Receipt Confirmation.
 */
export interface ContractPaymentRecord {
  id: string;
  amount: number;
  date: string; // YYYY-MM-DD
  method: ContractPaymentMethod;
  payerId: string;
  payerName: string;
  attachmentUrl?: string;
  claimId?: string;
  milestoneId?: string;
  note?: string;
  /** Independent confirmation by the external counterparty (protects cash/advances!) */
  counterpartyConfirmedAt?: string;
  counterpartyConfirmedByName?: string;
  /** Idempotent link to the rolled-up Invoice in Space's main Finance ledger */
  rolledUpInvoiceId?: string;
  createdBy: string;
  createdAt: string;
}

export interface ContractLedgerDeletionRequest {
  requestedBy: string;
  requestedByName: string;
  requestedAt: string;
  reason?: string;
  /** User IDs of all partners holding > 0% share on this card who must approve */
  approversNeeded: string[];
  /** User IDs who have already approved moving this card to Trash */
  approversAgreed: string[];
  status: 'pending' | 'approved' | 'rejected';
  rejectedBy?: string;
  rejectedByName?: string;
  rejectedAt?: string;
}

export interface ContractCounterpartyContact {
  id: string;
  role: 'tenant' | 'guarantor' | 'contact';
  name: string;
  phone?: string;
  idNumber?: string;
  email?: string;
}

export type SecurityDepositType = 'security_check' | 'bank_guarantee' | 'cash_deposit' | 'other';

export interface ContractLedger {
  id: string;
  spaceId: string;
  title: string;
  counterpartyName: string;
  counterpartyPhone?: string;
  counterpartyEmail?: string;
  counterpartyPhotoUrl?: string;
  counterpartyIdNumber?: string;
  counterpartySecondaryContact?: string;
  /** Structured list of additional co-tenants, guarantors, or contacts (each with 1-tap call/WhatsApp) */
  counterpartyContacts?: ContractCounterpartyContact[];
  counterpartyNotes?: string;
  leaseStartDate?: string; // YYYY-MM-DD
  leaseEndDate?: string; // YYYY-MM-DD
  leaseEndReminderLogged?: boolean;
  securityDepositType?: SecurityDepositType;
  securityDepositAmount?: number;
  profile: ContractLedgerProfile;
  direction: ContractLedgerDirection;
  /** Agreed base contract total (₪) */
  contractAmount: number;
  /** Approved extras / variations (₪) */
  extrasAmount: number;
  /** Whether actual payments automatically roll up into the Space's main Finance ledger */
  syncToMainFinance: boolean;
  /** Optional per-card partner ownership percentages (`userId -> %`, e.g. 90/10). When omitted, inherits Space default shares. */
  partnerShares?: Record<string, number>;
  /** Signed contract PDF/image URL (visible to both sides) */
  contractUrl?: string;
  /** Move-in / inspection video URL (compressed via Firebase FFmpeg!) */
  entryVideoUrl?: string;
  entryVideoThumbUrl?: string;
  attachments: ContractAttachmentItem[];
  milestones: ContractMilestone[];
  claims: ContractInvoiceClaim[];
  payments: ContractPaymentRecord[];
  /** Maintenance / repair / tax-deductible expenses directly tied to this property/contract */
  expenses?: ContractPropertyExpense[];
  /** Dedicated invite code for isolated Counterparty View (`/contract/[inviteCode]`) */
  inviteCode: string;
  /** Timestamp when the external counterparty actually opened/connected via their invite link */
  counterpartyJoinedAt?: string;
  counterpartyConnectedName?: string;
  /** Soft archive — hides from active list while preserving all financial totals & reports */
  archivedAt?: string;
  archivedBy?: string;
  archivedByName?: string;
  /** Soft-delete (30-day Recycle Bin) — hides from active list & parent totals until restored or purged */
  deletedAt?: string;
  deletedBy?: string;
  deletedByName?: string;
  /** ISO timestamp 30 days after deletedAt when auto-purge removes the ledger permanently */
  purgeAt?: string;
  /** Multi-partner consent request when deleting a card that already has real payments */
  deletionRequest?: ContractLedgerDeletionRequest | null;
  createdBy: string;
  createdAt: string;
  updatedAt?: string;
}

/**
 * Bidirectional timestamped message & document log between Space Owner (Landlord/Manager)
 * and External Counterparty (Tenant/Vendor/Client), stored in
 * `spaces/{spaceId}/contractLedgers/{ledgerId}/messages/{messageId}`.
 */
export interface ContractLedgerMessage {
  id: string;
  senderRole: 'owner' | 'counterparty';
  senderId: string;
  senderName: string;
  text: string;
  attachmentUrl?: string;
  attachmentThumbnailUrl?: string;
  attachmentName?: string;
  attachmentType?: 'image' | 'video' | 'pdf' | 'file';
  /** Marks message as an actionable maintenance / fault report */
  isIssueReport?: boolean;
  issueStatus?: 'open' | 'in_progress' | 'resolved';
  createdAt: string;
}
