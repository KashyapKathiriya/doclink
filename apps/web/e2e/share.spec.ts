import { expect, test } from '@playwright/test';
import { PDFDocument, PDFString, StandardFonts } from 'pdf-lib';

async function samplePdf() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (let page = 1; page <= 3; page++) {
    pdf.addPage().drawText(`Project proposal, page ${page}`, { x: 60, y: 760, size: 24, font });
  }
  const link = pdf.context.obj({
    Type: 'Annot',
    Subtype: 'Link',
    Rect: [60, 750, 300, 790],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of('https://example.com/portfolio') },
  });
  pdf.getPage(0).node.addAnnot(pdf.context.register(link));
  return Buffer.from(await pdf.save());
}

test('send a document, read it as the recipient, then revoke it', async ({ page, browser }, info) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/login');
  await page.getByRole('button', { name: 'I have an invite' }).click();
  await page.getByLabel('Your name, as readers will see it').fill('Maya');
  await page.getByLabel('Email').fill(`sender-${Date.now()}@example.com`);
  await page.getByLabel('Password').fill('a long password');
  await page.getByLabel('Invite code').fill('e2e-invite');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'What are you sending?' })).toBeVisible();

  await page.locator('input[type=file]').setInputFiles({
    name: 'proposal.pdf',
    mimeType: 'application/pdf',
    buffer: await samplePdf(),
  });
  await expect(page.getByRole('heading', { name: 'Who is this going to?' })).toBeVisible();

  await page.getByLabel('Name or company').fill('Acme hiring team');
  await page.getByLabel('Passcode (optional)').fill('mango');
  await page.getByRole('button', { name: 'Create link' }).click();
  const url = (await page.locator('article .mono').textContent())!;
  expect(url).toContain('/v/');

  const recipient = await browser.newContext({ viewport: { width: 390, height: 760 }, isMobile: true });
  const reader = await recipient.newPage();
  reader.on('pageerror', (error) => errors.push(error.message));
  await reader.goto(url);
  await expect(reader.getByRole('heading', { name: 'Maya sent you a document' })).toBeVisible();
  await reader.screenshot({ path: info.outputPath('gate.png') });
  await reader.getByLabel('Passcode').fill('mango');
  await reader.getByRole('button', { name: 'Open document' }).click();
  await expect(reader.locator('[data-page="1"] canvas')).toBeVisible();
  // The words are in the page, so they can be selected and read aloud.
  await expect(reader.locator('[data-page="1"] .textLayer')).toContainText('Project proposal, page 1');
  // A link inside the PDF, such as a portfolio address on a résumé, stays clickable.
  await expect(reader.getByRole('link', { name: 'https://example.com/portfolio' })).toBeVisible();
  await reader.waitForTimeout(4000);
  await reader.screenshot({ path: info.outputPath('reader.png') });
  // A reload carries on the same visit without asking for the passcode again.
  await reader.reload();
  await expect(reader.locator('[data-page="1"] canvas')).toBeVisible();
  await reader.locator('[data-page="3"]').scrollIntoViewIfNeeded();
  await reader.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await reader.waitForTimeout(8000);

  await page.getByRole('button', { name: 'Refresh' }).click();
  await expect(page.getByRole('heading', { name: /Acme hiring team spent longest on/ })).toBeVisible();
  await expect(page.getByText(/[23] of 3 pages/)).toBeVisible();
  await expect(page.getByText('opened once')).toBeVisible();
  await page.screenshot({ path: info.outputPath('analytics.png'), fullPage: true });

  await page.getByRole('button', { name: 'Revoke link' }).click();
  await page.getByRole('button', { name: 'Yes, revoke' }).click();
  await expect(page.locator('article .tag')).toHaveText('Revoked');

  // The tab that is already open loses the document at its next report.
  await expect(reader.getByRole('heading', { name: 'This link is no longer available.' })).toBeVisible({
    timeout: 15_000,
  });
  await reader.reload();
  await expect(reader.getByRole('heading', { name: 'This link is no longer available.' })).toBeVisible();
  expect(errors).toEqual([]);
  await recipient.close();
});
