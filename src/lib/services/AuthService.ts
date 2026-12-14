import { connectToDatabase } from '@/lib/db/connect';
import { User, type UserDoc } from '@/models/User';
import { UserUsage } from '@/models/UserUsage';
import { fetchPiUser } from '@/lib/pi/platformClient';
import { issueSessionToken } from '@/lib/session';
import { ValidationError } from '@/lib/errors/AppError';
import { AuditService } from './AuditService';
import { logger } from '@/lib/logger';

export interface AuthenticateResult {
  sessionToken: string;
  user: { id: string; username: string };
}

export const AuthService = {
  /**
   * Verifies a Pi accessToken against the Platform API and
   * upserts the local User record from that verified identity only.
   * The client's `user` object from `Pi.authenticate()` is never
   * trusted directly — see Pi docs "Backend verification".
   */
  async authenticateWithPi(
    accessToken: string,
    via: 'pi-browser' | 'pi-signin' = 'pi-browser',
  ): Promise<AuthenticateResult> {
    if (!accessToken || typeof accessToken !== 'string') {
      throw new ValidationError('accessToken is required');
    }

    const piUser = await fetchPiUser(accessToken);
    if (!piUser.username) {
      // The `username` scope wasn't granted — we require it to
      // identify the Pioneer in our UI (history, audit trail, etc.).
      throw new ValidationError('The username scope is required to sign in');
    }

    await connectToDatabase();

    const user = (await User.findOneAndUpdate(
      { piUid: piUser.uid },
      { $set: { username: piUser.username } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    )) as UserDoc;

    // Ensure a usage row exists so UsageService can rely on it being
    // present rather than special-casing "no row yet" at every read.
    await UserUsage.findOneAndUpdate(
      { userId: user._id },
      { $setOnInsert: { freeCompletionsUsed: 0, totalCompletions: 0 } },
      { upsert: true },
    );

    const sessionToken = await issueSessionToken({ userId: String(user._id), piUid: user.piUid });

    await AuditService.record({
      userId: String(user._id),
      event: 'user.authenticated',
      metadata: { piUid: user.piUid, via },
    });

    logger.info({ userId: String(user._id) }, 'auth.success');

    return { sessionToken, user: { id: String(user._id), username: user.username } };
  },
};
