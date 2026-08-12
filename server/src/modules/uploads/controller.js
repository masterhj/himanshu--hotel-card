import { createUploadUrl } from '../../lib/s3.js';

export async function createUpload(req, res) {
  const { purpose, contentType, contentLength } = req.validated.body;

  res.status(201).json(
    await createUploadUrl({
      restaurantId: req.staff.restaurantId,
      purpose,
      contentType,
      contentLength,
    }),
  );
}
