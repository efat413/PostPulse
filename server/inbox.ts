import crypto from 'node:crypto';
import {
  INBOX_PLATFORMS,
  INBOX_PLATFORM_CAPABILITIES,
  INBOX_PLATFORM_META,
  type InboxAttachment,
  type InboxChannelPingResult,
  type InboxSupportedPlatform,
} from '../src/types.ts';
import { decryptCredentials, maskSecret } from './crypto.ts';
import { resolveIntegrationKey } from './integrationKeys.ts';
import { validatePublicHttpsUrl } from './publishers.ts';
import type {
  DatabaseSchema,
  StoredInboxConversation,
  StoredInboxMessage,
  StoredMessagingChannel,
} from './store.ts';

export function isSupportedInboxPlatform(value: unknown): value is InboxSupportedPlatform {
  return typeof value === 'string' && INBOX_PLATFORMS.includes(value as InboxSupportedPlatform);
}

export function hashVerifyToken(token: string): string {
  return crypto.createHash('sha256').update(token.trim()).digest('hex');
}

export function matchesHashConstantTime(plain: string, storedHash: string | null | undefined): boolean {
  if (!plain || !storedHash) return false;
  const candidate = hashVerifyToken(plain);
  const a = Buffer.from(candidate, 'hex');
  const b = Buffer.from(storedHash, 'hex');
  if (a.length !== b.length || a.length === 0) return false;
  return crypto.timingSafeEqual(a, b);
}

export function verifyMetaWebhookSignature(rawBody: string, signatureHeader: string | null): {
  ok: boolean;
  checked: boolean;
} {
  const appSecret = resolveIntegrationKey('META_APP_SECRET');
  if (!appSecret) {
    return { ok: true, checked: false };
  }
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return { ok: false, checked: true };
  }
  const providedHex = signatureHeader.slice('sha256='.length).trim().toLowerCase();
  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody, 'utf8')
    .digest('hex')
    .toLowerCase();

  try {
    const a = Buffer.from(providedHex, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length || a.length === 0) {
      return { ok: false, checked: true };
    }
    return { ok: crypto.timingSafeEqual(a, b), checked: true };
  } catch {
    return { ok: false, checked: true };
  }
}

export function validateInboxChannelInput(
  platform: InboxSupportedPlatform,
  rawCreds: unknown
):
  | {
      ok: true;
      sanitizedCreds: Record<string, string>;
      externalId: string;
      maskedHint: string;
      verifyToken: string | null;
    }
  | { ok: false; error: string } {
  if (!rawCreds || typeof rawCreds !== 'object') {
    return { ok: false, error: 'Missing channel credentials.' };
  }
  const src = rawCreds as Record<string, unknown>;
  const get = (key: string) => (typeof src[key] === 'string' ? src[key].trim() : '');
  const verifyTokenRaw = get('verifyToken');
  if (verifyTokenRaw && (verifyTokenRaw.length < 6 || verifyTokenRaw.length > 128)) {
    return { ok: false, error: 'Webhook verify token must be between 6 and 128 characters.' };
  }

  if (platform === 'whatsapp') {
    const phoneNumberId = get('phoneNumberId');
    const accessToken = get('accessToken');
    if (!/^[0-9]{5,40}$/.test(phoneNumberId)) {
      return { ok: false, error: 'Enter a valid numeric WhatsApp Phone Number ID.' };
    }
    if (!accessToken || accessToken.length < 20) {
      return { ok: false, error: 'Enter a valid WhatsApp Cloud API Access Token.' };
    }
    return {
      ok: true,
      sanitizedCreds: { phoneNumberId, accessToken },
      externalId: phoneNumberId,
      maskedHint: `ID ••••${phoneNumberId.slice(-4)} · ${maskSecret(accessToken)}`,
      verifyToken: verifyTokenRaw || null,
    };
  }

  if (platform === 'facebook') {
    const pageId = get('pageId');
    const pageAccessToken = get('pageAccessToken');
    if (!/^[0-9a-zA-Z._-]{3,64}$/.test(pageId)) {
      return { ok: false, error: 'Enter a valid Facebook Page ID.' };
    }
    if (!pageAccessToken || pageAccessToken.length < 20) {
      return { ok: false, error: 'Enter a valid Facebook Page Access Token.' };
    }
    return {
      ok: true,
      sanitizedCreds: { pageId, pageAccessToken },
      externalId: pageId,
      maskedHint: `Page ••••${pageId.slice(-4)} · ${maskSecret(pageAccessToken)}`,
      verifyToken: verifyTokenRaw || null,
    };
  }

  if (platform === 'instagram') {
    const igUserId = get('igUserId');
    const accessToken = get('accessToken');
    if (!/^[0-9]{5,40}$/.test(igUserId)) {
      return { ok: false, error: 'Enter a valid numeric Instagram Business Account ID.' };
    }
    if (!accessToken || accessToken.length < 20) {
      return { ok: false, error: 'Enter a valid Meta Graph Access Token.' };
    }
    return {
      ok: true,
      sanitizedCreds: { igUserId, accessToken },
      externalId: igUserId,
      maskedHint: `IG ••••${igUserId.slice(-4)} · ${maskSecret(accessToken)}`,
      verifyToken: verifyTokenRaw || null,
    };
  }

  // telegram
  const botToken = get('botToken');
  const botUsername = get('botUsername').replace(/^@+/, '');
  if (!/^\d{5,15}:[A-Za-z0-9_-]{20,}$/.test(botToken)) {
    return { ok: false, error: 'Enter a valid Telegram Bot Token (format: 123456:ABC-DEF...).' };
  }
  const externalId = botUsername ? `@${botUsername}` : `bot_${botToken.split(':')[0]}`;
  return {
    ok: true,
    sanitizedCreds: { botToken, botUsername: botUsername ? `@${botUsername}` : '' },
    externalId,
    maskedHint: `${externalId} · ${maskSecret(botToken)}`,
    verifyToken: verifyTokenRaw || null,
  };
}

export async function pingMessagingChannel(
  channel: StoredMessagingChannel
): Promise<InboxChannelPingResult> {
  const startedAt = Date.now();
  const checkedAt = new Date().toISOString();
  const creds = decryptCredentials(channel.encryptedCredentials);
  if (!creds) {
    return {
      ok: false,
      platform: channel.platform,
      latencyMs: 0,
      message: 'Stored credentials could not be decrypted. Please reconnect this channel.',
      checkedAt,
    };
  }

  try {
    if (channel.platform === 'telegram') {
      const botToken = creds.botToken?.trim() || '';
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/getMe`, {
        signal: AbortSignal.timeout(10000),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { username?: string; first_name?: string };
      } | null;
      const ok = res.ok && Boolean(data?.ok);
      const identity = data?.result?.username
        ? `@${data.result.username}`
        : data?.result?.first_name;
      return {
        ok,
        platform: 'telegram',
        httpStatus: res.status,
        latencyMs: Math.max(1, Date.now() - startedAt),
        remoteIdentity: identity,
        message: ok
          ? `Connected to Telegram bot ${identity || 'account'}.`
          : data?.description || `Telegram API returned HTTP ${res.status}.`,
        checkedAt,
      };
    }

    const nodeId =
      channel.platform === 'whatsapp'
        ? creds.phoneNumberId
        : channel.platform === 'facebook'
          ? creds.pageId
          : creds.igUserId;
    const token =
      channel.platform === 'facebook' ? creds.pageAccessToken : creds.accessToken;
    const fields =
      channel.platform === 'whatsapp'
        ? 'display_phone_number,verified_name'
        : channel.platform === 'facebook'
          ? 'id,name'
          : 'id,username,name';

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(nodeId || '')}?fields=${encodeURIComponent(fields)}`,
      {
        headers: { Authorization: `Bearer ${token || ''}` },
        signal: AbortSignal.timeout(10000),
      }
    );
    const data = (await res.json().catch(() => null)) as {
      name?: string;
      username?: string;
      display_phone_number?: string;
      verified_name?: string;
      error?: { message?: string };
    } | null;
    const identity =
      data?.verified_name || data?.display_phone_number || data?.username || data?.name;
    return {
      ok: res.ok,
      platform: channel.platform,
      httpStatus: res.status,
      latencyMs: Math.max(1, Date.now() - startedAt),
      remoteIdentity: identity,
      message: res.ok
        ? `Verified ${INBOX_PLATFORM_META[channel.platform].shortName}${identity ? `: ${identity}` : ''}.`
        : data?.error?.message || `Meta Graph API returned HTTP ${res.status}.`,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      platform: channel.platform,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message: err instanceof Error ? err.message : 'Unable to reach provider API.',
      checkedAt,
    };
  }
}

export async function sendChannelReply(params: {
  channel: StoredMessagingChannel;
  recipientExternalId: string;
  text: string;
  attachment?: InboxAttachment;
  lastInboundAt?: string | null;
}): Promise<{ ok: boolean; externalMessageId?: string; error?: string }> {
  const { channel, recipientExternalId, text, attachment, lastInboundAt } = params;
  const creds = decryptCredentials(channel.encryptedCredentials);
  if (!creds) {
    return {
      ok: false,
      error: 'Channel credentials could not be decrypted. Please reconnect this channel.',
    };
  }

  const caps = INBOX_PLATFORM_CAPABILITIES[channel.platform];

  // Enforce standard Meta 24-hour customer messaging window if last inbound timestamp is recorded
  if (caps.windowHours && lastInboundAt) {
    const lastMs = new Date(lastInboundAt).getTime();
    if (Number.isFinite(lastMs)) {
      const hoursElapsed = (Date.now() - lastMs) / (1000 * 60 * 60);
      if (hoursElapsed > caps.windowHours) {
        return {
          ok: false,
          error: `${INBOX_PLATFORM_META[channel.platform].shortName} 24-hour messaging window has expired (${Math.floor(hoursElapsed)}h since last customer message). Wait for the customer to message again or use an approved template.`,
        };
      }
    }
  }

  // Validate attachment type support & public HTTPS URL
  let validAttachmentUrl: string | null = null;
  if (attachment) {
    if (!caps[attachment.type]) {
      return {
        ok: false,
        error: `${INBOX_PLATFORM_META[channel.platform].shortName} official API does not support ${attachment.type} attachments in standard replies.`,
      };
    }
    const parsedUrl = validatePublicHttpsUrl(attachment.url);
    if (!parsedUrl) {
      return {
        ok: false,
        error: 'Attachment must be a valid public HTTPS URL.',
      };
    }
    validAttachmentUrl = parsedUrl.toString();
  }

  try {
    if (channel.platform === 'telegram') {
      const botToken = creds.botToken?.trim() || '';
      if (attachment && validAttachmentUrl) {
        const endpoint =
          attachment.type === 'image'
            ? 'sendPhoto'
            : attachment.type === 'video'
              ? 'sendVideo'
              : 'sendDocument';
        const mediaField =
          attachment.type === 'image'
            ? 'photo'
            : attachment.type === 'video'
              ? 'video'
              : 'document';
        const res = await fetch(
          `https://api.telegram.org/bot${encodeURIComponent(botToken)}/${endpoint}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: recipientExternalId,
              [mediaField]: validAttachmentUrl,
              caption: text ? text.slice(0, 1024) : undefined,
            }),
            signal: AbortSignal.timeout(15000),
          }
        );
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          description?: string;
          result?: { message_id?: number };
        } | null;
        if (!res.ok || !data?.ok) {
          return {
            ok: false,
            error: data?.description || `Telegram ${endpoint} failed (HTTP ${res.status}).`,
          };
        }
        return {
          ok: true,
          externalMessageId:
            data.result?.message_id !== undefined ? String(data.result.message_id) : undefined,
        };
      }

      const res = await fetch(
        `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: recipientExternalId,
            text: text.slice(0, 4096),
          }),
          signal: AbortSignal.timeout(12000),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        description?: string;
        result?: { message_id?: number };
      } | null;
      if (!res.ok || !data?.ok) {
        return {
          ok: false,
          error: data?.description || `Telegram sendMessage failed (HTTP ${res.status}).`,
        };
      }
      return {
        ok: true,
        externalMessageId:
          data.result?.message_id !== undefined ? String(data.result.message_id) : undefined,
      };
    }

    if (channel.platform === 'whatsapp') {
      const phoneNumberId = creds.phoneNumberId?.trim() || '';
      const accessToken = creds.accessToken?.trim() || '';
      const payload =
        attachment && validAttachmentUrl
          ? {
              messaging_product: 'whatsapp',
              to: recipientExternalId,
              type: attachment.type === 'file' ? 'document' : attachment.type,
              [attachment.type === 'file' ? 'document' : attachment.type]: {
                link: validAttachmentUrl,
                ...(text ? { caption: text.slice(0, 1024) } : {}),
              },
            }
          : {
              messaging_product: 'whatsapp',
              to: recipientExternalId,
              type: 'text',
              text: { body: text.slice(0, 4096) },
            };

      const res = await fetch(
        `https://graph.facebook.com/v21.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(15000),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        messages?: Array<{ id?: string }>;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error?.message || `WhatsApp Cloud API failed (HTTP ${res.status}).`,
        };
      }
      return { ok: true, externalMessageId: data?.messages?.[0]?.id };
    }

    // facebook / instagram
    const nodeId = channel.platform === 'facebook' ? creds.pageId : creds.igUserId;
    const token =
      channel.platform === 'facebook' ? creds.pageAccessToken : creds.accessToken;
    const apiUrl = `https://graph.facebook.com/v21.0/${encodeURIComponent(nodeId || '')}/messages`;
    const headers = {
      Authorization: `Bearer ${token || ''}`,
      'Content-Type': 'application/json',
    };

    let lastMessageId: string | undefined;
    if (attachment && validAttachmentUrl) {
      const attachRes = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipient: { id: recipientExternalId },
          messaging_type: channel.platform === 'facebook' ? 'RESPONSE' : undefined,
          message: {
            attachment: {
              type: attachment.type,
              payload: {
                url: validAttachmentUrl,
                ...(channel.platform === 'facebook' ? { is_reusable: false } : {}),
              },
            },
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
      const attachData = (await attachRes.json().catch(() => null)) as {
        message_id?: string;
        error?: { message?: string };
      } | null;
      if (!attachRes.ok) {
        return {
          ok: false,
          error:
            attachData?.error?.message || `Meta attachment send failed (HTTP ${attachRes.status}).`,
        };
      }
      lastMessageId = attachData?.message_id;
    }

    if (text) {
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          recipient: { id: recipientExternalId },
          messaging_type: channel.platform === 'facebook' ? 'RESPONSE' : undefined,
          message: { text: text.slice(0, 2000) },
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await res.json().catch(() => null)) as {
        message_id?: string;
        error?: { message?: string };
      } | null;
      if (!res.ok) {
        return {
          ok: false,
          error: data?.error?.message || `Meta messaging API failed (HTTP ${res.status}).`,
        };
      }
      lastMessageId = data?.message_id ?? lastMessageId;
    }

    return { ok: true, externalMessageId: lastMessageId };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Network error sending reply.',
    };
  }
}

export async function registerTelegramWebhook(params: {
  channel: StoredMessagingChannel;
  webhookUrl: string;
  secretToken?: string | null;
}): Promise<{ ok: boolean; message: string }> {
  const validUrl = validatePublicHttpsUrl(params.webhookUrl);
  if (!validUrl) {
    return {
      ok: false,
      message: 'Telegram webhooks require a public HTTPS URL (localhost is not supported).',
    };
  }
  const creds = decryptCredentials(params.channel.encryptedCredentials);
  const botToken = creds?.botToken?.trim() || '';
  if (!botToken) {
    return { ok: false, message: 'Stored Telegram bot token could not be decrypted.' };
  }

  try {
    const payload: Record<string, unknown> = {
      url: validUrl.toString(),
      allowed_updates: ['message'],
    };
    if (params.secretToken) {
      payload.secret_token = params.secretToken;
    }
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/setWebhook`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(12000),
      }
    );
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
    } | null;
    if (!res.ok || !data?.ok) {
      return { ok: false, message: data?.description || `setWebhook failed (HTTP ${res.status}).` };
    }
    return { ok: true, message: 'Telegram webhook registered successfully.' };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Failed to register webhook.' };
  }
}

export interface NormalizedInboundMessage {
  platform: InboxSupportedPlatform;
  channelExternalId: string;
  externalUserId: string;
  senderName: string;
  senderHandle?: string;
  externalMessageId?: string;
  text: string;
  timestampIso: string;
}

export function extractMetaInboundMessages(payload: unknown): NormalizedInboundMessage[] {
  const results: NormalizedInboundMessage[] = [];
  if (!payload || typeof payload !== 'object') return results;
  const body = payload as {
    object?: string;
    entry?: Array<{
      id?: string;
      changes?: Array<{
        field?: string;
        value?: {
          metadata?: { phone_number_id?: string };
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            timestamp?: string;
            type?: string;
            text?: { body?: string };
          }>;
        };
      }>;
      messaging?: Array<{
        sender?: { id?: string };
        recipient?: { id?: string };
        timestamp?: number;
        message?: { mid?: string; text?: string; is_echo?: boolean };
      }>;
    }>;
  };

  const objectType = body.object;
  const entries = Array.isArray(body.entry) ? body.entry : [];

  for (const entry of entries) {
    if (objectType === 'whatsapp_business_account') {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        const phoneNumberId = value?.metadata?.phone_number_id?.trim();
        if (!phoneNumberId) continue;
        const contacts = Array.isArray(value?.contacts) ? value!.contacts : [];
        for (const msg of value?.messages ?? []) {
          const from = msg.from?.trim();
          const text = msg.text?.body?.trim() || (msg.type ? `[${msg.type} message]` : '');
          if (!from || !text) continue;
          const contact = contacts.find((c) => c.wa_id === from);
          const tsSec = msg.timestamp ? Number(msg.timestamp) : NaN;
          const timestampIso = Number.isFinite(tsSec)
            ? new Date(tsSec * 1000).toISOString()
            : new Date().toISOString();
          results.push({
            platform: 'whatsapp',
            channelExternalId: phoneNumberId,
            externalUserId: from,
            senderName: contact?.profile?.name?.trim() || `+${from}`,
            senderHandle: `+${from}`,
            externalMessageId: msg.id,
            text: text.slice(0, 4000),
            timestampIso,
          });
        }
      }
      continue;
    }

    if (objectType === 'page' || objectType === 'instagram') {
      const platform: InboxSupportedPlatform = objectType === 'instagram' ? 'instagram' : 'facebook';
      for (const evt of entry.messaging ?? []) {
        if (evt.message?.is_echo) continue;
        const senderId = evt.sender?.id?.trim();
        const recipientId = evt.recipient?.id?.trim() || entry.id?.trim();
        const text = evt.message?.text?.trim();
        if (!senderId || !recipientId || !text) continue;
        const tsMs = typeof evt.timestamp === 'number' ? evt.timestamp : Date.now();
        results.push({
          platform,
          channelExternalId: recipientId,
          externalUserId: senderId,
          senderName:
            platform === 'instagram'
              ? `IG User ${senderId.slice(-6)}`
              : `Messenger User ${senderId.slice(-6)}`,
          externalMessageId: evt.message?.mid,
          text: text.slice(0, 4000),
          timestampIso: new Date(tsMs).toISOString(),
        });
      }
    }
  }

  return results;
}

export function extractTelegramInboundMessage(update: unknown): Omit<NormalizedInboundMessage, 'channelExternalId'> | null {
  if (!update || typeof update !== 'object') return null;
  const u = update as {
    message?: {
      message_id?: number;
      date?: number;
      text?: string;
      caption?: string;
      chat?: { id?: number | string; type?: string; title?: string; username?: string };
      from?: { first_name?: string; last_name?: string; username?: string };
    };
  };
  const msg = u.message;
  if (!msg || msg.chat?.id === undefined) return null;
  const text = (msg.text || msg.caption || '').trim();
  if (!text) return null;
  const fullName = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(' ').trim();
  const senderName = fullName || msg.chat.title || (msg.from?.username ? `@${msg.from.username}` : `Chat ${msg.chat.id}`);
  const senderHandle = msg.from?.username ? `@${msg.from.username}` : msg.chat.username ? `@${msg.chat.username}` : undefined;
  return {
    platform: 'telegram',
    externalUserId: String(msg.chat.id),
    senderName: senderName.slice(0, 120),
    senderHandle,
    externalMessageId: msg.message_id !== undefined ? `tg_${msg.chat.id}_${msg.message_id}` : undefined,
    text: text.slice(0, 4000),
    timestampIso: typeof msg.date === 'number' ? new Date(msg.date * 1000).toISOString() : new Date().toISOString(),
  };
}

export async function fetchTelegramUpdatesForChannel(
  channel: StoredMessagingChannel
): Promise<{ ok: boolean; messages: Array<Omit<NormalizedInboundMessage, 'channelExternalId'>>; error?: string }> {
  const creds = decryptCredentials(channel.encryptedCredentials);
  const botToken = creds?.botToken?.trim() || '';
  if (!botToken) {
    return { ok: false, messages: [], error: 'Stored Telegram bot token could not be decrypted.' };
  }
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(botToken)}/getUpdates?limit=30&allowed_updates=%5B%22message%22%5D`,
      { signal: AbortSignal.timeout(12000) }
    );
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      description?: string;
      result?: unknown[];
    } | null;
    if (!res.ok || !data?.ok) {
      return {
        ok: false,
        messages: [],
        error: data?.description || `Telegram getUpdates failed (HTTP ${res.status}).`,
      };
    }
    const messages: Array<Omit<NormalizedInboundMessage, 'channelExternalId'>> = [];
    for (const item of data.result ?? []) {
      const normalized = extractTelegramInboundMessage(item);
      if (normalized) messages.push(normalized);
    }
    return { ok: true, messages };
  } catch (err) {
    return {
      ok: false,
      messages: [],
      error: err instanceof Error ? err.message : 'Unable to reach Telegram API.',
    };
  }
}

export function upsertInboundMessageInDb(
  draft: DatabaseSchema,
  channel: StoredMessagingChannel,
  incoming: Omit<NormalizedInboundMessage, 'channelExternalId'>
): { inserted: boolean; conversation: StoredInboxConversation; message?: StoredInboxMessage } {
  draft.inboxConversations ??= [];
  draft.inboxMessages ??= [];

  if (incoming.externalMessageId) {
    const dup = draft.inboxMessages.find(
      (m) =>
        m.channelId === channel.id &&
        m.externalMessageId === incoming.externalMessageId
    );
    if (dup) {
      const existingConv = draft.inboxConversations.find((c) => c.id === dup.conversationId);
      if (existingConv) {
        return { inserted: false, conversation: existingConv };
      }
    }
  }

  let conv = draft.inboxConversations.find(
    (c) =>
      c.userId === channel.userId &&
      c.channelId === channel.id &&
      c.externalUserId === incoming.externalUserId
  );

  const nowIso = incoming.timestampIso || new Date().toISOString();
  if (!conv) {
    conv = {
      id: `conv_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      userId: channel.userId,
      channelId: channel.id,
      platform: channel.platform,
      externalUserId: incoming.externalUserId,
      senderName: incoming.senderName.slice(0, 120),
      senderHandle: incoming.senderHandle?.slice(0, 80),
      avatarUrl: null,
      status: 'open',
      priority: 'normal',
      assignedTo: null,
      tags: [],
      internalNotes: [],
      unreadCount: 1,
      lastMessageText: incoming.text.slice(0, 240),
      lastMessageAt: nowIso,
      lastInboundAt: nowIso,
      lastDirection: 'inbound',
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    draft.inboxConversations.unshift(conv);
  } else {
    if (conv.status === 'resolved' || conv.status === 'archived') {
      conv.status = 'open';
    }
    conv.unreadCount = (conv.unreadCount || 0) + 1;
    conv.lastMessageText = incoming.text.slice(0, 240);
    conv.lastMessageAt = nowIso;
    conv.lastInboundAt = nowIso;
    conv.lastDirection = 'inbound';
    conv.updatedAt = nowIso;
    if (incoming.senderName && conv.senderName.startsWith('Messenger User ')) {
      conv.senderName = incoming.senderName.slice(0, 120);
    }
    if (incoming.senderHandle && !conv.senderHandle) {
      conv.senderHandle = incoming.senderHandle.slice(0, 80);
    }
  }

  const msg: StoredInboxMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    userId: channel.userId,
    conversationId: conv.id,
    channelId: channel.id,
    platform: channel.platform,
    direction: 'inbound',
    externalMessageId: incoming.externalMessageId,
    text: incoming.text.slice(0, 4000),
    deliveryStatus: 'received',
    createdAt: nowIso,
  };
  draft.inboxMessages.push(msg);
  if (draft.inboxMessages.length > 2000) {
    draft.inboxMessages = draft.inboxMessages.slice(-2000);
  }

  return { inserted: true, conversation: conv, message: msg };
}
