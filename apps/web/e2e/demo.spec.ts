import { expect, test } from '@playwright/test';

test('look around the demo without an account', async ({ page }, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Try the live demo' }).click();
  await expect(page.getByText('read-only demo')).toBeVisible();
  await page.getByRole('heading', { name: 'Website rebuild proposal' }).click();
  await expect(page.getByRole('heading', { name: 'Priya at Northwind spent longest on Cost.' })).toBeVisible();
  await page.locator('.proofs canvas').first().waitFor();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: info.outputPath('demo.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: info.outputPath('demo-phone.png'), fullPage: true });
  await page.getByRole('button', { name: 'Revoke link' }).click();
  await page.getByRole('button', { name: 'Yes, revoke' }).click();
  await expect(page.getByText('The demo is read-only.')).toBeVisible();
});
