// Shapes of the Kaiketsu API envelope (see kaiketsu-backend/src/core/response.js).

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiSuccess<T> {
  success: true;
  message?: string;
  data: T;
  meta?: { pagination?: Pagination };
}

export interface ApiErrorDetail {
  location?: 'body' | 'query' | 'params';
  path?: string;
  message?: string;
}

export interface ApiErrorBody {
  success: false;
  message: string;
  error: { code: string; details?: ApiErrorDetail[] };
  requestId?: string;
}

/** A list endpoint's result: the items plus pagination. */
export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

/** Query parameters accepted by every paginated list endpoint. */
export interface PageQuery {
  page?: number;
  limit?: number;
  /** e.g. "-createdAt" or "lastName,firstName" */
  sort?: string;
}
