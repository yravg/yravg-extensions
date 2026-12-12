// X01: state one by the Command palette; state two presses Next (the Entry path of the board's state two). Input only.
export const states = ['two'];
export default async function (page, h) {
  await h.palette('X01');
  if (h.state === 'two') { await page.locator('button.next').focus(); await page.keyboard.press('Enter'); await page.wait(200); }
}
