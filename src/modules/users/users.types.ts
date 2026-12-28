import type { Availability, Role } from '#shared/types/roles.js';

export interface TeamRef {
  id: string;
  name: string;
}

export interface AgentDto {
  id: string;
  fullName: string;
  email: string;
  roles: Role[];
  teams: TeamRef[];
  teamIds: string[];
  availability: Availability;
  maxOpenTickets: number;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

/** Returned once from create / reset-password; the plain password is never stored. */
export interface AgentWithTempPassword {
  agent: AgentDto;
  temporaryPassword: string;
}
