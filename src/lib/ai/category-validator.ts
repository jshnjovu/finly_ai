import { 
  CategoryOperation, 
  CategoryOperationParams, 
  CategoryValidationContext, 
  CategoryError 
} from './types';

export class CategoryValidator {
  private context: CategoryValidationContext;

  constructor(context: CategoryValidationContext) {
    this.context = context;
  }

  /**
   * Validate a category operation
   */
  async validateOperation(operation: CategoryOperation): Promise<{ isValid: boolean; errors: CategoryError[]; requiresConfirmation?: boolean; confirmationMessage?: string }> {
    const errors: CategoryError[] = [];

    try {
      switch (operation.operation) {
        case 'create_category':
          errors.push(...await this.validateCreateCategory(operation.params));
          break;
        case 'create_multiple_categories':
          errors.push(...await this.validateCreateMultipleCategories(operation.params));
          break;
        case 'update_category':
          errors.push(...await this.validateUpdateCategory(operation.params));
          break;
        case 'delete_category':
          errors.push(...await this.validateDeleteCategory(operation.params));
          break;
        case 'delete_multiple_categories':
          errors.push(...await this.validateDeleteMultipleCategories(operation.params));
          break;
        case 'update_multiple_categories':
          errors.push(...await this.validateUpdateMultipleCategories(operation.params));
          break;
        case 'move_category':
          errors.push(...await this.validateMoveCategory(operation.params));
          break;
        case 'merge_categories':
          errors.push(...await this.validateMergeCategories(operation.params));
          break;
        case 'list_categories':
          // No validation needed for list operations
          break;
        case 'download_categories':
          // No validation needed for download operations
          break;
        case 'reassign_transactions':
          // No validation needed for reassignment operations
          break;
        default:
          errors.push({
            type: 'validation',
            message: `Unknown operation: ${operation.operation}`,
            categoryName: operation.params.categoryName as string
          });
      }
    } catch (error) {
      errors.push({
        type: 'validation',
        message: error instanceof Error ? error.message : 'Unknown validation error',
        categoryName: operation.params.categoryName as string
      });
    }

    // Check if this is a destructive operation that requires confirmation
    const destructiveOperations = ['delete_category', 'delete_multiple_categories', 'move_category', 'merge_categories'];
    const isDestructiveOperation = destructiveOperations.includes(operation.operation);
    
    // Special handling for move_category with type mismatch warnings
    if (operation.operation === 'move_category' && errors.length > 0) {
      // Check if the error is actually a confirmation warning for type mismatch
      const typeWarningError = errors.find(error => {
        try {
          const details = JSON.parse(error.details || '{}');
          return details.requiresConfirmation && details.warningType === 'type_mismatch';
        } catch {
          return false;
        }
      });
      
      if (typeWarningError) {
        // This is a warning that requires confirmation, not a blocking error
        try {
          const details = JSON.parse(typeWarningError.details || '{}');
          return {
            isValid: true,
            errors: [],
            requiresConfirmation: true,
            confirmationMessage: details.confirmationMessage || typeWarningError.message
          };
        } catch {
          // If JSON parsing fails, fall back to treating as regular error
        }
      }
    }
    
    if (isDestructiveOperation && errors.length === 0) {
      // Generate confirmation message based on operation type
      let confirmationMessage = '';
      
      if (operation.operation === 'delete_category') {
        const categoryName = operation.params.categoryName as string;
        confirmationMessage = `Are you sure you want to delete the category "${categoryName}"? This action cannot be undone.`;
      } else if (operation.operation === 'delete_multiple_categories') {
        const categoryNames = operation.params.categoryNames as string[];
        confirmationMessage = `Are you sure you want to delete ${categoryNames.length} category(ies): ${categoryNames.join(', ')}? This action cannot be undone.`;
      } else if (operation.operation === 'move_category') {
        const categoryName = operation.params.categoryName as string;
        const newParentName = operation.params.newParentName as string;
        confirmationMessage = `Are you sure you want to move the category "${categoryName}" under "${newParentName}"? This will change the category hierarchy.`;
      } else if (operation.operation === 'merge_categories') {
        const sourceName = operation.params.sourceCategoryName as string;
        const targetName = operation.params.targetCategoryName as string;
        confirmationMessage = `Are you sure you want to merge "${sourceName}" into "${targetName}"? All transactions from "${sourceName}" will be moved to "${targetName}" and "${sourceName}" will be deleted. This action cannot be undone.`;
      }

      return {
        isValid: true,
        errors: [],
        requiresConfirmation: true,
        confirmationMessage
      };
    }

    return {
      isValid: errors.length === 0,
      errors
    };
  }

  /**
   * Validate delete multiple categories operation
   */
  private async validateDeleteMultipleCategories(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    const categoryNames = params.categoryNames || [];
    const categoryIds = params.categoryIds || [];

    if (categoryNames.length === 0 && categoryIds.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No categories specified for deletion',
        categoryName: 'multiple_categories'
      });
      return errors;
    }

    // Validate each category name
    for (const categoryName of categoryNames) {
      if (!categoryName || !categoryName.trim()) {
        errors.push({
          type: 'validation',
          message: 'Category name is required for all categories',
          categoryName: categoryName || 'unnamed'
        });
        continue;
      }

      const trimmedName = categoryName.trim();

      // Check if category exists
      const category = this.findCategoryByIdOrName(undefined, trimmedName);
      if (!category) {
        errors.push({
          type: 'validation',
          message: `Category "${trimmedName}" not found`,
          categoryName: trimmedName
        });
        continue;
      }

      // Check if category has children
      const children = this.context.existingCategories.filter(c => c.parent_id === category.id);
      if (children.length > 0) {
        errors.push({
          type: 'validation',
          message: `Cannot delete category "${trimmedName}" because it has ${children.length} child categories. Please delete or move the children first.`,
          categoryName: trimmedName
        });
      }

      // Check if category is used in transactions
      if (this.context.transactions) {
        const transactions = this.context.transactions.filter(t => t.selected_category_id === category.id);
        if (transactions.length > 0) {
          errors.push({
            type: 'validation',
            message: `Cannot delete category "${trimmedName}" because it is used in ${transactions.length} transactions. Please reassign the transactions first.`,
            categoryName: trimmedName
          });
        }
      }

      // Check if category is used in imported transactions
      if (this.context.importedTransactions) {
        const importedTransactions = this.context.importedTransactions.filter(t => t.selected_category_id === category.id);
        if (importedTransactions.length > 0) {
          errors.push({
            type: 'validation',
            message: `Cannot delete category "${trimmedName}" because it is used in ${importedTransactions.length} imported transactions. Please reassign the transactions first.`,
            categoryName: trimmedName
          });
        }
      }
    }

    // Validate each category ID
    for (const categoryId of categoryIds) {
      if (!categoryId) {
        errors.push({
          type: 'validation',
          message: 'Category ID is required for all categories',
          categoryId: categoryId || 'unknown'
        });
        continue;
      }

      // Check if category exists
      const category = this.findCategoryByIdOrName(categoryId, undefined);
      if (!category) {
        errors.push({
          type: 'validation',
          message: `Category with ID "${categoryId}" not found`,
          categoryId
        });
        continue;
      }

      // Check if category has children
      const children = this.context.existingCategories.filter(c => c.parent_id === category.id);
      if (children.length > 0) {
        errors.push({
          type: 'validation',
          message: `Cannot delete category "${category.name}" because it has ${children.length} child categories. Please delete or move the children first.`,
          categoryName: category.name,
          categoryId
        });
      }

      // Check if category is used in transactions
      if (this.context.transactions) {
        const transactions = this.context.transactions.filter(t => t.selected_category_id === category.id);
        if (transactions.length > 0) {
          errors.push({
            type: 'validation',
            message: `Cannot delete category "${category.name}" because it is used in ${transactions.length} transactions. Please reassign the transactions first.`,
            categoryName: category.name,
            categoryId
          });
        }
      }

      // Check if category is used in imported transactions
      if (this.context.importedTransactions) {
        const importedTransactions = this.context.importedTransactions.filter(t => t.selected_category_id === category.id);
        if (importedTransactions.length > 0) {
          errors.push({
            type: 'validation',
            message: `Cannot delete category "${category.name}" because it is used in ${importedTransactions.length} imported transactions. Please reassign the transactions first.`,
            categoryName: category.name,
            categoryId
          });
        }
      }
    }

    return errors;
  }

  /**
   * Validate create multiple categories operation
   */
  private async validateCreateMultipleCategories(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    // Handle both 'categories' (from AI function call) and 'categoriesToCreate' (from types) for backward compatibility
    let categoriesToCreate = params.categoriesToCreate || [];
    
    // If categoriesToCreate is empty, try to get from 'categories' parameter (AI function call format)
    if (categoriesToCreate.length === 0 && (params as any).categories) {
      categoriesToCreate = (params as any).categories;
    }

    if (categoriesToCreate.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No categories provided for creation',
        categoryName: 'multiple_categories'
      });
      return errors;
    }

    // Validate each category in the array
    for (const category of categoriesToCreate) {
      // Validate required fields
      if (!category.name || !category.name.trim()) {
        errors.push({
          type: 'validation',
          message: 'Category name is required for all categories',
          categoryName: category.name || 'unnamed'
        });
        continue;
      }

      const categoryName = category.name.trim();

      // Validate category name length
      if (categoryName.length < 2) {
        errors.push({
          type: 'validation',
          message: 'Category name must be at least 2 characters long',
          categoryName
        });
      }

      if (categoryName.length > 100) {
        errors.push({
          type: 'validation',
          message: 'Category name must be less than 100 characters',
          categoryName
        });
      }

      // Validate account type
      if (!category.type) {
        errors.push({
          type: 'validation',
          message: 'Account type is required for all categories',
          categoryName
        });
      } else if (!this.isValidAccountType(category.type)) {
        errors.push({
          type: 'validation',
          message: `Invalid account type "${category.type}". Must be one of: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card`,
          categoryName
        });
      }

      // Check for duplicates
      const duplicate = this.findDuplicateCategory(
        categoryName,
        category.type,
        category.parentId || null
      );
      if (duplicate) {
        errors.push({
          type: 'validation',
          message: `Category "${categoryName}" already exists with the same type and parent`,
          categoryName
        });
      }

      // Validate parent category if specified
      if (category.parentName || category.parentId) {
        const parentErrors = await this.validateParentCategory({
          parentName: category.parentName,
          parentId: category.parentId
        });
        errors.push(...parentErrors);
      }
    }

    return errors;
  }

  /**
   * Validate create category operation
   */
  private async validateCreateCategory(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    // Validate required fields
    if (!params.categoryName || !params.categoryName.trim()) {
      errors.push({
        type: 'validation',
        message: 'Category name is required',
        categoryName: params.categoryName
      });
      return errors;
    }

    const categoryName = params.categoryName.trim();

    // Validate category name length
    if (categoryName.length < 2) {
      errors.push({
        type: 'validation',
        message: 'Category name must be at least 2 characters long',
        categoryName
      });
    }

    if (categoryName.length > 100) {
      errors.push({
        type: 'validation',
        message: 'Category name must be less than 100 characters',
        categoryName
      });
    }

    // Validate account type
    if (!params.type) {
      errors.push({
        type: 'validation',
        message: 'Account type is required',
        categoryName
      });
    } else if (!this.isValidAccountType(params.type)) {
      errors.push({
        type: 'validation',
        message: `Invalid account type: ${params.type}. Must be one of: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card`,
        categoryName
      });
    }

    // Check for duplicate category name within the same type and parent
    const duplicate = this.findDuplicateCategory(categoryName, params.type!, params.parentId);
    if (duplicate) {
      errors.push({
        type: 'validation',
        message: `A category with the name "${categoryName}" already exists in the ${params.type} type`,
        categoryName,
        details: {
          conflictingCategory: duplicate
        }
      });
    }

    // Validate parent category if specified
    if (params.parentId || params.parentName) {
      const parentValidation = await this.validateParentCategory(params);
      errors.push(...parentValidation);
    }

    return errors;
  }

  /**
   * Validate update category operation
   */
  private async validateUpdateCategory(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    // Find the category to update
    const category = this.findCategoryByIdOrName(params.categoryId, params.categoryName);
    if (!category) {
      errors.push({
        type: 'validation',
        message: `Category not found: ${params.categoryName || params.categoryId}`,
        categoryName: params.categoryName,
        categoryId: params.categoryId
      });
      return errors;
    }

    // Validate new name if provided
    if (params.newName) {
      const newName = params.newName.trim();
      
      if (newName.length < 2) {
        errors.push({
          type: 'validation',
          message: 'Category name must be at least 2 characters long',
          categoryName: newName
        });
      }

      if (newName.length > 100) {
        errors.push({
          type: 'validation',
          message: 'Category name must be less than 100 characters',
          categoryName: newName
        });
      }

      // Check for duplicate names (excluding the current category)
      const duplicateCategory = this.findDuplicateCategory(newName, category.type, category.parent_id, category.id);
      if (duplicateCategory) {
        errors.push({
          type: 'validation',
          message: `A category named "${newName}" already exists in the ${category.type} type`,
          categoryName: newName
        });
      }
    }

    // Validate new type if provided
    if (params.newType && !this.isValidAccountType(params.newType)) {
      errors.push({
        type: 'validation',
        message: `Invalid account type: ${params.newType}. Must be one of: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card`,
        categoryName: params.newName || category.name
      });
    }

    // Validate parent change if provided
    if (params.newParentId !== undefined || params.newParentName) {
      const parentValidation = await this.validateParentCategory({
        parentId: params.newParentId,
        parentName: params.newParentName,
        type: (params.newType || category.type) as "Asset" | "Liability" | "Equity" | "Revenue" | "COGS" | "Expense" | "Bank Account" | "Credit Card"
      });
      errors.push(...parentValidation);
    }

    return errors;
  }

  /**
   * Validate update multiple categories operation
   */
  private async validateUpdateMultipleCategories(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    const categoriesToUpdate = params.categoriesToUpdate || [];

    if (categoriesToUpdate.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No categories provided for update',
        categoryName: 'multiple_categories'
      });
      return errors;
    }

    // Validate each category in the array
    for (const category of categoriesToUpdate) {
      // Validate required fields
      if (!category.categoryName || !category.categoryName.trim()) {
        errors.push({
          type: 'validation',
          message: 'Category name is required for all categories',
          categoryName: category.categoryName || 'unnamed'
        });
        continue;
      }

      const categoryName = category.categoryName.trim();

      // Check if category exists
      const existingCategory = this.findExistingCategory(categoryName);
      if (!existingCategory) {
        errors.push({
          type: 'validation',
          message: `Category "${categoryName}" not found`,
          categoryName
        });
        continue;
      }

      // Validate new name if provided
      if (category.newName) {
        const newName = category.newName.trim();
        if (newName.length < 2) {
          errors.push({
            type: 'validation',
            message: 'New category name must be at least 2 characters long',
            categoryName
          });
        }

        if (newName.length > 100) {
          errors.push({
            type: 'validation',
            message: 'New category name must be less than 100 characters',
            categoryName
          });
        }

        // Check for name conflicts if name is being changed
        if (newName !== categoryName) {
          const duplicate = this.findDuplicateCategory(
            newName,
            existingCategory.type,
            existingCategory.parent_id
          );
          if (duplicate) {
            errors.push({
              type: 'validation',
              message: `Category "${newName}" already exists with the same type and parent`,
              categoryName
            });
          }
        }
      }

      // Validate new type if provided
      if (category.newType && !this.isValidAccountType(category.newType)) {
        errors.push({
          type: 'validation',
          message: `Invalid account type "${category.newType}". Must be one of: Asset, Liability, Equity, Revenue, COGS, Expense, Bank Account, Credit Card`,
          categoryName
        });
      }

      // Validate new parent category if specified
      if (category.newParentName || category.newParentId !== undefined) {
        const parentErrors = await this.validateParentCategory({
          parentName: category.newParentName,
          parentId: category.newParentId
        });
        errors.push(...parentErrors);
      }
    }

    return errors;
  }

  /**
   * Validate delete category operation
   */
  private async validateDeleteCategory(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];
    
    try {
      // Find the category to delete
      const categoryToDelete = this.findCategoryByIdOrName(params.categoryId, params.categoryName);
      
      if (!categoryToDelete) {
        errors.push({
          type: 'validation',
          message: `Category not found: ${params.categoryName || params.categoryId}`,
          categoryName: params.categoryName,
          categoryId: params.categoryId
        });
        return errors;
      }

      // Check for child categories
      const childCategories = this.context.existingCategories.filter(cat => cat.parent_id === categoryToDelete.id);
      
      // Check for transaction usage using context data
      const transactionsUsingCategory = this.context.transactions?.filter(t => t.selected_category_id === categoryToDelete.id) || [];
      const importedTransactionsUsingCategory = this.context.importedTransactions?.filter(t => t.selected_category_id === categoryToDelete.id) || [];
      
      const hasChildren = childCategories.length > 0;
      const hasTransactions = transactionsUsingCategory.length > 0 || importedTransactionsUsingCategory.length > 0;
      const totalTransactions = transactionsUsingCategory.length + importedTransactionsUsingCategory.length;

      if (hasChildren || hasTransactions) {
        // Build detailed guidance message
        let guidanceMessage = `I cannot delete "${categoryToDelete.name}" because:`;
        let suggestions: string[] = [];

        if (hasChildren) {
          guidanceMessage += `\n• It has ${childCategories.length} child categor${childCategories.length > 1 ? 'ies' : 'y'}: ${childCategories.map(c => c.name).join(', ')}`;
          suggestions.push(`First, move or delete the child categories. You can say: "Move ${childCategories.map(c => c.name).join(', ')} to a different parent" or "Delete the child categories ${childCategories.map(c => c.name).join(', ')}"`);
        }

        if (hasTransactions) {
          guidanceMessage += `\n• It's being used in ${totalTransactions} transaction${totalTransactions > 1 ? 's' : ''}`;
          if (transactionsUsingCategory.length > 0) {
            guidanceMessage += `\n  - Confirmed transactions: ${transactionsUsingCategory.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${transactionsUsingCategory.length > 3 ? ` and ${transactionsUsingCategory.length - 3} more` : ''}`;
          }
          if (importedTransactionsUsingCategory.length > 0) {
            guidanceMessage += `\n  - Pending transactions: ${importedTransactionsUsingCategory.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${importedTransactionsUsingCategory.length > 3 ? ` and ${importedTransactionsUsingCategory.length - 3} more` : ''}`;
          }
          suggestions.push(`First, reassign these transactions to a different category. You can say: "Reassign all transactions from ${categoryToDelete.name} to [new category name]"`);
        }

        guidanceMessage += `\n\nTo successfully delete "${categoryToDelete.name}", you need to:`;
        suggestions.forEach((suggestion, index) => {
          guidanceMessage += `\n${index + 1}. ${suggestion}`;
        });

        guidanceMessage += `\n\nWould you like me to help you with any of these steps?`;

        errors.push({
          type: 'validation',
          message: guidanceMessage,
          categoryName: categoryToDelete.name,
          categoryId: categoryToDelete.id,
          details: {
            childCategories: childCategories,
            transactions: transactionsUsingCategory,
            importedTransactions: importedTransactionsUsingCategory,
            suggestions: suggestions
          }
        });
      }

      return errors;
    } catch (error) {
      errors.push({
        type: 'validation',
        message: 'Failed to validate category deletion',
        categoryName: params.categoryName,
        categoryId: params.categoryId,
        details: error instanceof Error ? error.message : 'Unknown error'
      });
      return errors;
    }
  }

  /**
   * Validate move category operation
   */
  private async validateMoveCategory(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    // Find the category to move
    const category = this.findCategoryByIdOrName(params.categoryId, params.categoryName);
    if (!category) {
      errors.push({
        type: 'validation',
        message: `Category not found: ${params.categoryName || params.categoryId}`,
        categoryName: params.categoryName,
        categoryId: params.categoryId
      });
      return errors;
    }

    // Find the new parent category
    const newParent = this.findCategoryByIdOrName(params.newParentId || undefined, params.newParentName);
    if (params.newParentId || params.newParentName) {
      if (!newParent) {
        errors.push({
          type: 'validation',
          message: `Parent category not found: ${params.newParentName || params.newParentId}`,
          categoryName: category.name
        });
        return errors;
      }

      // Check for circular dependency
      const wouldCreateCircular = await this.wouldCreateCircularDependency(category.id, newParent.id);
      if (wouldCreateCircular) {
        let guidanceMessage = `Cannot move "${category.name}" under "${newParent.name}" because it would create a circular dependency.`;
        
        // Find the current hierarchy path
        const currentPath = this.getCategoryPath(category.id);
        const targetPath = this.getCategoryPath(newParent.id);
        
        guidanceMessage += `\n\nCurrent hierarchy:`;
        guidanceMessage += `\n• ${currentPath.join(' → ')}`;
        guidanceMessage += `\n\nTarget hierarchy would be:`;
        guidanceMessage += `\n• ${targetPath.join(' → ')} → ${category.name} → ...`;
        guidanceMessage += `\n\nThis creates a loop because "${category.name}" would become a parent of "${newParent.name}" while "${newParent.name}" would be a parent of "${category.name}".`;
        
        guidanceMessage += `\n\nTo resolve this, you can:`;
        guidanceMessage += `\n1. Move "${category.name}" to a different parent that's not in its current hierarchy`;
        guidanceMessage += `\n2. Move "${newParent.name}" to a different location first`;
        guidanceMessage += `\n3. Create a new parent category for "${category.name}"`;
        
        guidanceMessage += `\n\nWould you like me to help you find a suitable parent category?`;

        errors.push({
          type: 'validation',
          message: guidanceMessage,
          categoryName: category.name,
          categoryId: category.id,
          details: JSON.stringify({
            currentPath,
            targetPath,
            suggestions: [
              `Move "${category.name}" to a different parent`,
              `Move "${newParent.name}" to a different location first`,
              `Create a new parent category for "${category.name}"`
            ]
          })
        });
        return errors;
      }

      // Check if the new parent has a different type - this should be a WARNING that requires confirmation, not an error
      if (category.type !== newParent.type) {
        let guidanceMessage = `Warning: Moving "${category.name}" (${category.type}) under "${newParent.name}" (${newParent.type}) will change the category type.`;
        
        guidanceMessage += `\n\nThis move will:`;
        guidanceMessage += `\n• Change "${category.name}" from ${category.type} to ${newParent.type}`;
        guidanceMessage += `\n• Affect all child categories under "${category.name}"`;
        guidanceMessage += `\n• Potentially impact financial reporting`;
        
        guidanceMessage += `\n\nAre you sure you want to proceed with this type change?`;

        // This is a WARNING that requires confirmation, not a blocking error
        // We'll mark this as a special warning type that requires confirmation
        errors.push({
          type: 'validation',
          message: guidanceMessage,
          categoryName: category.name,
          categoryId: category.id,
          details: JSON.stringify({
            requiresConfirmation: true,
            currentType: category.type,
            newType: newParent.type,
            operation: 'move_category',
            confirmationMessage: guidanceMessage,
            warningType: 'type_mismatch',
            suggestions: [
              `Find a ${category.type} category to move under instead`,
              `Create a new ${category.type} parent category`,
              `Keep "${category.name}" at the current level`
            ]
          })
        });
        return errors;
      }
    }

    return errors;
  }

  /**
   * Validate merge categories operation
   */
  private async validateMergeCategories(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    // Find the source and target categories
    const sourceCategory = this.findCategoryByIdOrName(params.sourceCategoryId, params.sourceCategoryName);
    const targetCategory = this.findCategoryByIdOrName(params.targetCategoryId, params.targetCategoryName);

    if (!sourceCategory) {
      errors.push({
        type: 'validation',
        message: `Source category not found: ${params.sourceCategoryName || params.sourceCategoryId}`,
        categoryName: params.sourceCategoryName,
        categoryId: params.sourceCategoryId
      });
      return errors;
    }

    if (!targetCategory) {
      errors.push({
        type: 'validation',
        message: `Target category not found: ${params.targetCategoryName || params.targetCategoryId}`,
        categoryName: params.targetCategoryName,
        categoryId: params.targetCategoryId
      });
      return errors;
    }

    if (sourceCategory.id === targetCategory.id) {
      errors.push({
        type: 'validation',
        message: 'Cannot merge a category into itself',
        categoryName: sourceCategory.name,
        categoryId: sourceCategory.id
      });
      return errors;
    }

    // Check if source category has children
    const sourceChildren = this.context.existingCategories.filter(c => c.parent_id === sourceCategory.id);
    if (sourceChildren.length > 0) {
      errors.push({
        type: 'validation',
        message: `Cannot merge "${sourceCategory.name}" because it has ${sourceChildren.length} child categories. Please move or delete the children first.`,
        categoryName: sourceCategory.name,
        categoryId: sourceCategory.id,
        details: JSON.stringify({
          childCategories: sourceChildren.map(c => c.name)
        })
      });
    }

    return errors;
  }

  /**
   * Validate parent category
   */
  private async validateParentCategory(params: CategoryOperationParams): Promise<CategoryError[]> {
    const errors: CategoryError[] = [];

    if (params.parentId || params.parentName) {
      const parent = this.findCategoryByIdOrName(params.parentId || undefined, params.parentName);
      
      if (!parent) {
        errors.push({
          type: 'validation',
          message: `Parent category not found: ${params.parentName || params.parentId}`,
          categoryName: params.categoryName
        });
        return errors;
      }

      // Validate type compatibility
      if (params.type && parent.type !== params.type) {
        errors.push({
          type: 'validation',
          message: `Parent category "${parent.name}" (${parent.type}) must have the same type as the child category (${params.type})`,
          categoryName: params.categoryName
        });
      }
    }

    return errors;
  }

  /**
   * Check if moving a category would create a circular dependency
   */
  private async wouldCreateCircularDependency(categoryId: string, newParentId: string): Promise<boolean> {
    const visited = new Set<string>();
    
    const checkCircular = (currentId: string): boolean => {
      if (visited.has(currentId)) {
        return false; // Already checked this branch
      }
      
      visited.add(currentId);
      
      if (currentId === categoryId) {
        return true; // Found circular dependency
      }
      
      const currentCategory = this.context.existingCategories.find(cat => cat.id === currentId);
      if (!currentCategory || !currentCategory.parent_id) {
        return false; // No parent, no circular dependency
      }
      
      return checkCircular(currentCategory.parent_id);
    };
    
    return checkCircular(newParentId);
  }

  /**
   * Find category by ID or name
   */
  private findCategoryByIdOrName(categoryId?: string, categoryName?: string) {
    if (categoryId) {
      return this.context.existingCategories.find(cat => cat.id === categoryId);
    }
    if (categoryName) {
      return this.context.existingCategories.find(cat => 
        cat.name.toLowerCase() === categoryName.trim().toLowerCase()
      );
    }
    return undefined;
  }

  /**
   * Find existing category by name
   */
  private findExistingCategory(name: string) {
    return this.context.existingCategories.find(cat => 
      cat.name.toLowerCase() === name.toLowerCase()
    );
  }

  /**
   * Find duplicate category within the same type and parent
   */
  private findDuplicateCategory(
    name: string, 
    type: string, 
    parentId?: string | null, 
    excludeId?: string
  ) {
    return this.context.existingCategories.find(cat => 
      cat.name.toLowerCase() === name.toLowerCase() &&
      cat.type === type &&
      cat.parent_id === (parentId || null) &&
      (!excludeId || cat.id !== excludeId)
    );
  }

  /**
   * Validate account type
   */
  private isValidAccountType(type: string): boolean {
    const validTypes = ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense', 'Bank Account', 'Credit Card'] as const;
    return validTypes.includes(type as any);
  }

  /**
   * Get suggestions for resolving validation errors
   */
  getSuggestions(error: CategoryError): string[] {
    const suggestions: string[] = [];

    if (error.type === 'validation') {
      if (error.message.includes('already exists')) {
        suggestions.push('Try using a different name for the category');
        suggestions.push('Check if you meant to update an existing category instead');
      }
      
      if (error.message.includes('circular dependency')) {
        suggestions.push('Reorganize your category hierarchy to avoid circular references');
        suggestions.push('Consider creating a new parent category');
      }
      
      if (error.message.includes('Invalid account type')) {
        suggestions.push('Use one of the standard accounting types: Asset, Liability, Equity, Revenue, COGS, Expense');
        suggestions.push('For bank accounts, use "Bank Account" type');
        suggestions.push('For credit cards, use "Credit Card" type');
      }
      
      if (error.message.includes('has child categories')) {
        suggestions.push('Move child categories to a different parent first');
        suggestions.push('Delete child categories if they are no longer needed');
      }
    }

    return suggestions;
  }

  /**
   * Get the full path of a category in the hierarchy
   */
  private getCategoryPath(categoryId: string): string[] {
    const path: string[] = [];
    let currentId = categoryId;
    
    while (currentId) {
      const category = this.context.existingCategories.find(c => c.id === currentId);
      if (!category) break;
      
      path.unshift(category.name);
      currentId = category.parent_id || '';
    }
    
    return path;
  }
} 