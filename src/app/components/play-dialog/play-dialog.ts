import { Component, computed, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { Card } from '../../services/cards';

export interface PlayDialogData {
  cards: Card[];
  reversed: boolean;
  quiz: boolean;
}

@Component({
  selector: 'app-play-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, FormsModule],
  templateUrl: './play-dialog.html',
  styleUrl: './play-dialog.scss',
})
export class PlayDialog {
  private data = inject<PlayDialogData>(MAT_DIALOG_DATA);

  cards: Card[];
  reversed: boolean;
  quiz: boolean;
  currentIndex = signal(0);
  isFlipped = signal(false);
  skipTransition = signal(false);
  userInput = signal('');
  checked = signal(false);
  showSuccess = signal(false);
  showFail = signal(false);
  correctCount = signal(0);
  wrongCount = signal(0);
  showResults = signal(false);
  answers: { card: Card; userAnswer: string; correct: boolean }[] = [];
  confetti: { x: number; y: number; rot: number; delay: number; color: string }[] = [];

  currentCard = computed(() => this.cards[this.currentIndex()]);
  frontText = computed(() => this.reversed ? this.currentCard().definition : this.currentCard().title);
  backText = computed(() => this.reversed ? this.currentCard().title : this.currentCard().definition);
  isFirst = computed(() => this.currentIndex() === 0);
  isLast = computed(() => this.currentIndex() === this.cards.length - 1);
  counter = computed(() => `${this.currentIndex() + 1} / ${this.cards.length}`);

  constructor() {
    this.cards = this.shuffle([...this.data.cards]);
    this.reversed = this.data.reversed;
    this.quiz = this.data.quiz;
  }

  flip(): void {
    if (!this.quiz) {
      this.isFlipped.update((v) => !v);
    }
  }

  check(): void {
    const input = this.userInput().trim();
    const title = this.currentCard().title.trim();
    const correct = input.toLowerCase() === title.toLowerCase();
    this.checked.set(true);
    this.answers.push({ card: this.currentCard(), userAnswer: input, correct });
    if (correct) {
      this.confetti = this.generateConfetti();
      this.showSuccess.set(true);
      this.correctCount.update((c) => c + 1);
    } else {
      this.showFail.set(true);
      this.wrongCount.update((c) => c + 1);
    }
  }

  finish(): void {
    this.showResults.set(true);
  }

  retry(): void {
    this.cards = this.shuffle([...this.cards]);
    this.currentIndex.set(0);
    this.correctCount.set(0);
    this.wrongCount.set(0);
    this.answers = [];
    this.showResults.set(false);
    this.resetQuizState();
  }

  next(): void {
    this.advance();
  }

  back(): void {
    if (!this.isFirst()) {
      this.resetQuizState();
      this.skipTransition.set(true);
      this.isFlipped.set(false);
      this.currentIndex.update((i) => i - 1);
      setTimeout(() => this.skipTransition.set(false));
    }
  }

  onInput(event: Event): void {
    this.userInput.set((event.target as HTMLInputElement).value);
  }

  private advance(): void {
    if (!this.isLast()) {
      this.resetQuizState();
      this.skipTransition.set(true);
      this.isFlipped.set(false);
      this.currentIndex.update((i) => i + 1);
      setTimeout(() => this.skipTransition.set(false));
    }
  }

  private resetQuizState(): void {
    this.userInput.set('');
    this.checked.set(false);
    this.showSuccess.set(false);
    this.showFail.set(false);
  }

  private shuffle(arr: Card[]): Card[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  private generateConfetti() {
    const colors = ['#7c3aed', '#22c55e', '#f59e0b', '#ef4444', '#3b82f6'];
    return Array.from({ length: 25 }, (_, i) => ({
      x: Math.random() * 200 - 100,
      y: Math.random() * -150 - 20,
      rot: Math.random() * 720 - 360,
      delay: i * 0.04,
      color: colors[i % colors.length],
    }));
  }
}
