import { z } from 'zod';
import { Types } from 'mongoose';

export const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
export const idParam = z.object({ id: objectId });

export const toObjectId = (id: string) => new Types.ObjectId(id);
