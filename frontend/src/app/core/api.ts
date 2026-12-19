import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, catchError, throwError } from 'rxjs';
import { I18n } from './i18n';

export interface ApiError { detail: string; diagnostic?: string; fields: Record<string, string[]>; status: number }
export interface Paged<T> { count: number; next: string | null; previous: string | null; results: T[] }
export interface Toast { id: number; kind: 'ok' | 'err' | 'info'; text: string }

@Injectable({ providedIn: 'root' })
export class Toasts {
  readonly items = signal<Toast[]>([]);
  private seq = 0;
  show(kind: Toast['kind'], text: string): void {
    const id = ++this.seq;
    this.items.update((list) => [...list.slice(-4), { id, kind, text }]);
    setTimeout(() => this.items.update((list) => list.filter((t) => t.id !== id)), 6000);
  }
  ok(text: string): void { this.show('ok', text); }
  err(text: string): void { this.show('err', text); }
}

/** Localize known backend (DRF) validation messages into the UI language;
 *  unknown messages pass through (backend also localizes via Accept-Language). */
export function localizeBackendMessage(msg: string, i18n: I18n): string {
  const known: Record<string, string> = {
    'This field is required.': 'این فیلد الزامی است.',
    'This field may not be blank.': 'این فیلد نمی‌تواند خالی باشد.',
    'This field may not be null.': 'این فیلد نمی‌تواند خالی باشد.',
    'Enter a valid email address.': 'ایمیل معتبر وارد کنید.',
    'A valid integer is required.': 'عدد صحیح معتبر وارد کنید.',
    'A valid number is required.': 'عدد معتبر وارد کنید.',
    'Invalid pk': 'شناسه نامعتبر است.',
    'Not found.': 'یافت نشد.',
    'Authentication credentials were not provided.': 'اطلاعات ورود ارائه نشده است.',
    'Given token not valid for any token type': 'توکن معتبر نیست.',
    'No active account found with the given credentials': 'حساب فعالی با این اطلاعات یافت نشد.',
    'You do not have permission to perform this action.': 'اجازه انجام این کار را ندارید.',
    'Method not allowed.': 'این روش مجاز نیست.',
    'Invalid data. Expected a dictionary, but got a list.': 'داده نامعتبر است.',
  };
  const fa = known[msg];
  if (fa) return i18n.t(fa, msg);
  if (/already exists/i.test(msg)) {
    return i18n.t('این مقدار قبلاً ثبت شده است.', 'This value already exists.');
  }
  if (/must be unique/i.test(msg)) {
    return i18n.t('این مقدار باید یکتا باشد.', 'This value must be unique.');
  }
  return msg;
}

export function toApiError(err: unknown, i18n: I18n): ApiError {
  if (err instanceof HttpErrorResponse) {
    const body = (err.error ?? {}) as { detail?: string; diagnostic?: string; fields?: Record<string, string[]> };
    const fields: Record<string, string[]> = {};
    for (const [k, msgs] of Object.entries(body.fields ?? {})) {
      fields[k] = (msgs ?? []).map((m) => localizeBackendMessage(String(m), i18n));
    }
    const firstField = Object.values(fields).flat()[0];
    return {
      status: err.status,
      diagnostic: body.diagnostic ? String(body.diagnostic) : undefined,
      fields,
      detail: (body.detail ? localizeBackendMessage(body.detail, i18n) : '') || firstField || (err.status === 0
        ? i18n.t('ارتباط با سرور برقرار نشد.', 'Could not reach the server.')
        : i18n.t('خطایی رخ داد.', 'An error occurred.')),
    };
  }
  return { status: 0, fields: {}, detail: i18n.t('خطایی رخ داد.', 'An error occurred.') };
}

@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  private i18n = inject(I18n);
  private toasts = inject(Toasts);
  readonly base = '/api/v1/';

  private url(path: string): string { return this.base + path.replace(/^\//, ''); }

  private handle<T>(obs: Observable<T>, notify = true, path = ''): Observable<T> {
    return obs.pipe(catchError((err: unknown) => {
      const apiErr = toApiError(err, this.i18n);
      if (notify && (apiErr.status !== 401 || path.startsWith('auth/'))) {
        this.toasts.err(apiErr.diagnostic && !apiErr.detail.includes(apiErr.diagnostic)
          ? `${apiErr.detail}: ${apiErr.diagnostic}` : apiErr.detail);
      }
      return throwError(() => apiErr);
    }));
  }

  get<T>(path: string, params: Record<string, string | number | boolean | null | undefined> = {}, notify = true): Observable<T> {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
    }
    return this.handle(this.http.get<T>(this.url(path), { params: p }), notify, path);
  }

  post<T>(path: string, body: unknown = {}, notify = true): Observable<T> {
    return this.handle(this.http.post<T>(this.url(path), body), notify, path);
  }

  put<T>(path: string, body: unknown): Observable<T> {
    return this.handle(this.http.put<T>(this.url(path), body), true, path);
  }

  patch<T>(path: string, body: unknown): Observable<T> {
    return this.handle(this.http.patch<T>(this.url(path), body), true, path);
  }

  delete<T>(path: string, body: unknown = {}): Observable<T> {
    return this.handle(this.http.request<T>('delete', this.url(path), { body }), true, path);
  }

  /** Download a file (reports, Postman, PDF docs) as a blob and save it. */
  download(path: string, params: Record<string, string | number | boolean | null | undefined>, filename: string): void {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
    }
    this.http.get(this.url(path), { params: p, responseType: 'blob', observe: 'response' }).subscribe({
      next: (res) => {
        const blob = res.body;
        if (!blob) return;
        const name = filenameFromDisposition(res.headers.get('content-disposition')) || filename;
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      },
      error: (err: unknown) => this.toasts.err(toApiError(err, this.i18n).detail),
    });
  }
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  return m ? decodeURIComponent(m[1]) : null;
}
