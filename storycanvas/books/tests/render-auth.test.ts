import {it,expect} from 'vitest';
import {takeRender,resetRenderLimits,RENDER_LIMIT,RENDER_WINDOW_MS} from '../src/render-auth';
it('counts renders per writer and frees them after the window',()=>{
 resetRenderLimits();const t=1_000_000;
 for(let i=0;i<RENDER_LIMIT;i++)expect(takeRender('pdf','a',t+i)).toBeNull();
 expect(takeRender('pdf','a',t+10)?.status).toBe(429);
 expect(takeRender('pdf','b',t+10)).toBeNull();
 expect(takeRender('pdf','a',t+RENDER_WINDOW_MS+1)).toBeNull();
});
