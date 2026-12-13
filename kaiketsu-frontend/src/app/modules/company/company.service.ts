import { Injectable, inject } from '@angular/core';
import { Observable, map, tap } from 'rxjs';
import { ApiService } from '../../core/api/api.service';
import { Company, CompanyAddress, CompanySettings } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';

export interface CompanyUpdate {
  companyName?: string;
  email?: string;
  phone?: string;
  industry?: string;
  address?: CompanyAddress;
  settings?: Partial<CompanySettings>;
}

/** /api/v1/companies/me: the signed-in user's company. */
@Injectable({ providedIn: 'root' })
export class CompanyService {
  private readonly api = inject(ApiService);
  private readonly auth = inject(AuthService);

  get(): Observable<Company> {
    return this.api.get<Company>('/companies/me').pipe(tap((company) => this.auth.setCompany(company)));
  }

  /** `version` is the one last read: a stale version gets 409 CONCURRENT_MODIFICATION. */
  update(version: number, changes: CompanyUpdate): Observable<Company> {
    return this.api.patch<Company>('/companies/me', { version, ...changes }).pipe(
      map((res) => res.data),
      // The shell shows the company name and formats dates with these settings.
      tap((company) => this.auth.setCompany(company)),
    );
  }
}
