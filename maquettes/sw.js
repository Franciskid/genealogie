// Version 20261231a · aucun cache de fichiers ni de données.
// L'application installée sur un téléphone ou un ordinateur. Elle lit toujours le site : rien de la famille n'est gardé
// sur l'appareil, pour qu'un accès bloqué le soit aussi ici. Sans réseau, une page le dit simplement.
const SANS_RESEAU = `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>Pas de connexion</title>
<style>:root{color-scheme:light dark}body{display:grid;place-items:center;min-height:100vh;min-height:100dvh;margin:0;padding:24px;box-sizing:border-box;background:#f7f7f8;color:#101214;font:16px/1.5 ui-sans-serif,system-ui,sans-serif;text-align:center}
h1{margin:0 0 8px;font-size:24px;letter-spacing:-.02em}p{margin:0 0 22px;color:#666c75;max-width:36ch}a{display:inline-block;padding:11px 20px;border-radius:10px;background:#101214;color:#fff;font-weight:600;text-decoration:none}
@media(prefers-color-scheme:dark){body{background:#0f1012;color:#f3f4f5}p{color:#9ca2ab}a{background:#f3f4f5;color:#101214}}</style>
<main><h1>Pas de connexion</h1><p>L’arbre de la famille se lit en ligne. Vérifiez le réseau, puis réessayez.</p><a href="">Réessayer</a></main></html>`;

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // tout le reste va droit au site
  e.respondWith(fetch(e.request).catch(() => new Response(SANS_RESEAU, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
