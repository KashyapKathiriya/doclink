import { z } from 'zod';

export const ErrorBody = z.object({ code: z.string(), message: z.string() }).meta({ id: 'Error' });
export const errors = { '4xx': ErrorBody };
export const NoContent = z.null().describe('No content');

export const Id = z.object({ id: z.uuid() });

/** A single line a person typed. */
export const text = (min: number, max: number) =>
  z.string().trim().min(min).max(max).refine((value) => !value.includes('\0'), 'contains an invalid character');

export const User = z.object({ id: z.uuid(), email: z.string(), name: z.string(), demo: z.boolean() }).meta({ id: 'User' });

export const DocumentSummary = z
  .object({
    id: z.uuid(),
    name: z.string(),
    size: z.number().int(),
    pageCount: z.number().int(),
    createdAt: z.iso.datetime(),
    linkCount: z.number().int(),
    viewCount: z.number().int(),
    lastViewedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'DocumentSummary' });

export const LinkStatus = z.enum(['active', 'expired', 'revoked']);

export const Link = z
  .object({
    id: z.uuid(),
    token: z.string(),
    label: z.string(),
    status: LinkStatus,
    hasPasscode: z.boolean(),
    allowDownload: z.boolean(),
    expiresAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
    viewCount: z.number().int(),
    lastViewedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Link' });

export const DocumentDetail = DocumentSummary.extend({ links: z.array(Link) }).meta({ id: 'DocumentDetail' });

export const PageTime = z.object({ page: z.number().int(), seconds: z.number().int() });

export const View = z
  .object({
    id: z.uuid(),
    startedAt: z.iso.datetime(),
    lastSeenAt: z.iso.datetime(),
    device: z.string(),
    pages: z.array(PageTime),
  })
  .meta({ id: 'View' });
