export type User = {
  user_id: number;
  full_name: string;
  email: string;
  contact_number: string | null;
  role: 'client' | 'worker';
  avatar_url?: string | null;
};

export type Account = {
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
