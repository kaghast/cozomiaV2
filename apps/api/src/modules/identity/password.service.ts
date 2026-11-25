import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/** Argon2id with OWASP baseline parameters (19 MiB, t=2, p=1). */
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

@Injectable()
export class PasswordService {
  /** Used when the user does not exist so response time does not reveal registered e-mails. */
  private dummyHash: Promise<string> = argon2.hash('cozomia-timing-equalizer', OPTIONS);

  hash(password: string): Promise<string> {
    return argon2.hash(password, OPTIONS);
  }

  async verify(hash: string | null | undefined, password: string): Promise<boolean> {
    try {
      const ok = await argon2.verify(hash ?? (await this.dummyHash), password);
      // Never succeed against the dummy hash (user without a password, or unknown user).
      return Boolean(hash) && ok;
    } catch {
      return false;
    }
  }
}
