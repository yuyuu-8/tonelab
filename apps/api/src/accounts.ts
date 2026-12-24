import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Database, Queryable } from './db.js';
import { migrate } from './schema.js';

export const DEVICE_DAYS = 400;
export const LINK_MINUTES = 10;

/** Crockford's alphabet: no I, L, O and U, which people misread. */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const LINK_LENGTH = 8; // 40 bits: enough for ten minutes behind a rate limit.
const RECOVERY_LENGTH = 28; // 140 bits: lives for years.

const hash = (secret: string) => createHash('sha256').update(secret).digest('hex');
const randomCode = (length: number) =>
  Array.from(randomBytes(length), (byte) => ALPHABET[byte % 32]).join('');
const normalize = (code: string) =>
  code
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');

export interface Device {
  account: string;
  /** Goes into the cookie; the database keeps only its hash. */
  token: string;
}

export interface Accounts {
  create(): Promise<Device & { recoveryCode: string }>;
  /** Whose device this is, or null for an unknown or expired token. */
  find(token: string): Promise<string | null>;
  createLink(account: string): Promise<string>;
  /** Takes a one-time link code or the recovery code. */
  connect(code: string): Promise<Device | null>;
  /** The old recovery code stops working. */
  renewRecovery(account: string): Promise<string>;
  disconnect(token: string): Promise<void>;
  disconnectOthers(account: string, token: string): Promise<void>;
  remove(account: string): Promise<void>;
}

async function addDevice(db: Queryable, account: string): Promise<Device> {
  const token = randomBytes(32).toString('base64url');
  await db.query('insert into sync_device (token_hash, account_id) values ($1, $2)', [
    hash(token),
    account,
  ]);
  return { account, token };
}

export function createAccounts(db: Database): Accounts {
  return {
    async create() {
      await migrate(db);
      const account = randomUUID();
      const recoveryCode = randomCode(RECOVERY_LENGTH);
      return db.transaction(async (tx) => {
        await tx.query('insert into sync_account (id, recovery_hash) values ($1, $2)', [
          account,
          hash(recoveryCode),
        ]);
        return { ...(await addDevice(tx, account)), recoveryCode };
      });
    },
    async find(token) {
      await migrate(db);
      const { rows } = await db.query<{ account_id: string }>(
        `update sync_device set seen_at = now()
         where token_hash = $1 and seen_at > now() - make_interval(days => $2)
         returning account_id`,
        [hash(token), DEVICE_DAYS],
      );
      return rows[0]?.account_id ?? null;
    },
    async createLink(account) {
      const code = randomCode(LINK_LENGTH);
      await db.transaction(async (tx) => {
        // A new code replaces the previous one of this account.
        await tx.query('delete from sync_link where account_id = $1 or expires_at < now()', [
          account,
        ]);
        await tx.query(
          `insert into sync_link (code_hash, account_id, expires_at)
           values ($1, $2, now() + make_interval(mins => $3))`,
          [hash(code), account, LINK_MINUTES],
        );
      });
      return code;
    },
    async connect(input) {
      await migrate(db);
      const code = hash(normalize(input));
      return db.transaction(async (tx) => {
        const link = await tx.query<{ account_id: string }>(
          'delete from sync_link where code_hash = $1 and expires_at > now() returning account_id',
          [code],
        );
        const recovery = link.rows[0]
          ? null
          : await tx.query<{ id: string }>('select id from sync_account where recovery_hash = $1', [
              code,
            ]);
        const account = link.rows[0]?.account_id ?? recovery?.rows[0]?.id;
        return account ? addDevice(tx, account) : null;
      });
    },
    async renewRecovery(account) {
      const code = randomCode(RECOVERY_LENGTH);
      await db.query('update sync_account set recovery_hash = $2 where id = $1', [
        account,
        hash(code),
      ]);
      return code;
    },
    async disconnect(token) {
      await migrate(db);
      await db.query('delete from sync_device where token_hash = $1', [hash(token)]);
    },
    async disconnectOthers(account, token) {
      await db.transaction(async (tx) => {
        await tx.query('delete from sync_device where account_id = $1 and token_hash <> $2', [
          account,
          hash(token),
        ]);
        await tx.query('delete from sync_link where account_id = $1', [account]);
      });
    },
    async remove(account) {
      await db.query('delete from sync_account where id = $1', [account]);
    },
  };
}
