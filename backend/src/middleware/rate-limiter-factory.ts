import baseRateLimit, { type Options } from 'express-rate-limit';

/**
 * express-rate-limit, switched off while the automated test suite runs.
 * Limits are kept in memory per process, so tests that hit the same route
 * repeatedly would otherwise start failing with 429 after a few requests.
 * Any `skip` rule passed in still applies outside tests.
 */
const isTestRun = process.env.NODE_ENV === 'test' || process.env.VITEST === 'true';

export function rateLimit(options: Partial<Options>) {
  const { skip, ...rest } = options;
  return baseRateLimit({
    ...rest,
    skip: (req, res) => isTestRun || (skip ? skip(req, res) : false),
  });
}
