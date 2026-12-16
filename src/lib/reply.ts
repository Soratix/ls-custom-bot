/** Réponses visibles uniquement par la personne concernée. */
import { MessageFlags, type ButtonInteraction, type ChatInputCommandInteraction, type ModalSubmitInteraction, type StringSelectMenuInteraction } from 'discord.js';

export type Interactive = ChatInputCommandInteraction | ButtonInteraction | ModalSubmitInteraction | StringSelectMenuInteraction;

/** Réponse privée, que l'interaction ait déjà reçu une réponse ou non. */
export async function repondre(interaction: Interactive, content: string): Promise<void> {
  const payload = { content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } } as const;
  if (interaction.deferred && !interaction.replied) await interaction.editReply({ content, allowedMentions: { parse: [] } });
  else if (interaction.replied) await interaction.followUp(payload);
  else await interaction.reply(payload);
}

export const differer = (interaction: Interactive) => interaction.deferReply({ flags: MessageFlags.Ephemeral });

export const RESERVE_DIRECTION = '⛔ Réservé à la direction.';
export const RESERVE_ADMIN = '⛔ Réservé aux administrateurs du serveur.';
export const RESERVE_EMPLOYES = '⛔ Réservé aux employés.';

/** Découpe des lignes en blocs de `max` caractères, sans couper une ligne. */
export function enBlocs(lines: string[], max: number): string[] {
  const out: string[] = [];
  let bloc = '';
  for (const raw of lines) {
    const line = raw.slice(0, max);
    if (bloc && bloc.length + line.length + 1 > max) {
      out.push(bloc);
      bloc = line;
    } else bloc = bloc ? `${bloc}\n${line}` : line;
  }
  if (bloc) out.push(bloc);
  return out;
}

/** Liste qui tient dans un champ d'embed (1024 caractères). */
export function listeCourte(lines: string[], vide: string, max = 1000): string {
  if (!lines.length) return vide;
  const blocs = enBlocs(lines, max - 30);
  if (blocs.length === 1) return blocs[0]!;
  return `${blocs[0]}\n… et ${lines.length - blocs[0]!.split('\n').length} autre(s)`;
}
