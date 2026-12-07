import { isSequelizeReady } from './sequelize.js';

export function isDbReady() {
  return isSequelizeReady();
}

export function allowMemoryAuth() {
  return process.env.ALLOW_MEMORY_AUTH === '1' && process.env.NODE_ENV !== 'production';
}

export function dbUnavailableResponse(res, action = 'complete this request') {
  return res.status(503).json({
    success: false,
    message: `Database unavailable. Cannot ${action}. Please try again in a moment.`
  });
}
