// X01: state one by the Command palette; state two clicks Next (the Entry path of the board's state two)
export const states = ['two'];
export default async function (page, h) {
  await h.palette('X01');
  if (h.state === 'two') { await page.$eval('button.next', b => b.click()); await page.waitForTimeout(200); }
}
