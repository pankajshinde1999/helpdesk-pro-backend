import type { Request, Response } from 'express';
import { ok } from '#shared/http/response.js';
import { input } from '#shared/middleware/validate.js';
import { logger } from '#shared/logger/logger.js';
import type { ReportsService } from './reports.service.js';
import type { CsatTrendQuery, HeatmapQuery, RangeQuery } from './reports.schema.js';

export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  overview = async (req: Request, res: Response) => {
    ok(res, await this.service.overview(req.user!, input<{ teamId?: string }>(req, 'query').teamId));
  };

  sla = async (req: Request, res: Response) => {
    ok(res, await this.service.sla(req.user!, input<RangeQuery>(req, 'query')));
  };

  agents = async (req: Request, res: Response) => {
    ok(res, await this.service.agents(req.user!, input<RangeQuery>(req, 'query')));
  };

  heatmap = async (req: Request, res: Response) => {
    ok(res, await this.service.heatmap(req.user!, input<HeatmapQuery>(req, 'query')));
  };

  csat = async (req: Request, res: Response) => {
    ok(res, await this.service.csatTrend(req.user!, input<CsatTrendQuery>(req, 'query')));
  };

  me = async (req: Request, res: Response) => {
    ok(res, await this.service.me(req.user!));
  };

  exportCsv = async (req: Request, res: Response) => {
    const q = input<RangeQuery>(req, 'query');
    const stream = await this.service.exportCsv(req.user!, q);
    const name = `tickets_${q.from.toISOString().slice(0, 10)}_${q.to.toISOString().slice(0, 10)}.csv`;
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${name}"`);
    stream.on('error', (err) => {
      logger.error({ err }, 'reports.export_failed');
      res.destroy(err);
    });
    stream.pipe(res);
  };
}
