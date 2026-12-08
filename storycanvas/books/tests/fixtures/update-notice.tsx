import React from 'react';
import {createRoot} from 'react-dom/client';
import UpdateNotice from '../../src/UpdateNotice';
const w = window as any;
w.prepared = 0;
const withPrepare = new URLSearchParams(location.search).get('prepare');
const prepare = withPrepare ? async () => { w.prepared++; return withPrepare === 'saved'; } : undefined;
createRoot(document.getElementById('root')!).render(<UpdateNotice versionUrl="/api/version" build="aaa" prepareReload={prepare}/>);
