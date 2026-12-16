/**
 * Faux serveur Discord pour les tests : discord.js tourne réellement, seules les requêtes HTTP sont simulées.
 * Les limites de l'API les plus faciles à dépasser sont contrôlées ; un dépassement renvoie une erreur comme Discord.
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PNG } from 'pngjs';

export const IDS = { guild: '100000000000000001', bot: '100000000000000002', proprio: '100000000000000003' };
process.env['DISCORD_TOKEN'] = 'jeton-de-test';
process.env['GUILD_ID'] = IDS.guild;
process.env['DATA_DIR'] ??= mkdtempSync(path.join(tmpdir(), 'bot-ls-'));

const { Client, ClientUser, GatewayIntentBits, PermissionsBitField } = await import('discord.js');

type J = Record<string, any>;
let compteur = 200000000000000000n;
export const nouvelId = () => String((compteur += 1n));

const tag = (id: string) => ({ id, username: `u${id.slice(-4)}`, discriminator: '0', global_name: null, avatar: null, bot: id === IDS.bot });
export const PERMS_BOT = new PermissionsBitField(['ViewChannel', 'SendMessages', 'SendMessagesInThreads', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'ManageNicknames', 'ManageRoles', 'ManageChannels', 'ManageThreads']).bitfield.toString();

function controler(m: J): string[] {
  const e: string[] = [];
  if ((m.content ?? '').length > 2000) e.push('content > 2000');
  if ((m.embeds ?? []).length > 10) e.push('plus de 10 embeds');
  let total = 0;
  for (const x of m.embeds ?? []) {
    const taille = (s: string | undefined, max: number, nom: string) => {
      if ((s ?? '').length > max) e.push(`${nom} > ${max}`);
      total += (s ?? '').length;
    };
    taille(x.title, 256, 'titre');
    taille(x.description, 4096, 'description');
    taille(x.footer?.text, 2048, 'pied');
    if ((x.fields ?? []).length > 25) e.push('plus de 25 champs');
    for (const f of x.fields ?? []) {
      if (!f.name || !f.value) e.push(`champ vide « ${f.name} »`);
      taille(f.name, 256, 'nom de champ');
      taille(f.value, 1024, `champ « ${f.name} »`);
    }
  }
  if (total > 6000) e.push('embeds > 6000 caractères');
  for (const row of m.components ?? []) {
    for (const c of row.components ?? []) {
      if ((c.custom_id ?? '').length > 100) e.push('custom_id > 100');
      if (c.type === 3) {
        if (!c.options?.length || c.options.length > 25) e.push('menu : 1 à 25 options');
        if (new Set(c.options.map((o: J) => o.value)).size !== c.options.length) e.push('menu : valeurs en double');
        for (const o of c.options) if (o.label.length > 100 || (o.description ?? '').length > 100) e.push('option > 100');
      }
      if (c.type === 4 && (c.label.length > 45 || (c.value ?? '').length > (c.max_length ?? 4000))) e.push(`champ de formulaire invalide « ${c.label} »`);
    }
  }
  if (m.title && m.title.length > 45) e.push('titre de formulaire > 45');
  return e;
}

export interface Reponse {
  /** Type de rappel Discord : 4 message, 5 différé, 6 mise à jour différée, 7 mise à jour, 8 autocomplétion, 9 formulaire. */
  type: number;
  data: J;
  /** Derniers textes visibles par la personne. */
  textes: string[];
  supprime: boolean;
}

export async function creerFaux() {
  const channels = new Map<string, J>();
  const messages = new Map<string, J>();
  const members = new Map<string, J>();
  const roles = new Map<string, J>();
  const reponses = new Map<string, Reponse>();
  const erreurs: string[] = [];
  const mpFermes = new Set<string>();
  /** Requêtes à faire échouer : « METHODE /debut/du/chemin ». */
  const pannes = new Set<string>();
  const requetes: string[] = [];

  const json = (data: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(data), { status, headers: status === 204 ? {} : { 'content-type': 'application/json' } });
  const refus = (status: number, code: number, message: string) => json({ code, message }, status);

  async function corps(init: J): Promise<J> {
    if (!init.body) return {};
    if (typeof init.body === 'string') return JSON.parse(init.body);
    if (init.body instanceof FormData) {
      const data = JSON.parse(String(init.body.get('payload_json')));
      data._fichiers = [...init.body.entries()].filter(([k]: [string, unknown]) => k !== 'payload_json').map(([, f]: [string, any]) => f);
      return data;
    }
    throw new Error('corps inattendu');
  }

  function poster(channelId: string, data: J): J {
    const m = {
      id: nouvelId(), channel_id: channelId, author: tag(IDS.bot), content: '', embeds: [], components: [], attachments: [], mentions: [], mention_roles: [],
      timestamp: new Date().toISOString(), edited_timestamp: null, tts: false, mention_everyone: false, pinned: false, type: 0, ...data,
    };
    messages.set(m.id, m);
    return m;
  }

  async function makeRequest(url: string, init: J): Promise<Response> {
    const u = new URL(url);
    const p = u.pathname.replace(/^\/api\/v\d+/, '');
    const method = init.method as string;
    const cle = `${method} ${p}`;
    requetes.push(cle);
    if ([...pannes].some((x) => cle.startsWith(x))) return refus(403, 50013, 'Missing Permissions');
    const body = await corps(init);
    if (/messages|callback|webhooks/.test(p)) {
      const problemes = controler(p.endsWith('/callback') ? (body.data ?? {}) : body);
      if (problemes.length) {
        erreurs.push(`${cle} : ${problemes.join(', ')}`);
        return refus(400, 50035, problemes.join(', '));
      }
    }
    let m: RegExpExecArray | null;
    const est = (verbe: string, re: RegExp) => method === verbe && (m = re.exec(p)) !== null;

    if (est('POST', /^\/interactions\/(\d+)\/([^/]+)\/callback$/)) {
      const r = reponses.get(m![2]!)!;
      if (r.type) { erreurs.push('interaction déjà acquittée'); return refus(400, 40060, 'already acknowledged'); }
      Object.assign(r, { type: body.type, data: body.data ?? {} });
      if (body.data?.content) r.textes.push(body.data.content);
      return u.searchParams.get('with_response') ? json({ interaction: { id: m![1], type: 2 }, resource: { type: body.type } }) : json(null, 204);
    }
    if ((m = /^\/webhooks\/\d+\/([^/]+)(?:\/messages\/(.+))?$/.exec(p))) {
      const r = reponses.get(m[1]!)!;
      if (!r.type) erreurs.push(`${cle} avant tout accusé de réception`);
      if (method === 'DELETE') { r.supprime = true; return json(null, 204); }
      if (body.content) r.textes.push(body.content);
      if (method === 'PATCH') r.data = { ...r.data, ...body };
      return json({ ...poster('0', {}), ...body, _fichiers: undefined, channel_id: [...channels.keys()][0] });
    }
    if (est('GET', /^\/users\/(\d+)$/)) return json(tag(m![1]!));
    if (est('POST', /^\/users\/@me\/channels$/)) {
      const id = `3${String(body.recipient_id).slice(1)}`;
      if (!channels.has(id)) channels.set(id, { id, type: 1, recipients: [tag(body.recipient_id)], _mp: body.recipient_id });
      return json(channels.get(id));
    }
    if (est('POST', /^\/channels\/(\d+)\/messages$/)) {
      const c = channels.get(m![1]!);
      if (!c) return refus(404, 10003, 'Unknown Channel');
      if (c._mp && mpFermes.has(c._mp)) return refus(403, 50007, 'Cannot send messages to this user');
      const { _fichiers, ...data } = body;
      const msg = poster(c.id, data);
      msg._fichiers = _fichiers;
      return json(msg);
    }
    if (est('GET', /^\/channels\/(\d+)\/messages$/)) return json([...messages.values()].filter((x) => x.channel_id === m![1] && (!u.searchParams.get('before') || BigInt(x.id) < BigInt(u.searchParams.get('before')!))).reverse().slice(0, 100));
    if ((m = /^\/channels\/(\d+)\/messages\/(\d+)$/.exec(p))) {
      const msg = messages.get(m[2]!);
      if (!msg) return refus(404, 10008, 'Unknown Message');
      if (method === 'DELETE') { messages.delete(m[2]!); return json(null, 204); }
      if (method === 'PATCH') Object.assign(msg, body);
      return json(msg);
    }
    if (est('POST', /^\/channels\/(\d+)\/threads$/)) {
      const id = nouvelId();
      const t = { id, type: 11, guild_id: IDS.guild, parent_id: m![1], name: body.name, owner_id: IDS.bot, applied_tags: body.applied_tags ?? [], message_count: 0, member_count: 1, thread_metadata: { archived: false, locked: false, auto_archive_duration: 4320, archive_timestamp: new Date().toISOString() } };
      channels.set(id, t);
      const msg = poster(id, body.message);
      messages.delete(msg.id);
      msg.id = id;
      messages.set(id, msg);
      return json(t);
    }
    if ((m = /^\/channels\/(\d+)\/permissions\/(\d+)$/.exec(p))) {
      const c = channels.get(m[1]!)!;
      c.permission_overwrites = c.permission_overwrites.filter((o: J) => o.id !== m![2]);
      if (method === 'PUT') c.permission_overwrites.push({ id: m[2], type: body.type, allow: body.allow ?? '0', deny: body.deny ?? '0' });
      (client as any).actions.ChannelUpdate.handle(structuredClone(c));
      return json(null, 204);
    }
    if ((m = /^\/channels\/(\d+)$/.exec(p))) {
      const c = channels.get(m[1]!);
      if (!c) return refus(404, 10003, 'Unknown Channel');
      if (method === 'DELETE') { channels.delete(c.id); (client as any).actions.ChannelDelete.handle(c); return json(c); }
      if (method === 'PATCH') {
        const { archived, locked, ...reste } = body;
        if (c.thread_metadata?.archived && archived !== false) return refus(400, 50083, 'Thread is archived');
        Object.assign(c, reste);
        if (archived !== undefined) c.thread_metadata.archived = archived;
        if (locked !== undefined) c.thread_metadata.locked = locked;
      }
      return json(c);
    }
    if (est('POST', /^\/guilds\/\d+\/channels$/)) return json(ajouterSalon(body.name, body.type, { parent_id: body.parent_id, topic: body.topic, permission_overwrites: body.permission_overwrites ?? [] }, false));
    if ((m = /^\/guilds\/\d+\/members\/(\d+)\/roles\/(\d+)$/.exec(p))) {
      const x = members.get(m[1]!)!;
      x.roles = x.roles.filter((r: string) => r !== m![2]);
      if (method === 'PUT') x.roles.push(m[2]);
      majMembre(x);
      return json(null, 204);
    }
    if ((m = /^\/guilds\/\d+\/members\/(\d+)$/.exec(p))) {
      const x = members.get(m[1]!);
      if (!x) return refus(404, 10007, 'Unknown Member');
      if (method === 'PATCH') {
        Object.assign(x, body);
        majMembre(x);
      }
      return json(x);
    }
    erreurs.push(`requête non simulée : ${cle}`);
    return refus(404, 0, 'non simulé');
  }

  const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers], rest: { makeRequest: makeRequest as any, retries: 0 } });
  client.rest.setToken('x');
  client.token = 'x';
  (client as any).user = new (ClientUser as any)(client, tag(IDS.bot));
  (client as any).application = { id: IDS.bot };
  const actions = (client as any).actions;

  function majMembre(x: J) {
    setImmediate(() => actions.GuildMemberUpdate.handle({ ...structuredClone(x), guild_id: IDS.guild }, { id: 0, status: 0 }));
  }

  const everyone = { id: IDS.guild, name: '@everyone', position: 0, permissions: new PermissionsBitField(['ViewChannel', 'SendMessages', 'ReadMessageHistory']).bitfield.toString(), color: 0, colors: {}, hoist: false, managed: false, mentionable: false, flags: 0 };
  roles.set(IDS.guild, everyone);
  const guild = (client.guilds as any)._add({
    id: IDS.guild, name: 'LS Custom', owner_id: IDS.proprio, member_count: 12, roles: [everyone], channels: [], members: [], emojis: [], stickers: [], features: [], threads: [],
    presences: [], voice_states: [], stage_instances: [], soundboard_sounds: [], preferred_locale: 'fr', afk_timeout: 300, system_channel_flags: 0, verification_level: 1,
  }) as import('discord.js').Guild;

  function ajouterRole(name: string, position: number, permissions = '0', managed = false): string {
    const r = { ...everyone, id: nouvelId(), name, position, permissions, managed };
    roles.set(r.id, r);
    (guild.roles as any)._add(r);
    return r.id;
  }
  function ajouterSalon(name: string, type = 0, extra: J = {}, emettre = true): J {
    const c = { id: nouvelId(), guild_id: IDS.guild, name, type, position: 1, permission_overwrites: [], parent_id: null, available_tags: type === 15 ? [{ id: '1', name: 'Actif', moderated: false }, { id: '2', name: 'Archivé', moderated: false }] : undefined, ...extra };
    channels.set(c.id, c);
    if (emettre) (client.channels as any)._add(structuredClone(c), guild);
    return c;
  }
  function ajouterMembre(rolesMembre: string[] = [], id = nouvelId()): string {
    const x = { user: tag(id), nick: null, roles: rolesMembre, joined_at: new Date().toISOString(), deaf: false, mute: false, flags: 0, avatar: null };
    members.set(id, x);
    (guild.members as any)._add(structuredClone(x));
    return id;
  }
  const roleBot = ajouterRole('Bot LS', 50, PERMS_BOT, true);
  ajouterMembre([roleBot], IDS.bot);
  ajouterMembre([], IDS.proprio);

  const { handleInteraction } = await import('../src/core/interactions.js');

  async function interagir(userId: string, type: number, data: J, extra: J = {}): Promise<Reponse> {
    const token = `jeton${nouvelId()}`;
    const r: Reponse = { type: 0, data: {}, textes: [], supprime: false };
    reponses.set(token, r);
    const enMp = extra.mp;
    const member = structuredClone(members.get(userId)) ?? { user: tag(userId), roles: [] };
    const brut = {
      id: nouvelId(), application_id: IDS.bot, type, token, version: 1, data, locale: 'fr', entitlements: [], attachment_size_limit: 10_000_000, authorizing_integration_owners: {},
      channel_id: extra.channel ?? salons.general, channel: { id: extra.channel ?? salons.general, type: enMp ? 1 : 0 },
      ...(extra.message ? { message: structuredClone({ ...extra.message, _fichiers: undefined }) } : {}),
      ...(enMp ? { user: tag(userId) } : { guild_id: IDS.guild, member: { ...member, permissions: '0' } }),
    };
    const recue = new Promise<any>((ok) => client.once('interactionCreate', ok));
    actions.InteractionCreate.handle(brut);
    await handleInteraction(await recue);
    await repos();
    return r;
  }

  /** Commande : options sous la forme { nom: valeur } ; les objets { user }, { role }, { salon } sont résolus. */
  function commande(userId: string, chemin: string, options: J = {}, extra: J = {}): Promise<Reponse> {
    const [name, ...subs] = chemin.split(' ');
    const resolved: J = { users: {}, members: {}, roles: {}, channels: {}, attachments: {} };
    let opts: J[] = Object.entries(options).map(([nom, v]) => {
      if (v?.user) {
        resolved.users[v.user] = tag(v.user);
        if (members.has(v.user)) {
          const { user: _, ...membre } = structuredClone(members.get(v.user)!);
          resolved.members[v.user] = { ...membre, permissions: '0' };
        }
        return { name: nom, type: 6, value: v.user };
      }
      if (v?.role) { resolved.roles[v.role] = roles.get(v.role); return { name: nom, type: 8, value: v.role }; }
      if (v?.salon) { resolved.channels[v.salon] = channels.get(v.salon); return { name: nom, type: 7, value: v.salon }; }
      return { name: nom, type: typeof v === 'boolean' ? 5 : typeof v === 'number' ? 4 : 3, value: v };
    });
    for (const [i, s] of subs.reverse().entries()) opts = [{ name: s, type: i === 0 ? 1 : 2, options: opts }];
    return interagir(userId, 2, { id: '1', name, type: 1, options: opts, resolved }, extra);
  }
  const bouton = (userId: string, custom_id: string, extra: J = {}) => interagir(userId, 3, { custom_id, component_type: 2 }, { message: poster(salons.general, {}), ...extra });
  const menu = (userId: string, custom_id: string, value: string, extra: J = {}) => interagir(userId, 3, { custom_id, component_type: 3, values: [value] }, { message: poster(salons.general, {}), ...extra });
  const formulaire = (userId: string, custom_id: string, champs: Record<string, string>, extra: J = {}) =>
    interagir(userId, 5, { custom_id, components: Object.entries(champs).map(([k, value]) => ({ type: 1, components: [{ type: 4, custom_id: k, value }] })) }, extra);

  /** Attend la fin des tâches lancées sans attente (fiches, messages fixes). */
  async function repos() {
    for (let calme = 0, vu = -1; calme < 4; ) {
      await new Promise((ok) => setTimeout(ok, 8));
      if (requetes.length === vu) calme++;
      else { calme = 0; vu = requetes.length; }
    }
  }

  const salons = { general: ajouterSalon('general').id as string };
  const dans = (channelId: string) => [...messages.values()].filter((x) => x.channel_id === channelId);
  const mpDe = (userId: string) => dans(`3${userId.slice(1)}`);

  return { client, guild, channels, messages, members, roles, erreurs, pannes, mpFermes, requetes, ajouterRole, ajouterSalon, ajouterMembre, commande, bouton, menu, formulaire, repos, dans, mpDe, actions, tag };
}

/** Image unie, pour les tests de bannière. */
export function pngUni(width: number, height: number, [r, g, b]: [number, number, number]): PNG {
  const img = new PNG({ width, height });
  for (let i = 0; i < img.data.length; i += 4) img.data.set([r, g, b, 255], i);
  return img;
}
