import type { NextFunction, Request, Response } from 'express';

/** Other sites may not show the dashboard inside their own page, and files keep their declared type. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
}

/**
 * Refuses changes sent by another website, including other subdomains of ours: the session cookie
 * is SameSite=Lax, which still travels between subdomains. Browsers set Sec-Fetch-Site themselves
 * and pages cannot fake it. Callers that are not browsers (the cron ping) do not send it.
 * There are no CORS headers either, so other sites cannot read any reply.
 */
export function refuseOtherSites(req: Request, res: Response, next: NextFunction): void {
    const from = req.get('sec-fetch-site');
    const reading = req.method === 'GET' || req.method === 'HEAD';
    if (!reading && from && from !== 'same-origin' && from !== 'none') {
        res.status(403).json({ error: 'Requests from other websites are not allowed' });
        return;
    }
    next();
}
