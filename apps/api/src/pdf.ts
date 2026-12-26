import { PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFStream } from 'pdf-lib';
import { ApiError } from './errors.js';

const ACTIVE_KEYS = ['JS', 'JavaScript', 'EmbeddedFiles', 'EF'];
const ACTIVE_ACTIONS = ['JavaScript', 'Launch', 'SubmitForm', 'ImportData'];

const reject = (message: string) => new ApiError(422, 'bad_pdf', message);

function hasActiveContent(object: PDFObject): boolean {
  if (object instanceof PDFStream) return hasActiveContent(object.dict);
  if (object instanceof PDFArray) return object.asArray().some(hasActiveContent);
  if (!(object instanceof PDFDict)) return false;
  return object.entries().some(([key, value]) => {
    const name = key.decodeText();
    if (ACTIVE_KEYS.includes(name)) return true;
    if (name === 'S' && value instanceof PDFName && ACTIVE_ACTIONS.includes(value.decodeText())) return true;
    return hasActiveContent(value);
  });
}

/** Accepts plain PDFs only and returns the page count. */
export async function inspectPdf(bytes: Buffer, maxPages: number): Promise<number> {
  if (bytes.subarray(0, 5).toString('latin1') !== '%PDF-') throw reject('Only PDF files are accepted.');
  let pages: number;
  let active: boolean;
  try {
    const pdf = await PDFDocument.load(bytes, { updateMetadata: false });
    pages = pdf.getPageCount();
    active = pdf.context.enumerateIndirectObjects().some(([, object]) => hasActiveContent(object));
  } catch {
    throw reject('This PDF could not be read. Password-protected files are not supported.');
  }
  if (active) throw reject('PDFs with scripts, attachments or launch actions are not accepted.');
  if (pages < 1 || pages > maxPages) throw reject(`A document can have 1 to ${maxPages} pages.`);
  return pages;
}
