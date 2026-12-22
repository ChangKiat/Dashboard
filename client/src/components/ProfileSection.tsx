import { useEffect, useState } from 'react';
import { createTelegramLinkCode, disconnectTelegram, fetchProfile, type AuthUser } from '../api';
import ConfirmDialog from './ConfirmDialog';

const POLL_MS = 3000;

interface Props {
    user: AuthUser;
    /** Called with the fresh account whenever Telegram is connected or disconnected. */
    onUserChange: (user: AuthUser) => void;
}

export default function ProfileSection({ user, onUserChange }: Props) {
    const [link, setLink] = useState<{ code: string; expiresAt: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmDisconnect, setConfirmDisconnect] = useState(false);

    const linked = user.telegramUserId !== null;

    // While a code is on screen, watch for the bot to record the link, and drop the code once it expires.
    useEffect(() => {
        if (!link || linked) return;
        const timer = window.setInterval(() => {
            if (Date.now() > new Date(link.expiresAt).getTime()) {
                setLink(null);
                setError('That code expired. Get a new one.');
                return;
            }
            fetchProfile()
                .then(({ user: fresh }) => {
                    if (fresh.telegramUserId !== null) {
                        setLink(null);
                        onUserChange(fresh);
                    }
                })
                .catch(() => {
                    // Keep polling: one failed check should not lose the code.
                });
        }, POLL_MS);
        return () => window.clearInterval(timer);
    }, [link, linked, onUserChange]);

    async function onConnect() {
        setBusy(true);
        setError(null);
        try {
            setLink(await createTelegramLinkCode());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not create a code');
        } finally {
            setBusy(false);
        }
    }

    async function onDisconnect() {
        setConfirmDisconnect(false);
        setBusy(true);
        setError(null);
        try {
            await disconnectTelegram();
            onUserChange((await fetchProfile()).user);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not disconnect Telegram');
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="card profile-panel">
            <h3>Account</h3>
            <dl className="profile-fields">
                <dt>Google account</dt>
                <dd>{user.email}</dd>
                <dt>Telegram</dt>
                <dd>{linked ? `Connected (ID ${user.telegramUserId})` : 'Not connected (optional)'}</dd>
            </dl>

            {error && <p className="error">{error}</p>}

            {linked && (
                <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setConfirmDisconnect(true)}
                    disabled={busy}
                >
                    Disconnect Telegram
                </button>
            )}

            {!linked && !link && (
                <>
                    <p className="muted">
                        Optional: the dashboard works without Telegram. Connect it to get your daily
                        reports there. Logging through the bot is not open to every account yet.
                    </p>
                    <button type="button" className="btn-primary" onClick={onConnect} disabled={busy}>
                        {busy ? 'Getting a code…' : 'Connect Telegram'}
                    </button>
                </>
            )}

            {!linked && link && (
                <div className="profile-link-code">
                    <p>Send this message to the bot in Telegram within 10 minutes:</p>
                    <code>/link {link.code}</code>
                    <p className="muted">Waiting for the bot… this page updates by itself.</p>
                </div>
            )}

            <ConfirmDialog
                open={confirmDisconnect}
                title="Disconnect Telegram?"
                message="Until you connect again, the bot will not recognise you and you will get no reports in Telegram. The dashboard, your data and your daily bills and interest keep working."
                confirmLabel="Disconnect"
                onConfirm={onDisconnect}
                onCancel={() => setConfirmDisconnect(false)}
            />
        </div>
    );
}
