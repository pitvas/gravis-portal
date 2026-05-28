import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';

const API_URL = 'http://localhost:3000/api/auth';
const TOKEN_KEY = 'gravis.token';
const USER_KEY = 'gravis.user';

export interface RegisterDetails {
  firstName: string;
  lastName: string;
  password: string;
}

export interface AuthUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private http = inject(HttpClient);

  // Промежуточное состояние двухшагового регистра.
  pendingEmail = signal('');

  // Источник истины — localStorage. Sigals читают/пишут его.
  token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  currentUser = signal<AuthUser | null>(readUser());
  isAuthenticated = computed(() => this.token() !== null);

  sendCode(email: string): Observable<{ success: boolean }> {
    this.pendingEmail.set(email);
    return this.http.post<{ success: boolean }>(`${API_URL}/send-code`, { email });
  }

  verifyCode(code: string): Observable<{ verified: boolean }> {
    return this.http.post<{ verified: boolean }>(`${API_URL}/verify-code`, {
      email: this.pendingEmail(),
      code,
    });
  }

  register(details: RegisterDetails): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/register`, {
        email: this.pendingEmail(),
        ...details,
      })
      .pipe(tap((res) => this.persistSession(res)));
  }

  login(email: string, password: string): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${API_URL}/login`, { email, password })
      .pipe(tap((res) => this.persistSession(res)));
  }

  // Локальный logout. Без обращения к бэку — JWT stateless.
  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.token.set(null);
    this.currentUser.set(null);
    this.pendingEmail.set('');
  }

  private persistSession(res: AuthResponse): void {
    localStorage.setItem(TOKEN_KEY, res.token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    this.token.set(res.token);
    this.currentUser.set(res.user);
    this.pendingEmail.set('');
  }
}

function readUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}
