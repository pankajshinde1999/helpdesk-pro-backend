import cron, { type ScheduledTask } from 'node-cron';
import { env } from '#config/env.js';
import { logger } from '#shared/logger/logger.js';
import type { SlaScanJob } from './sla-scan.job.js';
import type { AutoCloseJob } from './auto-close.job.js';

/** Starts the background jobs. Run on exactly one instance (`RUN_JOBS=true`). */
export function startScheduler(jobs: { slaScan: SlaScanJob; autoClose: AutoCloseJob }) {
  if (!env.RUN_JOBS) {
    logger.info('Background jobs disabled (RUN_JOBS=false)');
    return { stop: () => undefined };
  }
  if (!cron.validate(env.SLA_SCAN_CRON)) throw new Error(`Invalid SLA_SCAN_CRON: ${env.SLA_SCAN_CRON}`);

  const guarded = (name: string, fn: () => Promise<unknown>) => async () => {
    try {
      await fn();
    } catch (err) {
      logger.error({ err, job: name }, 'job.failed');
    }
  };

  const tasks: ScheduledTask[] = [
    cron.schedule(env.SLA_SCAN_CRON, guarded('sla-scan', () => jobs.slaScan.run()), { name: 'sla-scan', noOverlap: true }),
    cron.schedule('5 * * * *', guarded('auto-close', () => jobs.autoClose.run()), { name: 'auto-close', noOverlap: true }),
  ];
  logger.info({ slaScan: env.SLA_SCAN_CRON, autoClose: 'hourly' }, 'Background jobs scheduled');
  return {
    stop: () => tasks.forEach((t) => void t.stop()),
  };
}
