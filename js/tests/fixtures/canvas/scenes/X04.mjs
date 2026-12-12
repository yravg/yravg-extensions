// X04 (device frames): the tablet state by the Command palette; the phone state presses Next. Input only.
export const states = ['phone'];
export default async function (page, h) {
  await h.palette('X04');
  if (h.state === 'phone') { await page.locator('button.next').focus(); await page.keyboard.press('Enter'); await page.wait(200); }
}
