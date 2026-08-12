import * as service from './service.js';

export async function getMenu(req, res) {
  res.json(await service.getMenu(req.validated.params.slug));
}
