import * as service from './service.js';

const PUBLIC_CACHE_SECONDS = 30;

export async function getMenu(req, res) {
  const menu = await service.getMenu(req.validated.params.slug);

  res.set('Cache-Control', `public, max-age=${PUBLIC_CACHE_SECONDS}`);
  res.json(menu);
}
