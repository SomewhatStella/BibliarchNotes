import {test,expect} from '@playwright/test';
import {existsSync} from 'node:fs';

test('a guest manuscript stays in Books until its owner signs in',async({page})=>{
  test.skip(!existsSync('public/oc-studio/index.html'),'Requires locally staged Activities.');
  test.setTimeout(90000);
  await page.goto('/books');
  await page.getByRole('button',{name:'Create Blank book',exact:true}).click({timeout:25000});
  const editor=page.getByRole('textbox',{name:'Manuscript'}).first();
  await editor.fill('“Follow me home,” Rowan said.');
  await page.getByRole('button',{name:'Characters',exact:true}).click();
  await expect(page.getByText(/connect characters and find book quotes/)).toBeVisible();
  await expect(page.getByRole('button',{name:/Find book quotes/})).toHaveCount(0);
  await expect(editor).toContainText('“Follow me home,” Rowan said.');
});

test('a signed-out Activities deep link verifies ownership before reading any quotes',async({page})=>{
  test.skip(!existsSync('public/oc-studio/index.html'),'Requires locally staged Activities.');
  await page.route('**/api/books-owner',route=>route.fulfill({status:401,json:{owner:null}}));
  await page.goto('/oc-studio/index.html#/studio/who-said-it?quotes=1');
  await expect(page.getByRole('heading',{name:'Sign in to Activities'})).toBeVisible();
  await expect(page.locator('.bq-line')).toHaveCount(0);
});
