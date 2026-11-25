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
    background_color: '#fafaf7',
    theme_color: '#fafaf7',
    // Provisional icons (neutral wordmark tiles) until the official logo is supplied.
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
