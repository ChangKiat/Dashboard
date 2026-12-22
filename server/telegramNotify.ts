import { eq } from 'drizzle-orm';
import { requireDb } from '../agent/db/client';
import { currentUserId } from '../agent/db/owner';
import { users } from '../agent/db/schema';
import { ownerTelegramUserId } from './users';

/**
 * Messages go out through the AI Agent's bot (sendMessage works alongside the bot's own polling).
 * A private chat's id is the person's Telegram user id.
 */
async function sendMessage(chatId: number, text: string, parseMode?: 'Markdown'): Promise<void> {
    const res = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, parse_mode: parseMode }),
        signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Telegram sendMessage failed (${res.status}): ${body.slice(0, 200)}`);
    }
}

/** Never throws. A Markdown message that Telegram rejects is retried as plain text. */
async function deliver(chatId: number, message: string, markdown: boolean): Promise<boolean> {
    if (markdown) {
        try {
            await sendMessage(chatId, message, 'Markdown');
            return true;
        } catch (markdownError) {
            console.error('Telegram Markdown report failed, retrying as plain text:', markdownError);
        }
    }
    try {
        await sendMessage(chatId, message);
        return true;
    } catch (plainError) {
        console.error('Telegram report failed:', plainError);
        return false;
    }
}

/** The current user's chat, or null when there is no bot token or the account has no Telegram connected. */
export async function currentUserChatId(): Promise<number | null> {
    if (!process.env.TELEGRAM_BOT_TOKEN) return null;
    // Read now, not at the start of the run: someone may have disconnected in between.
    const [user] = await requireDb()
        .select({ telegramUserId: users.telegramUserId })
        .from(users)
        .where(eq(users.id, currentUserId()))
        .limit(1);
    return user?.telegramUserId ?? null;
}

const LOOKUP_RETRY_MS = [500, 2000];

/** Retried, because a report about a database problem is often sent during one. */
async function findReportChat(): Promise<number | null> {
    for (const wait of LOOKUP_RETRY_MS) {
        try {
            return await currentUserChatId();
        } catch {
            await new Promise((resolve) => setTimeout(resolve, wait));
        }
    }
    return currentUserChatId();
}

/** Sends a report to the current user, and only to them; never throws. Resolves false when nothing was sent. */
export async function sendTelegramReport(
    message: string,
    /**
     * `retried`: the caller tries again later, so a failed chat lookup needs no alert.
     * `problem`: something was not logged, so the operator is told when the person has no Telegram.
     */
    options: { markdown?: boolean; retried?: boolean; problem?: boolean } = { markdown: true }
): Promise<boolean> {
    let chatId: number | null;
    try {
        chatId = await findReportChat();
    } catch (error) {
        console.error('Telegram report failed: could not look up the chat:', error);
        // The report may say that a bill was not logged. Its content is personal, so only say it is missing.
        if (!options.retried) await sendOperatorAlert(
            `⚠️ A daily report for account #${currentUserId()} could not be sent: the database did not answer. ` +
                `Check that its bills and interest were logged.`
        );
        return false;
    }
    if (chatId === null) {
        console.warn(`Report for account #${currentUserId()} not sent: no TELEGRAM_BOT_TOKEN or no Telegram connected`);
        // Without the content, which is personal.
        if (options.problem) await sendOperatorAlert(
            `⚠️ Some daily bills or interest of account #${currentUserId()} could not be logged, and it has no ` +
                `Telegram connected to be told. The details are in its scheduled job runs.`
        );
        return false;
    }
    return deliver(chatId, message, options.markdown ?? false);
}

/** A problem with the server itself: goes to the person who runs it (TELEGRAM_USER_ID). Never throws. */
export async function sendOperatorAlert(message: string): Promise<boolean> {
    const chatId = ownerTelegramUserId();
    if (!process.env.TELEGRAM_BOT_TOKEN || chatId === null) {
        console.warn(`TELEGRAM_BOT_TOKEN or TELEGRAM_USER_ID is not set; alert not sent:\n${message}`);
        return false;
    }
    return deliver(chatId, message, true);
}
