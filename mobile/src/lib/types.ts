export type User = {
  user_id: number;
  full_name: string;
  email: string;
  contact_number: string | null;
  role: 'client' | 'worker';
  avatar_url?: string | null;
};

export type Account = {
  profile_revision?: string;
  user: User;
  worker: null | {
    verification_status: string;
    is_available: boolean | number;
    bio: string | null;
    base_rate: number | string;
    operating_radius_km: number | string;
    years_experience: number;
  };
};

export type Worker = {
  avatar_url?: string | null;
  worker_id: number;
  user_id: number;
  full_name: string;
  bio: string | null;
  base_rate: number | string;
  years_experience: number;
  verification_status: string;
  is_available: boolean;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
  ranking_score: number;
  rating_avg: number | null;
  rating_count: number;
  completed_jobs: number;
  skills: { category_id: number; category_name: string }[];
};

export type Origin = { latitude: number; longitude: number; label: string };
export type Directory = { data: Worker[]; origin: Origin; total: number };
export type Page<T> = { data: T[]; current_page: number; last_page: number; total: number; next_page_url: string | null };

export type Registration = { full_name: string; email: string; contact_number: string; role: User['role']; password: string; password_confirmation: string };

export type Overview = {
  name: string;
  counts: Record<string, number>;
  confirmed_payments: number | string;
  unread_notifications: number;
  worker: (Account['worker'] & { worker_id: number }) | null;
};

export type Job = {
  request_id: number;
  worker_id: number;
  client_id: number;
  worker_name?: string;
  client_name?: string;
  category_name: string;
  job_description: string;
  service_address: string;
  scheduled_date: string;
  status: 'Pending' | 'Accepted' | 'In Progress' | 'Completed' | 'Declined' | 'Cancelled';
  quote_status: 'Awaiting quote' | 'Proposed' | 'Accepted' | 'Legacy';
  quote_version: number;
  quoted_amount: string | number | null;
  quote_notes: string | null;
  total_amount: number | string;
  submitted_rating?: number | null;
};

export type Conversation = {
  request_id: number;
  status: Job['status'];
  job_description: string;
  client_name: string;
  worker_name: string;
  last_message: string | null;
  last_activity_at: string;
  unread_count: number;
};
export type BookingMessage = { id: number; sender_id: number; body: string; sender_name: string; created_at: string };
export type MessagePage = Page<BookingMessage> & { read_through_notification_id: number };
export type AccountNotification = { notification_id: number; title: string; message: string; notification_type: string; related_request_id: number | null; is_read: boolean; created_at: string };
export type NotificationPage = Page<AccountNotification> & { unread_count: number };

export type Point = { latitude: number; longitude: number };
export type WorkerDocument = { document_id: number; document_type: string; review_status: string; created_at: string; reviewed_at: string | null };
export type Onboarding = {
  worker: NonNullable<Account['worker']> & { worker_id: number; latitude: string | number | null; longitude: string | number | null };
  skills: number[];
  categories: { category_id: number; category_name: string }[];
  documents: WorkerDocument[];
  is_complete: boolean;
  has_approved_identity: boolean;
  profile_revision: string;
};

export type PaymentStatus = 'Pending' | 'Processing' | 'Paid' | 'Failed' | 'Refunded';
export type PayableRequest = { request_id: number; worker_name?: string; job_description: string; total_amount: string | number; completed_at: string | null; payment_id: number | null; payment_status: PaymentStatus | null; payment_method: string | null; payment_provider: string | null };
export type Earning = { request_id: number; request_status: Job['status']; quoted_base_rate: string | number; payment_id: number | null; payment_method: string | null; payment_provider: string | null; amount: string | number | null; currency: string | null; payment_status: PaymentStatus | null; paid_at: string | null; payout_id: number | null; payout_status: string | null; payout_received_at: string | null };
export type ReceivingAccount = { id: number; account_name: string; masked_number: string; street_line_1: string; city: string; revision: number; verification_status: string; review_notes: string | null; reviewed_at: string | null };
export type Payout = { id: number; request_id: number; payment_id: number; amount_centavos: number; currency: string; status: string; account_name: string; masked_number: string; received_at: string | null; last_error: string | null; transfer: { transfer_id: string | null; batch_id: string | null; provider_reference: string | null; reference_number: string } | null };
export type PayoutPage = { payouts: Page<Payout>; configuration: { ready: boolean; test_mode: boolean; enabled: boolean } };

export type ServiceLocation = { address_details: string; barangay: string; municipality: string; province: string; latitude: string | number; longitude: string | number };
export type Address = { location: ServiceLocation | null; address_revision: string };
export type WorkingHours = { day_of_week: number; start_time: string; end_time: string };
export type CalendarJob = Pick<Job, 'request_id' | 'scheduled_date' | 'status' | 'job_description' | 'service_address'> & { client_name: string };
export type Calendar = { jobs: CalendarJob[]; availability: WorkingHours[]; availability_revision: string };
export type WorkerReview = { review_id: number; request_id: number; client_name: string; rating_score: number; review_comment: string | null; created_at: string };
export type SupportReport = { report_id: number; request_id: number; report_category: string; description: string; report_status: string; resolution_notes: string | null; created_at: string; resolved_at: string | null };
