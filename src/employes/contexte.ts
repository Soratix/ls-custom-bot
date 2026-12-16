/**
 * Auteur et motif d'un changement de grade fait par /employe. Discord signale ensuite le changement de rôle
 * par un événement séparé, qui relit ce contexte pour l'inscrire dans la fiche.
 */
const contexts = new Map<string, { byUserId: string; reason: string | null; expires: number }>();

export function noterContexteGrade(userId: string, byUserId: string, reason: string | null): void {
  contexts.set(userId, { byUserId, reason, expires: Date.now() + 30_000 });
}

export function contexteGrade(userId: string): { byUserId: string; reason: string | null } | null {
  const ctx = contexts.get(userId);
  if (ctx && ctx.expires >= Date.now()) return ctx;
  contexts.delete(userId);
  return null;
}

export const suffixeMotif = (ctx: { reason: string | null } | null) => (ctx?.reason ? `\nMotif : ${ctx.reason}` : '');
