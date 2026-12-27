import { createRequire } from 'node:module';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRef, PDFStream } from 'pdf-lib';
import { EngineError } from './errors.js';

/**
 * A small file can inflate to gigabytes and take the server down, and pdf-lib sets no
 * limit of its own. Every decompressed buffer it grows is counted against this budget.
 */
const INFLATE_BUDGET = 128 * 1024 * 1024;
let inflated = 0;

type Decoder = { buffer: Uint8Array; ensureBuffer(requested: number): Uint8Array };
const DecodeStream = createRequire(import.meta.url)('pdf-lib/cjs/core/streams/DecodeStream.js').default as {
  prototype: Decoder;
};
const grow = DecodeStream.prototype.ensureBuffer;
DecodeStream.prototype.ensureBuffer = function (this: Decoder, requested: number) {
  if (requested > this.buffer.byteLength) {
    // Buffers double, so the growth is at most about twice what is asked for.
    inflated += requested - this.buffer.byteLength;
    if (inflated > INFLATE_BUDGET) throw new Error('inflate budget exceeded');
  }
  return grow.call(this, requested);
};

const ACTIVE_KEYS = ['JS', 'JavaScript', 'EmbeddedFiles', 'EF', 'XFA'];
const ACTIVE_ACTIONS = ['JavaScript', 'Launch', 'SubmitForm', 'ImportData', 'GoToR', 'GoToE', 'Rendition'];
const ACTIVE_SUBTYPES = ['RichMedia'];

const reject = (message: string) => new EngineError(422, 'bad_pdf', message);

function hasActiveContent(object: PDFObject, pdf: PDFDocument): boolean {
  if (object instanceof PDFStream) return hasActiveContent(object.dict, pdf);
  if (object instanceof PDFArray) return object.asArray().some((item) => hasActiveContent(item, pdf));
  if (!(object instanceof PDFDict)) return false;
  return object.entries().some(([key, value]) => {
    const name = key.decodeText();
    if (ACTIVE_KEYS.includes(name)) return true;
    // Names can be written as references, which would hide them from a direct check.
    const target = value instanceof PDFRef ? pdf.context.lookup(value) : value;
    if (target instanceof PDFName) {
      if (name === 'S' && ACTIVE_ACTIONS.includes(target.decodeText())) return true;
      if (name === 'Subtype' && ACTIVE_SUBTYPES.includes(target.decodeText())) return true;
    }
    // Referenced objects are visited on their own, so only direct ones are followed.
    return hasActiveContent(value, pdf);
  });
}

// One at a time: the budget is a single counter, and parsing yields between objects.
let queue: Promise<unknown> = Promise.resolve();

/** Accepts plain PDFs only and returns the page count. */
export function inspectPdf(bytes: Buffer, maxPages: number): Promise<number> {
  const result = queue.then(() => inspect(bytes, maxPages));
  queue = result.catch(() => {});
  return result;
}

async function inspect(bytes: Buffer, maxPages: number) {
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw reject('Only PDF files are accepted.');
  let pages: number;
  let active: boolean;
  inflated = 0;
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    pages = pdf.getPageCount();
    active = pdf.context.enumerateIndirectObjects().some(([, object]) => hasActiveContent(object, pdf));
  } catch (error) {
    // Covers files that open without a password but restrict editing, as some banks and offices send.
    // pdf-lib's error classes do not survive instanceof, so the message is what identifies this one.
    if (error instanceof Error && error.message.includes('is encrypted')) {
      throw reject('This PDF is locked with a password or editing limits. Print it to a new PDF and upload that copy.');
    }
    throw reject('This PDF could not be read. It may be damaged.');
  }
  // The parser swallows some errors, so the budget is checked again here.
  if (inflated > INFLATE_BUDGET) throw reject('This PDF unpacks to far more than its size and cannot be accepted.');
  if (active) throw reject('PDFs with scripts, attachments, forms that run code or launch actions are not accepted.');
  if (pages < 1 || pages > maxPages) throw reject(`A document can have 1 to ${maxPages} pages.`);
  return pages;
}
