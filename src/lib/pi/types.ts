// Mirrors the Platform API resource shapes documented at
// https://developers.minepi.com/docs/api-reference/PlatformAPI
// Fetched 2026-09-18 — re-check this file against the live docs
// before relying on it if it has aged more than a few months.

export interface PiUserDTO {
  uid: string;
  username?: string;
  credentials: {
    scopes: string[];
    valid_until: { timestamp: number; iso8601: string };
  };
}

export interface PiPaymentDTO {
  identifier: string;
  user_uid: string;
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
  from_address: string;
  to_address: string;
  direction: 'user_to_app' | 'app_to_user';
  created_at: string;
  network: 'Pi Network' | 'Pi Testnet';
  status: {
    developer_approved: boolean;
    transaction_verified: boolean;
    developer_completed: boolean;
    cancelled: boolean;
    user_cancelled: boolean;
  };
  transaction: null | {
    txid: string;
    verified: boolean;
    _link: string;
  };
}
