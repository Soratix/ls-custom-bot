/** Suites d'un changement de grade, d'une arrivée ou d'un départ du serveur. */
import type { GuildMember, PartialGuildMember } from 'discord.js';
import { annulerPourDepart } from '../absences/service.js';
import { accueillir } from '../accueil/message.js';
import { gradeRoleIds, hasDirectionGrade, highestGrade } from '../config/grades.js';
import { isModuleOn, roleId } from '../config/settings.js';
import { env } from '../env.js';
import { isStaff, safeAddRole, safeRemoveRole } from '../lib/members.js';
import { LogColor, sendLog } from '../logs/index.js';
import { rendreAcces } from '../partenaires/acces.js';
import { terminerPourDepart } from '../service/actions.js';
import { contexteGrade, suffixeMotif } from './contexte.js';
import { addDossierEvent, archiveOnLeave, reconcileDossier } from './dossiers.js';
import { syncNickname } from './fiches.js';

const concerne = (m: GuildMember | PartialGuildMember) => m.guild.id === env.GUILD_ID && !m.user?.bot;

export async function onMemberJoin(member: GuildMember): Promise<void> {
  if (!concerne(member)) return;
  const erreurs: string[] = [];
  for (const key of ['separateur_statuts', 'citoyen'] as const) {
    const e = roleId(key) ? await safeAddRole(member, key, 'Arrivée sur le serveur') : null;
    if (e) erreurs.push(e);
  }
  await sendLog(member.guild, { title: '👋 Arrivée', description: erreurs.length ? erreurs.map((e) => `⚠️ ${e}`).join('\n') : undefined, color: erreurs.length ? LogColor.warning : LogColor.info, target: member.user });
  if (isModuleOn('partenaires')) await rendreAcces(member);
  if (isModuleOn('accueil')) await accueillir(member);
}

export async function onMemberLeave(member: GuildMember | PartialGuildMember): Promise<void> {
  if (!concerne(member)) return;
  await terminerPourDepart(member.guild, member.id);
  await annulerPourDepart(member.guild, member.id);
  if (await archiveOnLeave(member.guild, member.id)) {
    await sendLog(member.guild, { title: '🗄️ Fiche archivée (départ du serveur)', color: LogColor.neutral, target: member.user });
  }
}

export async function onMemberUpdate(avant: GuildMember | PartialGuildMember, member: GuildMember): Promise<void> {
  if (!concerne(member)) return;
  if (!avant.partial && !gradeRoleIds().some((id) => avant.roles.cache.has(id) !== member.roles.cache.has(id))) return;

  const ancien = avant.partial ? null : highestGrade(avant);
  const nouveau = highestGrade(member);
  const { erreurs, fiche } = await synchroniserMembre(member, 'Changement de grade');
  // Embauche, retour et départ sont déjà inscrits par la fiche elle-même.
  if (!fiche && ancien && nouveau && ancien.roleId !== nouveau.roleId) {
    const ctx = contexteGrade(member.id);
    await addDossierEvent(member.guild, member.id, nouveau.position > ancien.position ? 'promotion' : 'retrogradation', `**${ancien.label}** → **${nouveau.label}**${suffixeMotif(ctx)}`, ctx?.byUserId);
  }
  if (!isStaff(member)) {
    await terminerPourDepart(member.guild, member.id);
    await annulerPourDepart(member.guild, member.id);
  }
  if (erreurs.length) {
    await sendLog(member.guild, { title: '⚠️ Mise à jour incomplète', description: erreurs.join('\n'), color: LogColor.warning, target: member.user });
  }
}

/** Rôles Employé / Direction, séparateurs, pseudo et fiche en accord avec les grades. */
export async function synchroniserMembre(member: GuildMember, raison: string) {
  const erreurs: string[] = [];
  let modifie = false;
  const employe = isStaff(member);
  const voulus = [['personnel', employe], ['separateur_grades', employe], ['direction', hasDirectionGrade(member)], ['separateur_statuts', true]] as const;
  for (const [key, voulu] of voulus) {
    const id = roleId(key);
    if (!id || member.roles.cache.has(id) === voulu) continue;
    const erreur = await (voulu ? safeAddRole : safeRemoveRole)(member, key, raison);
    if (erreur) erreurs.push(erreur);
    else modifie = true;
  }
  const pseudo = await syncNickname(member, raison);
  // Discord interdit de renommer le propriétaire : inutile de le signaler à chaque fois.
  if (pseudo.changed && pseudo.error && member.id !== member.guild.ownerId) erreurs.push(`Pseudo attendu « ${pseudo.nick} » : ${pseudo.error}`);
  else if (pseudo.changed && !pseudo.error) modifie = true;
  const fiche = await reconcileDossier(member);
  return { erreurs, fiche, modifie: modifie || !!fiche };
}
