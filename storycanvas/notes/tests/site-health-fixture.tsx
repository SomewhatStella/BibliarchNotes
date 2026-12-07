import React from 'react';
import {createRoot} from 'react-dom/client';
import {SiteHealth} from '../src/components/SiteHealth';
createRoot(document.getElementById('root')!).render(<div className="admin-shell"><div className="admin-page"><h1 className="admin-title">Admin</h1><SiteHealth/></div></div>);
