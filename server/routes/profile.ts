import { Router } from 'express';
import { currentUser, getSessionUser } from '../auth';
import { createTelegramLinkCode, unlinkTelegram } from '../users';
import { userView } from './auth';

const router = Router();

/** Always read from the database: the profile page polls this while waiting for the bot's /link. */
router.get('/', async (req, res) => {
    const user = await getSessionUser(req, { fresh: true });
    if (!user) {
        res.status(401).json({ error: 'Unauthorized' });
        return;
    }
    res.json({ user: userView(user) });
});

router.post('/telegram-link-code', async (_req, res) => {
    const link = await createTelegramLinkCode(currentUser(res).id);
    if (!link) {
        res.status(409).json({ error: 'Telegram is already connected. Disconnect it first.' });
        return;
    }
    res.json({ code: link.code, expiresAt: link.expiresAt.toISOString() });
});

router.delete('/telegram', async (_req, res) => {
    await unlinkTelegram(currentUser(res));
    res.json({ ok: true });
});

export default router;
