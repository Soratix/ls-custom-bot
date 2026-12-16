/** Prise et fin de service, et leurs suites (rôle, message fixe, fiche, question en attente). */
import type { Guild, GuildMember } from 'discord.js';
import { roleId } from '../config/settings.js';
import { refreshPanel } from '../core/panels.js';
import type { FinService, Service } from '../db/schema.js';
import { refreshDossier } from '../employes/dossiers.js';
import { safeAddRole, safeRemoveRole } from '../lib/members.js';
import { LogColor, sendLog } from '../logs/index.js';
import { effacerQuestion } from './question.js';
import { majOuvert, ouvrir, serviceOuvert, servicesOuverts, terminer } from './repo.js';

async function majRole(guild: Guild, userId: string, enService: boolean): Promise<void> {
  if (!roleId('en_service')) return;
  const member = await guild.members.fetch(userId).catch(() => null);
  if (!member) return;
  const erreur = await (enService ? safeAddRole : safeRemoveRole)(member, 'en_service', enService ? 'Prise de service' : 'Fin de service');
  if (erreur) await sendLog(guild, { title: '⚠️ Rôle En service non mis à jour', description: erreur, color: LogColor.warning, target: member.user });
}

/** Ouvre un service. null si la personne est déjà en service. */
export async function prendreService(member: GuildMember, now = new Date()): Promise<Service | null> {
  const s = await ouvrir(member.id, now);
  if (!s) return null;
  await majRole(member.guild, member.id, true);
  void refreshPanel(member.guild, 'service');
  void refreshDossier(member.guild, member.id);
  return s;
}

/** Termine un service ouvert. null s'il vient d'être terminé autrement (clic et clôture simultanés). */
export async function finirService(guild: Guild, s: Service, fin: Date, raison: FinService, review = false): Promise<Service | null> {
  const fini = await terminer(s.id, fin, raison, review);
  if (!fini) return null;
  await apresFin(guild, fini);
  return fini;
}

/** Suites communes à toutes les fins de service. */
export async function apresFin(guild: Guild, s: Service): Promise<void> {
  await effacerQuestion(guild, s);
  await majRole(guild, s.userId, false);
  rafraichir(guild, s.userId);
}

/** Met à jour les messages fixes et la fiche, sans faire attendre l'utilisateur. */
export function rafraichir(guild: Guild, userId: string): void {
  void refreshPanel(guild, 'service');
  void refreshPanel(guild, 'verifier');
  void refreshDossier(guild, userId);
}

/** La personne confirme être en service : le compteur repart. null si le service est déjà terminé. */
export async function confirmerPresence(guild: Guild, s: Service, now = new Date()): Promise<Service | null> {
  const maj = await majOuvert(s.id, { confirmedAt: now, askedAt: null, waitingSince: null, lastAskAt: null, reminders: 0, askChannelId: null, askMessageId: null });
  if (maj) void refreshPanel(guild, 'verifier');
  return maj;
}

/** Employé parti de l'équipe ou du serveur : son service éventuel s'arrête. */
export async function terminerPourDepart(guild: Guild, userId: string): Promise<void> {
  const s = await serviceOuvert(userId);
  if (s) await finirService(guild, s, s.askedAt ?? new Date(), 'depart');
}

/** Module désactivé : plus personne ne pourrait terminer son service. Retourne le nombre de services arrêtés. */
export async function terminerTout(guild: Guild): Promise<number> {
  const ouverts = await servicesOuverts();
  for (const s of ouverts) await finirService(guild, s, s.askedAt ?? new Date(), 'direction');
  return ouverts.length;
}
