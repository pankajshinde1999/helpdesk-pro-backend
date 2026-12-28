import type { AssignmentStrategy, Availability, Category } from '#shared/types/roles.js';

export interface TeamMemberDto {
  id: string;
  fullName: string;
  email: string;
  availability: Availability;
  maxOpenTickets: number;
  isActive: boolean;
}

export interface TeamDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  categories: Category[];
  assignmentStrategy: AssignmentStrategy;
  lead: { id: string; fullName: string } | null;
  memberCount: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TeamDetailDto extends TeamDto {
  members: TeamMemberDto[];
}
