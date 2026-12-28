export interface FieldError {
  field: string;
  message: string;
}

export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: FieldError[],
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class BadRequestError extends AppError {
  constructor(m = 'Bad request', d?: FieldError[]) {
    super(400, 'BAD_REQUEST', m, d);
  }
}
export class ValidationError extends AppError {
  constructor(d: FieldError[]) {
    super(422, 'VALIDATION_ERROR', 'Validation failed', d);
  }
}
export class UnauthorizedError extends AppError {
  constructor(m = 'Authentication required') {
    super(401, 'UNAUTHORIZED', m);
  }
}
export class ForbiddenError extends AppError {
  constructor(m = 'You do not have permission') {
    super(403, 'FORBIDDEN', m);
  }
}
export class NotFoundError extends AppError {
  constructor(entity = 'Resource') {
    super(404, 'NOT_FOUND', `${entity} not found`);
  }
}
export class ConflictError extends AppError {
  constructor(m = 'Conflict', d?: FieldError[]) {
    super(409, 'CONFLICT', m, d);
  }
}
export class BusinessRuleError extends AppError {
  constructor(m: string, d?: FieldError[]) {
    super(422, 'BUSINESS_RULE', m, d);
  }
}
