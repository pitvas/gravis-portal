import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { KeyValuePipe } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { AddCategoryDialog } from '../../components/add-category-dialog/add-category-dialog';
import { ConfirmDialog } from '../../components/confirm-dialog/confirm-dialog';
import { CategoryService } from '../../services/category';

@Component({
  selector: 'app-category',
  imports: [KeyValuePipe, MatIconModule, MatButtonModule, RouterLink],
  templateUrl: './category.html',
  styleUrl: './category.scss',
})
export class Category implements OnInit {
  private dialog = inject(MatDialog);
  private snackBar = inject(MatSnackBar);
  categoryService = inject(CategoryService);

  pageTitle = signal('Categories');
  isEmpty = computed(() => Object.keys(this.categoryService.categories()).length === 0);

  ngOnInit(): void {
    this.categoryService.loadCategories();
  }

  onAddCategory(): void {
    const dialogRef = this.dialog.open(AddCategoryDialog, {
      width: '90vw',
      maxWidth: '400px',
    });

    dialogRef.afterClosed().subscribe((name: string | undefined) => {
      if (name) {
        this.categoryService.addCategory(name);
      }
    });
  }

  onEditCategory(event: Event, id: string, name: string): void {
    event.preventDefault();
    event.stopPropagation();

    const dialogRef = this.dialog.open(AddCategoryDialog, {
      width: '90vw',
      maxWidth: '400px',
      data: { name },
    });

    dialogRef.afterClosed().subscribe((newName: string | undefined) => {
      if (newName) {
        this.categoryService.updateCategory(id, newName).subscribe({
          next: () => {
            this.categoryService.updateCategoryInState(id, newName);
            this.snackBar.open('Category updated successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to update category', 'Close', { duration: 3000 });
          },
        });
      }
    });
  }

  onDeleteCategory(event: Event, id: string, name: string): void {
    event.preventDefault();
    event.stopPropagation();

    const dialogRef = this.dialog.open(ConfirmDialog, {
      width: '90vw',
      maxWidth: '400px',
      data: {
        title: 'Delete Category',
        message: `Are you sure you want to delete "${name}"? All cards in this category will also be deleted.`,
      },
    });

    dialogRef.afterClosed().subscribe((confirmed: boolean) => {
      if (confirmed) {
        this.categoryService.deleteCategory(id).subscribe({
          next: () => {
            this.categoryService.removeCategoryFromState(id);
            this.snackBar.open('Category deleted successfully', 'Close', { duration: 3000 });
          },
          error: () => {
            this.snackBar.open('Failed to delete category', 'Close', { duration: 3000 });
          },
        });
      }
    });
  }
}
