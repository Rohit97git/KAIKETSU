import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { API_URL } from './api.config';
import { ApiSuccess, Page } from './api.models';

type QueryValue = string | number | boolean | Date | null | undefined;
export type Query = Record<string, QueryValue>;

/** Drops empty values so optional filters are simply left out of the URL. */
export const toParams = (query: Query = {}): HttpParams => {
  let params = new HttpParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === null || value === undefined || value === '') continue;
    params = params.set(key, value instanceof Date ? value.toISOString() : String(value));
  }
  return params;
};

/**
 * Thin wrapper over HttpClient that unwraps the API envelope.
 * Feature services build on it; components never call HttpClient directly.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = inject(API_URL);

  url(path: string): string {
    return `${this.baseUrl}${path}`;
  }

  get<T>(path: string, query?: Query): Observable<T> {
    return this.http
      .get<ApiSuccess<T>>(this.url(path), { params: toParams(query) })
      .pipe(map((res) => res.data));
  }

  getPage<T>(path: string, query?: Query): Observable<Page<T>> {
    return this.http.get<ApiSuccess<T[]>>(this.url(path), { params: toParams(query) }).pipe(
      map((res) => ({
        items: res.data,
        pagination: res.meta?.pagination ?? { page: 1, limit: res.data.length, total: res.data.length, totalPages: 1 },
      })),
    );
  }

  post<T>(path: string, body: unknown = {}): Observable<ApiSuccess<T>> {
    return this.http.post<ApiSuccess<T>>(this.url(path), body);
  }

  patch<T>(path: string, body: unknown): Observable<ApiSuccess<T>> {
    return this.http.patch<ApiSuccess<T>>(this.url(path), body);
  }

  put<T>(path: string, body: unknown): Observable<ApiSuccess<T>> {
    return this.http.put<ApiSuccess<T>>(this.url(path), body);
  }

  delete<T>(path: string): Observable<ApiSuccess<T>> {
    return this.http.delete<ApiSuccess<T>>(this.url(path));
  }
}
