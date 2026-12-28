import type { ErrorRequestHandler } from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { AppError } from '#shared/errors/app-error.js';
import { isProd } from '#config/env.js';

export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const traceId = String(req.id ?? '');

  // Known, intentional errors
  if (err instanceof AppError) {
    if (err.statusCode >= 500) req.log.error({ err }, err.message);
    else req.log.warn({ code: err.code }, err.message);
    return res.status(err.statusCode).json({
      success: false,
      error: { code: err.code, message: err.message, details: err.details, traceId },
    });
  }

  // Upload limits (size / count / unexpected field)
  if (err instanceof multer.MulterError) {
    const tooLarge = err.code === 'LIMIT_FILE_SIZE';
    return res.status(tooLarge ? 413 : 422).json({
      success: false,
      error: { code: tooLarge ? 'FILE_TOO_LARGE' : 'UPLOAD_ERROR', message: err.message, details: [{ field: 'files', message: err.message }], traceId },
    });
  }

  // Malformed JSON body
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, error: { code: 'BAD_JSON', message: 'Malformed JSON body', traceId } });
  }

  // Mongo duplicate key
  if (err?.code === 11000) {
    const field = Object.keys(err.keyPattern ?? {})[0];
    return res.status(409).json({
      success: false,
      error: { code: 'CONFLICT', message: field ? `Duplicate value for ${field}` : 'Duplicate value', traceId },
    });
  }

  // Mongoose schema validation / document validation (server-side $jsonSchema)
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return res.status(422).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Validation failed', details, traceId } });
  }
  if (err?.code === 121) {
    return res.status(422).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'Document failed validation', traceId } });
  }

  req.log.error({ err }, 'Unhandled error');
  res.status(500).json({
    success: false,
    error: { code: 'INTERNAL_ERROR', message: isProd ? 'Internal server error' : String(err?.message ?? err), traceId },
  });
};
