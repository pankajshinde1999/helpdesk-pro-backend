import type { Priority } from '#shared/types/roles.js';

export interface SlaPolicyDto {
  id: string;
  priority: Priority;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  businessHoursOnly: boolean;
  isActive: boolean;
  updatedAt: string | null;
}
