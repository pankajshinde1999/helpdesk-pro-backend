import { ConflictError, ForbiddenError, NotFoundError } from '#shared/errors/app-error.js';
import { buildMeta } from '#shared/http/pagination.js';
import { logger } from '#shared/logger/logger.js';
import { slugify } from '#shared/text/slugify.js';
import { toObjectId } from '#shared/validation/common.js';
import type { UsersRepository } from '#modules/users/users.repository.js';
import { isAdmin, type Viewer } from '#modules/tickets/ticket.policy.js';
import type { KbDoc } from './kb.model.js';
import type { KbRepository } from './kb.repository.js';
import type { AdminListQuery, CreateArticleDto, PublicListQuery, UpdateArticleDto } from './kb.schema.js';

export interface ArticleSummaryDto {
  id: string;
  title: string;
  slug: string;
  category: KbDoc['category'];
  tags: string[];
  excerpt: string;
  status: KbDoc['status'];
  views: number;
  helpful: { yes: number; no: number };
  publishedAt: string | null;
  updatedAt: string;
}

export interface ArticleDto extends ArticleSummaryDto {
  body: string;
  author: { id: string; fullName: string } | null;
  canEdit?: boolean;
  canPublish?: boolean;
}

const excerpt = (body: string) => body.replace(/[#*`>_[\]()]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);
const iso = (d: Date | null | undefined) => (d ? new Date(d).toISOString() : null);

/**
 * Public help centre (PUBLISHED only) and staff editing.
 * Agents write and edit drafts; only admins publish, archive, edit published articles or delete.
 */
export class KbService {
  constructor(
    private readonly repo: KbRepository,
    private readonly users: UsersRepository,
  ) {}

  // ---------------------------------------------------------------- public

  async publicList(q: PublicListQuery) {
    const { items, total } = await this.repo.list({ statuses: ['PUBLISHED'], category: q.category, q: q.q }, q.page, q.limit);
    return { data: items.map((a) => this.summary(a)), meta: buildMeta(q, total) };
  }

  async publicGet(slug: string): Promise<ArticleDto> {
    const a = await this.repo.viewPublished(slug);
    if (!a) throw new NotFoundError('Article');
    return this.detail(a);
  }

  async feedback(slug: string, helpful: boolean) {
    const a = await this.repo.vote(slug, helpful);
    if (!a) throw new NotFoundError('Article');
    return { helpful: a.helpful };
  }

  /** Top 3 published articles for a ticket subject (new-ticket form, ticket create response, agent pane). */
  async suggest(subject: string) {
    const words = subject.trim();
    if (words.length < 3) return [];
    try {
      const rows = await this.repo.suggest(words, 3);
      return rows.map((a) => ({ title: a.title, slug: a.slug, category: a.category }));
    } catch (err) {
      logger.warn({ err }, 'kb.suggest_failed'); // e.g. text index missing — never block ticket creation
      return [];
    }
  }

  // ---------------------------------------------------------------- staff

  async adminList(v: Viewer, q: AdminListQuery) {
    const { items, total } = await this.repo.list({ statuses: q.status ? [q.status] : undefined, category: q.category, q: q.q }, q.page, q.limit);
    return { data: items.map((a) => ({ ...this.summary(a), canEdit: this.canEdit(v, a) })), meta: buildMeta(q, total) };
  }

  async adminGet(v: Viewer, id: string) {
    const a = await this.repo.findById(id);
    if (!a) throw new NotFoundError('Article');
    return this.detail(a, v);
  }

  async create(v: Viewer, dto: CreateArticleDto) {
    if (dto.status !== 'DRAFT' && !isAdmin(v)) throw new ForbiddenError('Only admins can publish articles');
    const slug = await this.uniqueSlug(dto.slug ?? slugify(dto.title), undefined, !!dto.slug);
    const a = await this.repo.create({
      title: dto.title,
      slug,
      category: dto.category,
      tags: dto.tags,
      body: dto.body,
      status: dto.status,
      authorId: toObjectId(v.id),
      publishedAt: dto.status === 'PUBLISHED' ? new Date() : null,
    });
    logger.info({ slug, status: a.status }, 'kb.created');
    return this.detail(a, v);
  }

  async update(v: Viewer, id: string, dto: UpdateArticleDto) {
    const a = await this.repo.findById(id);
    if (!a) throw new NotFoundError('Article');
    if (!this.canEdit(v, a)) throw new ForbiddenError('Only admins can change published or archived articles');
    if (dto.status && dto.status !== 'DRAFT' && !isAdmin(v)) throw new ForbiddenError('Only admins can publish articles');
    const set: Partial<KbDoc> = {
      ...(dto.title !== undefined && { title: dto.title }),
      ...(dto.category !== undefined && { category: dto.category }),
      ...(dto.tags !== undefined && { tags: dto.tags }),
      ...(dto.body !== undefined && { body: dto.body }),
    };
    if (dto.slug && dto.slug !== a.slug) set.slug = await this.uniqueSlug(dto.slug, id, true);
    if (dto.status && dto.status !== a.status) {
      set.status = dto.status;
      if (dto.status === 'PUBLISHED' && !a.publishedAt) set.publishedAt = new Date();
    }
    const updated = await this.repo.update(id, set);
    logger.info({ slug: updated!.slug, status: updated!.status }, 'kb.updated');
    return this.detail(updated!, v);
  }

  async remove(v: Viewer, id: string) {
    if (!isAdmin(v)) throw new ForbiddenError('Only admins can delete articles');
    const a = await this.repo.findById(id);
    if (!a) throw new NotFoundError('Article');
    await this.repo.delete(id);
  }

  // ---------------------------------------------------------------- helpers

  private canEdit(v: Viewer, a: KbDoc) {
    return isAdmin(v) || a.status === 'DRAFT';
  }

  private async uniqueSlug(base: string, exceptId: string | undefined, explicit: boolean) {
    const root = base || 'article';
    if (!(await this.repo.slugExists(root, exceptId))) return root;
    if (explicit) throw new ConflictError(`Slug "${root}" is already used`, [{ field: 'slug', message: 'Already used' }]);
    for (let i = 2; i < 50; i++) {
      const candidate = `${root}-${i}`;
      if (!(await this.repo.slugExists(candidate, exceptId))) return candidate;
    }
    return `${root}-${Date.now()}`;
  }

  private summary(a: KbDoc): ArticleSummaryDto {
    return {
      id: String(a._id),
      title: a.title,
      slug: a.slug,
      category: a.category,
      tags: a.tags ?? [],
      excerpt: excerpt(a.body ?? ''),
      status: a.status,
      views: a.views ?? 0,
      helpful: { yes: a.helpful?.yes ?? 0, no: a.helpful?.no ?? 0 },
      publishedAt: iso(a.publishedAt),
      updatedAt: iso(a.updatedAt ?? a.createdAt)!,
    };
  }

  private async detail(a: KbDoc, v?: Viewer): Promise<ArticleDto> {
    const [author] = await this.users.findManyByIds([String(a.authorId)]);
    return {
      ...this.summary(a),
      body: a.body,
      author: author ? { id: String(author._id), fullName: author.fullName } : null,
      ...(v && { canEdit: this.canEdit(v, a), canPublish: isAdmin(v) }),
    };
  }
}
