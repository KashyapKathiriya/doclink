import { expect, test } from '@playwright/test';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

// Screenshots of every screen for design review: SHOTS=1 pnpm e2e shots
test.skip(!process.env.SHOTS, 'set SHOTS=1 to capture screenshots');

async function proposal() {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const body = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, title] of ['Website rebuild proposal', 'Scope and timeline', 'Cost'].entries()) {
    const page = pdf.addPage();
    page.drawText(title, { x: 56, y: 760, size: 26, font: bold });
    for (let line = 0; line < 14 - index * 3; line++) {
      page.drawRectangle({ x: 56, y: 710 - line * 24, width: line % 4 === 3 ? 260 : 480, height: 8, color: rgb(0.85, 0.87, 0.86) });
    }
    page.drawText(`Page ${index + 1}`, { x: 56, y: 40, size: 10, font: body });
  }
  return Buffer.from(await pdf.save());
}

for (const device of [
  { name: 'desktop', viewport: { width: 1280, height: 820 } },
  { name: 'phone', viewport: { width: 390, height: 780 } },
]) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`${device.name} ${scheme}`, async ({ browser }) => {
      const options = { viewport: device.viewport, colorScheme: scheme };
      const sender = await (await browser.newContext(options)).newPage();
      const shot = async (page: typeof sender, name: string) => {
        // Nothing may be wider than the window.
        expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(
          device.viewport.width,
        );
        // Let the entrance animations finish.
        await page.waitForTimeout(700);
        await page.screenshot({ path: `shots/${device.name}-${scheme}-${name}.png`, fullPage: true });
      };
      await sender.goto('/');
      await shot(sender, '1-home');
      await sender.goto('/login');
      await shot(sender, '2-login');
      await sender.goto('/nowhere');
      await shot(sender, '8-missing');
      await sender.goto('/privacy');
      await shot(sender, '9-privacy');
      const signup = await sender.request.post('/api/v1/auth/signup', {
        data: { name: 'Maya', email: `maya${Date.now()}@example.com`, password: 'a long password', inviteCode: 'e2e-invite' },
      });
      if (!signup.ok()) throw new Error(await signup.text());
      await sender.goto('/documents');
      await sender.getByRole('heading', { name: 'What are you sending?' }).waitFor();
      await shot(sender, '3-empty');
      await sender.locator('input[type=file]').setInputFiles({
        name: 'Website rebuild proposal.pdf',
        // A long unbroken name is the usual way a phone layout gets pushed wide.
        mimeType: 'application/pdf',
        buffer: await proposal(),
      });
      await sender.getByLabel('Name or company').fill('Priya at Northwind');
      await sender.getByRole('button', { name: 'Create link' }).click();
      const url = (await sender.locator('article .mono').first().textContent())!.trim();
      const reader = await (await browser.newContext(options)).newPage();
      await reader.goto(url.startsWith('http') ? url : `http://${url}`);
      await reader.getByRole('button', { name: 'Open document' }).waitFor();
      await shot(reader, '4-gate');
      await reader.getByRole('button', { name: 'Open document' }).click();
      await reader.locator('[data-page="1"] canvas').waitFor();
      await reader.waitForTimeout(3500);
      await reader.screenshot({ path: `shots/${device.name}-${scheme}-5-reader.png` });
      await reader.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await reader.waitForTimeout(7000);
      await sender.reload();
      await sender.getByText(/of 3 pages/).waitFor();
      await sender.locator('.proofs canvas').first().waitFor();
      // Page names come from the headings in the PDF.
      await expect(sender.getByRole('heading', { name: /spent longest on Cost/ })).toBeVisible();
      await sender.waitForTimeout(1500);
      await shot(sender, '6-document');
      await sender.goto('/documents');
      await sender.getByRole('heading', { name: 'Website rebuild proposal' }).waitFor();
      await shot(sender, '7-list');
      await sender.goto('/account');
      await sender.getByRole('button', { name: 'Save name' }).waitFor();
      await shot(sender, '10-account');
    });
  }
}
