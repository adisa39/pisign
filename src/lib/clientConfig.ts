'use client';

import type { PublicAppConfig } from '@/lib/appConfig';

export type { PublicAppConfig };

let cached: Promise<PublicAppConfig> | null = null;

/** The server's public settings (GET /api/config), fetched once per page load. */
export function getAppConfig(): Promise<PublicAppConfig> {
  cached ??= fetch('/api/config', { cache: 'no-store' })
    .then(async (res) => {
      const json = (await res.json()) as { ok: boolean; data?: PublicAppConfig };
      if (!res.ok || !json.ok || !json.data) throw new Error('Could not load app settings');
      return json.data;
    })
    .catch((err: unknown) => {
      cached = null; // let the next caller retry
      throw err;
    });
  return cached;
}
