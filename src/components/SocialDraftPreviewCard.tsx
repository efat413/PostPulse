import React from 'react';
import {
  Bookmark,
  ExternalLink,
  Globe,
  Heart,
  Link2,
  MessageCircle,
  Repeat2,
  Send,
  Share2,
} from 'lucide-react';
import { safeExternalHref } from '../lib/api';
import { PLATFORM_META, type GeneratedContentBundle, type PlatformId } from '../types';
import { PlatformIcon } from './PlatformIcon';

export type SocialPreviewPlatform = Exclude<PlatformId, 'blogger' | 'wordpress'>;

interface SocialDraftPreviewCardProps {
  platform: SocialPreviewPlatform;
  draft: GeneratedContentBundle;
  accountLabel?: string;
  imageUrl?: string | null;
  useXThread?: boolean;
  linkSocialToBlog?: boolean;
}

function getHostnameLabel(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return rawUrl;
  }
}

function LinkAttachmentCard({
  url,
  title,
  description,
  compact = false,
}: {
  url: string;
  title: string;
  description?: string;
  compact?: boolean;
}) {
  const safeHref = safeExternalHref(url);
  if (!safeHref) return null;
  const domain = getHostnameLabel(safeHref);

  return (
    <a
      href={safeHref}
      target="_blank"
      rel="noopener noreferrer"
      className="block border border-slate-200 rounded-xl bg-slate-50/90 hover:bg-slate-100/80 transition-colors overflow-hidden"
    >
      <div className={compact ? 'p-3 space-y-0.5' : 'p-3.5 space-y-1'}>
        <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 uppercase tracking-wide">
          <span className="truncate">{domain}</span>
          <ExternalLink className="w-3 h-3 shrink-0" />
        </div>
        <div className="text-xs font-semibold text-slate-900 line-clamp-2 break-words">
          {title || 'Published Blog Article'}
        </div>
        {!compact && description && (
          <div className="text-[11px] text-slate-600 line-clamp-2 break-words">
            {description}
          </div>
        )}
      </div>
    </a>
  );
}

function PostTextWithHashtags({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <div className="text-sm text-slate-900 leading-relaxed whitespace-pre-wrap break-words space-y-2">
      {lines.map((line, lineIdx) => {
        if (!line.trim()) {
          return <div key={lineIdx} className="h-1" />;
        }
        const tokens = line.split(/(#[a-zA-Z0-9_\p{L}]+|https?:\/\/[^\s]+)/gu);
        return (
          <p key={lineIdx}>
            {tokens.map((token, tIdx) => {
              if (!token) return null;
              if (token.startsWith('#')) {
                return (
                  <span key={tIdx} className="text-blue-600 font-medium">
                    {token}
                  </span>
                );
              }
              if (/^https?:\/\//i.test(token)) {
                const safe = safeExternalHref(token);
                if (safe) {
                  return (
                    <a
                      key={tIdx}
                      href={safe}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-blue-600 hover:underline break-all"
                    >
                      {token}
                    </a>
                  );
                }
              }
              return <React.Fragment key={tIdx}>{token}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function SocialDraftPreviewCard({
  platform,
  draft,
  accountLabel,
  imageUrl,
  useXThread = false,
  linkSocialToBlog = true,
}: SocialDraftPreviewCardProps) {
  const validImage = imageUrl ? safeExternalHref(imageUrl) : null;
  const blogUrl = draft.blogPostUrl ? safeExternalHref(draft.blogPostUrl) : null;
  const smartUrl = draft.smartLinkUrl ? safeExternalHref(draft.smartLinkUrl) : null;
  const attachedLinkUrl = linkSocialToBlog ? blogUrl || null : null;
  const meta = PLATFORM_META[platform];
  const displayName = accountLabel?.trim() || `${meta.shortName} Account`;
  const handleGuess = displayName.startsWith('@')
    ? displayName
    : `@${displayName.toLowerCase().replace(/[^a-z0-9._]+/g, '') || platform}`;

  if (platform === 'instagram') {
    const caption = draft.instagramCaption ?? '';
    return (
      <div className="max-w-lg mx-auto border border-slate-200 rounded-2xl bg-white overflow-hidden shadow-xs">
        <div className="px-4 py-3 flex items-center justify-between border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center shrink-0">
              <PlatformIcon platform="instagram" className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{displayName}</div>
              <div className="text-[11px] text-slate-500">Instagram Business</div>
            </div>
          </div>
          <span className="text-[11px] font-mono text-slate-400">Preview</span>
        </div>

        {validImage ? (
          <div className="bg-slate-100 aspect-[4/3] w-full overflow-hidden">
            <img
              src={validImage}
              alt={draft.seoTitle}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="bg-slate-50 border-b border-slate-100 py-8 px-4 text-center text-xs text-slate-500">
            Attach a cover image URL or enable a free photo to publish to Instagram
          </div>
        )}

        <div className="px-4 pt-3 pb-1 flex items-center justify-between text-slate-700">
          <div className="flex items-center gap-4">
            <Heart className="w-4 h-4" />
            <MessageCircle className="w-4 h-4" />
            <Send className="w-4 h-4" />
          </div>
          <Bookmark className="w-4 h-4" />
        </div>

        <div className="px-4 pb-4 pt-2 space-y-2">
          <div className="text-xs font-semibold text-slate-900">{handleGuess}</div>
          <PostTextWithHashtags text={caption || 'No Instagram caption drafted yet.'} />
          {attachedLinkUrl && (
            <div className="pt-1 flex items-center gap-1.5 text-[11px] text-blue-700 font-medium break-all">
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span>Linked article: {getHostnameLabel(attachedLinkUrl)}</span>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (platform === 'x') {
    const items = useXThread ? (draft.xThread ?? []).filter(Boolean) : [draft.xPost ?? ''];
    const safeItems = items.length > 0 ? items : ['No X post drafted yet.'];

    return (
      <div className="max-w-xl mx-auto border border-slate-200 rounded-2xl bg-white p-4 sm:p-5 space-y-3 shadow-xs">
        {safeItems.map((part, idx) => {
          const isLast = idx === safeItems.length - 1;
          return (
            <div key={idx} className="flex gap-3">
              <div className="flex flex-col items-center shrink-0">
                <div className="w-9 h-9 rounded-full bg-slate-900 text-white flex items-center justify-center">
                  <PlatformIcon platform="x" className="w-4 h-4" />
                </div>
                {!isLast && <div className="w-0.5 flex-1 bg-slate-200 my-1.5 min-h-4" />}
              </div>

              <div className="flex-1 min-w-0 pb-2 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0 text-xs">
                    <span className="font-semibold text-slate-900 truncate">{displayName}</span>
                    <span className="text-slate-500 truncate">{handleGuess}</span>
                  </div>
                  <span
                    className={`text-[11px] font-mono tabular-nums shrink-0 ${
                      part.length > 280 ? 'text-red-600 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {useXThread ? `${idx + 1}/${safeItems.length} · ` : ''}
                    {part.length}/280
                  </span>
                </div>

                <PostTextWithHashtags text={part} />

                {idx === 0 && validImage && (
                  <img
                    src={validImage}
                    alt={draft.seoTitle}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-72 object-cover rounded-xl border border-slate-200 bg-slate-100"
                  />
                )}

                {isLast && attachedLinkUrl && (
                  <LinkAttachmentCard
                    url={attachedLinkUrl}
                    title={draft.seoTitle}
                    compact
                  />
                )}

                <div className="flex items-center gap-6 pt-1 text-slate-400">
                  <MessageCircle className="w-3.5 h-3.5" />
                  <Repeat2 className="w-3.5 h-3.5" />
                  <Heart className="w-3.5 h-3.5" />
                  <Bookmark className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (platform === 'telegram') {
    const telegramText =
      draft.telegramPost ??
      [draft.seoTitle, draft.researchSummary, draft.xPost].filter(Boolean).join('\n\n');
    return (
      <div className="max-w-xl mx-auto p-4 sm:p-5 rounded-2xl bg-slate-100/80 border border-slate-200">
        <div className="bg-white border border-sky-200/80 rounded-2xl overflow-hidden shadow-xs">
          {validImage && (
            <img
              src={validImage}
              alt={draft.seoTitle}
              referrerPolicy="no-referrer"
              className="w-full max-h-72 object-cover border-b border-slate-100"
            />
          )}
          <div className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <PlatformIcon platform="telegram" className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="text-xs font-semibold text-sky-700 truncate">
                  {displayName}
                </span>
              </div>
              <span className="text-[11px] font-mono text-slate-400">Channel Broadcast</span>
            </div>

            <PostTextWithHashtags text={telegramText || 'No Telegram broadcast drafted yet.'} />

            {attachedLinkUrl && (
              <LinkAttachmentCard
                url={attachedLinkUrl}
                title={draft.seoTitle}
                description={draft.metaDescription}
              />
            )}

            <div className="pt-1 flex items-center justify-end text-[11px] text-slate-400 font-mono">
              Telegram Preview
            </div>
          </div>
        </div>
      </div>
    );
  }

  const bodyText =
    platform === 'bluesky'
      ? draft.blueskyPost
      : platform === 'facebook'
        ? draft.facebookPost
        : platform === 'linkedin'
          ? (draft.linkedinPost ?? '')
          : platform === 'threads'
            ? (draft.threadsPost ?? '')
            : (draft.mastodonPost ?? draft.threadsPost ?? '');

  const subtitleLabel =
    platform === 'facebook'
      ? 'Facebook Page · Public'
      : platform === 'linkedin'
        ? 'LinkedIn · Editorial Update'
        : platform === 'bluesky'
          ? `${handleGuess} · ATProto`
          : platform === 'threads'
            ? `${handleGuess} · Threads`
            : `${handleGuess} · Mastodon`;

  return (
    <div className="max-w-xl mx-auto border border-slate-200 rounded-2xl bg-white overflow-hidden shadow-xs">
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <PlatformIcon platform={platform} className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{displayName}</div>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate">
                <Globe className="w-3 h-3 shrink-0" />
                <span className="truncate">{subtitleLabel}</span>
              </div>
            </div>
          </div>
          {meta.maxChars && (
            <span
              className={`text-[11px] font-mono tabular-nums shrink-0 ${
                bodyText.length > meta.maxChars ? 'text-red-600 font-semibold' : 'text-slate-400'
              }`}
            >
              {bodyText.length}/{meta.maxChars}
            </span>
          )}
        </div>

        <PostTextWithHashtags text={bodyText || `No ${meta.shortName} copy drafted yet.`} />

        {validImage && (
          <img
            src={validImage}
            alt={draft.seoTitle}
            referrerPolicy="no-referrer"
            className="w-full max-h-72 object-cover rounded-xl border border-slate-200 bg-slate-100"
          />
        )}

        {attachedLinkUrl && (
          <LinkAttachmentCard
            url={attachedLinkUrl}
            title={draft.seoTitle}
            description={draft.metaDescription}
          />
        )}

        {!attachedLinkUrl && smartUrl && platform === 'facebook' && (
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            <span>Blog Smartlink applies on Blogger articles</span>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-slate-400 text-xs">
          <div className="flex items-center gap-5">
            <span className="inline-flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5" />
              <span>Like</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Comment</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              {platform === 'facebook' || platform === 'linkedin' ? (
                <Share2 className="w-3.5 h-3.5" />
              ) : (
                <Repeat2 className="w-3.5 h-3.5" />
              )}
              <span>{platform === 'facebook' || platform === 'linkedin' ? 'Share' : 'Repost'}</span>
            </span>
          </div>
          <span className="text-[11px] font-mono">{meta.shortName}</span>
        </div>
      </div>
    </div>
  );
}
