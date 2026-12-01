import { type MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Cozomia',
    short_name: 'Cozomia',
    description: 'Veri, tasarım ve görselleştirme üzerine eğitim ve danışmanlık',
    lang: 'tr',
    start_url: '/hesabim',
    scope: '/',
    display: 'standalone',
    background_color: '#f9f9f9',
    theme_color: '#f9f9f9',
    // The Cozomia mark from the favicon (app/icon.svg) on the paper background; maskable keeps it in the safe zone.
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
