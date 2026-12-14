export {};

export interface PiAuthResult {
  accessToken: string;
  user: { uid: string; username: string };
}

export interface PiPayment {
  identifier: string;
  [key: string]: unknown;
}

export interface PiPaymentCallbacks {
  onReadyForServerApproval: (paymentId: string) => void;
  onReadyForServerCompletion: (paymentId: string, txid: string) => void;
  onCancel: (paymentId: string) => void;
  onError: (error: Error, payment?: PiPayment) => void;
}

export interface PiPaymentData {
  amount: number;
  memo: string;
  metadata: Record<string, unknown>;
}

declare global {
  interface Window {
    Pi?: {
      init: (opts: { version: string; sandbox?: boolean }) => void;
      authenticate: (
        scopes: string[],
        onIncompletePaymentFound: (payment: PiPayment) => void,
      ) => Promise<PiAuthResult>;
      createPayment: (data: PiPaymentData, callbacks: PiPaymentCallbacks) => void;
      /** Opens a URL in the phone's system browser. Newer Pi Browsers only. */
      openUrlInSystemBrowser?: (url: string) => Promise<void>;
    };
  }
}
