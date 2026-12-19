/** Vercel cron requests carry "Authorization: Bearer <CRON_SECRET>". Without the secret set, cron routes refuse. */
export function cronAuthorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}`;
}
