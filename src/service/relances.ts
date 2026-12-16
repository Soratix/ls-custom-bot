/** Suivi des oublis de fin de service : question, relances, clôture. Appelé régulièrement par l'horloge. */
import type { Guild } from 'discord.js';
import { refreshPanel } from '../core/panels.js';
import type { Service } from '../db/schema.js';
import { displayRpName } from '../employes/fiches.js';
import { formatDuree, tsDiscord } from '../lib/dates.js';
import { logger } from '../logger.js';
import { LogColor, sendLog } from '../logs/index.js';
import { confirmerPresence, finirService } from './actions.js';
import { decider } from './calcul.js';
import { effacerQuestion, envoyerQuestion } from './question.js';
import { lireReglages, majOuvert, servicesOuverts } from './repo.js';

export async function verifierServices(guild: Guild, now = new Date()): Promise<void> {
  const reglages = lireReglages();
  for (const s of await servicesOuverts()) {
    try {
      // Système coupé pendant qu'une question attendait : on l'oublie.
      if (reglages.question <= 0) {
        if (s.askedAt) {
          await effacerQuestion(guild, s);
          await confirmerPresence(guild, s, now);
        }
        continue;
      }
      const decision = decider(s, reglages, now);
      if (decision === 'rien') continue;
      if (decision === 'cloture') {
        await cloturer(guild, s);
        continue;
      }
      const maj = await majOuvert(
        s.id,
        decision === 'question' ? { askedAt: now, waitingSince: now, lastAskAt: now, reminders: 0 } : { lastAskAt: now, reminders: s.reminders + 1 },
      );
      if (maj) await envoyerQuestion(guild, maj);
      // Sans fin automatique, les services sans réponse apparaissent dans « À vérifier ».
      if (reglages.cloture <= 0) void refreshPanel(guild, 'verifier');
    } catch (err) {
      logger.error(`Service n°${s.id} : vérification impossible`, err);
    }
  }
}

async function cloturer(guild: Guild, s: Service): Promise<void> {
  const fini = await finirService(guild, s, s.askedAt!, 'auto', true);
  if (!fini) return;
  const duree = formatDuree(fini.endedAt!.getTime() - fini.startedAt.getTime());
  const user = await guild.client.users.fetch(s.userId).catch(() => null);
  await user
    ?.send(
      `🔴 Sans réponse de ta part, ton service au LS Custom a été terminé à ${tsDiscord(fini.endedAt!, 't')} (durée retenue : **${duree}**).\n` +
        'Si c’est une erreur, préviens la direction : elle peut corriger les heures.',
    )
    .catch(() => {});
  await sendLog(guild, {
    title: '⏱️ Service terminé automatiquement',
    description: `**${await displayRpName(null, s.userId)}** n’a pas répondu. Durée retenue : **${duree}**. À contrôler dans « À vérifier ».`,
    color: LogColor.warning,
    target: user ?? undefined,
  });
}

/** Après un redémarrage, une question en attente retrouve un délai complet : la personne n'a pas pu y répondre. */
export async function reprendreApresArret(guild: Guild, now = new Date()): Promise<void> {
  for (const s of await servicesOuverts()) {
    if (!s.askedAt) continue;
    const maj = await majOuvert(s.id, { waitingSince: now, lastAskAt: now });
    if (maj) await envoyerQuestion(guild, maj);
  }
}
