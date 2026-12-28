import type { MessageType } from '#shared/types/roles.js';

export interface AttachmentDto {
  name: string;
  /** Relative to the API base, e.g. `/attachments/ab12….pdf` (requires the bearer token). */
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface MessageDto {
  id: string;
  ticketId: string;
  ticketNo: string;
  type: MessageType;
  body: string;
  author: { id: string; fullName: string; role: 'ADMIN' | 'AGENT' | 'CUSTOMER' } | null;
  attachments: AttachmentDto[];
  createdAt: string;
  /** Staff only: who has read this message. */
  readBy?: { userId: string; at: string }[];
}
