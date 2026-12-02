/**
 * Parse a positive integer from route params or request payloads.
 * Returns null if the value is not a valid positive integer.
 */
const parsePositiveInt = (value) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
};

/**
 * Create an Error with an attached HTTP status code.
 */
const createHttpError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

/**
 * Resolve an appropriate HTTP status code for service/Prisma errors.
 */
const getErrorStatus = (error, fallbackStatus = 400) => {
  if (error?.status) return error.status;
  if (error?.code === 'P2025') return 404;
  if (error?.code === 'P2002' || error?.code === 'P2003') return 400;
  return fallbackStatus;
};

module.exports = {
  parsePositiveInt,
  createHttpError,
  getErrorStatus,
};

