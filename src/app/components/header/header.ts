import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { AuthService } from '../../services/auth';

@Component({
  selector: 'app-header',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  templateUrl: './header.html',
  styleUrl: './header.scss',
})
export class Header {
  private auth = inject(AuthService);

  // Кнопку-гамбургер показываем только там, где есть сайдбар (MainLayout).
  showMenuButton = input(false);
  menuToggle = output<void>();

  appName = signal('Gravis');
  user = this.auth.currentUser;
  initial = computed(() => {
    const u = this.user();
    return u?.firstName?.charAt(0).toUpperCase() ?? '?';
  });
  fullName = computed(() => {
    const u = this.user();
    return u ? `${u.firstName} ${u.lastName}` : '';
  });

  onLogout(): void {
    this.auth.logout();
    // Навигацию делает interceptor только при 401; здесь — явный logout, поэтому
    // тоже ведём в /auth/login. Простой full reload — самый надёжный способ
    // сбросить любые in-memory сторы (categories/cards) без лишнего кода.
    window.location.href = '/auth/login';
  }
}
