import type {MetadataRoute} from 'next';
// "Add to home screen" for the whole site (Notes pages link this same file; see notes/src/app/layout.tsx).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Bibliarch',
    short_name: 'Bibliarch',
    description: 'Plan your story on a visual board, then write and design the book.',
    start_url: '/?source=home-screen',
    scope: '/',
    display: 'standalone',
    background_color: '#fdfbf4',
    theme_color: '#fdfbf4',
    icons: [
      {src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any'},
      {src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any'},
      {src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable'},
    ],
  };
}
