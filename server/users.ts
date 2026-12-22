import { randomInt } from 'crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { requireDb } from '../agent/db/client';
import { users } from '../agent/db/schema';

export type User = typeof users.$inferSelect;

const LINK_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LINK_CODE_LENGTH = 8;
const LINK_CODE_TTL_MS = 10 * 60 * 1000;
const USER_CACHE_TTL_MS = 30 * 1000;

const userCache = new Map<string, { user: User; at: number }>();

/** The emails in a comma-separated env variable. */
function emailList(name: string): Set<string> {
    return new Set(
        (process.env[name] ?? '')
            .split(',')
            .map((email) => email.trim().toLowerCase())
            .filter(Boolean)
    );
}

/** AUTH_ALLOWED_EMAILS: the owner's Google accounts. The first to sign in is given TELEGRAM_USER_ID. */
function ownerEmails(): Set<string> {
    return emailList('AUTH_ALLOWED_EMAILS');
}

/** TELEGRAM_USER_ID: the person who runs this server. */
export function ownerTelegramUserId(): number | null {
    const id = Number(process.env.TELEGRAM_USER_ID);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Whether this account may use the dashboard: the owner, and everyone in DATA_ACCESS_EMAILS, each
 * with their own data. Decided by the Google email alone, so Telegram stays optional. Anyone else
 * can sign up but only sees their profile.
 */
export function hasDataAccess(user: User): boolean {
    const email = user.email.toLowerCase();
    return ownerEmails().has(email) || emailList('DATA_ACCESS_EMAILS').has(email);
}

/** The account for a session email, or null. Cached briefly; pass `fresh` to see a link made by the bot at once. */
export async function getUserByEmail(email: string, opts: { fresh?: boolean } = {}): Promise<User | null> {
    const cached = userCache.get(email);
    if (!opts.fresh && cached && Date.now() - cached.at < USER_CACHE_TTL_MS) {
        return cached.user;
    }
    const [user] = await requireDb().select().from(users).where(eq(users.email, email)).limit(1);
    if (!user) {
        userCache.delete(email);
        return null;
    }
    userCache.set(email, { user, at: Date.now() });
    return user;
}

/** The accounts the daily jobs run for: everyone who may use the Dashboard's data. */
export async function listDataUserIds(): Promise<number[]> {
    const rows = await requireDb().select().from(users).orderBy(users.id);
    return rows.filter(hasDataAccess).map((user) => user.id);
}

/** Whether anyone in AUTH_ALLOWED_EMAILS has an account. False with an owner signed up means a wrong list. */
export async function ownerAccountExists(): Promise<boolean> {
    const rows = await requireDb().select({ email: users.email }).from(users);
    const owners = ownerEmails();
    return rows.some((row) => owners.has(row.email.toLowerCase()));
}

/** The account linked to TELEGRAM_USER_ID. */
export async function findOwnerUser(): Promise<User | null> {
    const ownerId = ownerTelegramUserId();
    if (ownerId === null) return null;
    const [user] = await requireDb().select().from(users).where(eq(users.telegramUserId, ownerId)).limit(1);
    return user ?? null;
}

/** Called on a verified Google sign-in: the first one creates the account. */
export async function findOrCreateUser(email: string): Promise<User> {
    const existing = await getUserByEmail(email, { fresh: true });
    if (existing) return existing;

    const db = requireDb();
    let telegramUserId: number | null = null;
    const ownerId = ownerTelegramUserId();
    if (ownerId !== null && ownerEmails().has(email)) {
        const [holder] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.telegramUserId, ownerId))
            .limit(1);
        if (!holder) telegramUserId = ownerId;
    }

    await db.insert(users).values({ email, telegramUserId }).onConflictDoNothing({ target: users.email });
    const created = await getUserByEmail(email, { fresh: true });
    if (!created) throw new Error(`Could not create an account for ${email}`);
    return created;
}

/**
 * A one-time code the user sends to the bot as `/link <code>`. The bot then records the Telegram
 * account the message came from, so nobody can claim a Telegram ID they do not control.
 * Returns null when the account already has Telegram connected.
 */
export async function createTelegramLinkCode(userId: number): Promise<{ code: string; expiresAt: Date } | null> {
    let code = '';
    for (let i = 0; i < LINK_CODE_LENGTH; i++) {
        code += LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)];
    }
    const expiresAt = new Date(Date.now() + LINK_CODE_TTL_MS);
    const updated = await requireDb()
        .update(users)
        .set({ telegramLinkCode: code, telegramLinkCodeExpiresAt: expiresAt })
        .where(and(eq(users.id, userId), isNull(users.telegramUserId)))
        .returning({ id: users.id });
    return updated.length > 0 ? { code, expiresAt } : null;
}

export async function unlinkTelegram(user: User): Promise<void> {
    await requireDb()
        .update(users)
        .set({ telegramUserId: null, telegramLinkCode: null, telegramLinkCodeExpiresAt: null })
        .where(eq(users.id, user.id));
    userCache.delete(user.email);
}
