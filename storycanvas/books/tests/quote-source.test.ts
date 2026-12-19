import {it, expect} from 'vitest';
import {seed,emptyDoc} from '../src/model';
import {quoteSource} from '../src/quoteSource';

it('hands off the open manuscript and linked names without Notes, artwork or book history',()=>{
  const b=seed().books[0],scene=b.chapters[0].scenes[0];
  b.castLinks=[{storyId:'s',nodeId:'a',aliases:['Al']}];
  scene.content=emptyDoc(['Alex said, “Stay.”','“No,” said Sam.']);
  const data=quoteSource(b,new Map([['["s","a"]',{storyId:'s',nodeId:'a',name:'Alex',notes:['private']}]]));
  expect(data.chapters[0].scenes[0]).toMatchObject({text:expect.stringContaining('“No,” said Sam.')});
  expect(data.castLinks?.[0].name).toBe('Alex');
  expect(JSON.stringify(data)).not.toMatch(/private|revisions|images/);
});
