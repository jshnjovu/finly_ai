import { supabase } from '@/lib/supabase';
import { 
  CategoryOperation, 
  CategoryOperationParams, 
  OperationResult,
  CategoryError 
} from './types';
import { CategoryValidator } from './category-validator';

export class CategoryExecutor {
  private companyId: string;

  constructor(companyId: string) {
    this.companyId = companyId;
  }

  /**
   * Execute a category operation
   */
  async executeOperation(operation: CategoryOperation, confirmed: boolean = false): Promise<OperationResult> {
    try {
      console.log('📁 CategoryExecutor - Executing operation:', operation.operation);
      
      // Get fresh data for validation
      const { data: categories, error: fetchError } = await supabase
        .from('chart_of_accounts')
        .select('id, name, type, parent_id')
        .eq('company_id', this.companyId);
      
      if (fetchError) {
        return {
          success: false,
          message: 'Failed to fetch categories for validation',
          errors: [{
            type: 'database',
            message: fetchError.message
          }]
        };
      }

      // For delete operations, also fetch transaction data for better guidance
      let transactions: any[] = [];
      let importedTransactions: any[] = [];
      
      if (operation.operation === 'delete_category' || operation.operation === 'delete_multiple_categories') {
        const [transactionsResult, importedResult] = await Promise.all([
          supabase
            .from('transactions')
            .select('id, description, date, selected_category_id')
            .eq('company_id', this.companyId),
          supabase
            .from('imported_transactions')
            .select('id, description, date, selected_category_id')
            .eq('company_id', this.companyId)
        ]);
        
        transactions = transactionsResult.data || [];
        importedTransactions = importedResult.data || [];
      }

      // Create validator with proper context
      const validator = new CategoryValidator({
        existingCategories: categories || [],
        operation,
        companyId: this.companyId,
        transactions,
        importedTransactions
      });
      
      // Validate the operation first
      const validation = await validator.validateOperation(operation);
      
      if (!validation.isValid) {
        return {
          success: false,
          message: 'Validation failed',
          errors: validation.errors
        };
      }

      // Check if confirmation is required (skip if already confirmed)
      if (validation.requiresConfirmation && !confirmed) {
        return {
          success: false,
          message: validation.confirmationMessage || 'Confirmation required',
          errors: [{
            type: 'validation',
            message: validation.confirmationMessage || 'Operation requires confirmation',
            details: JSON.stringify({
              requiresConfirmation: true,
              confirmationMessage: validation.confirmationMessage,
              operation: operation.operation,
              parameters: operation.params
            })
          }]
        };
      }

      // Execute the operation
      switch (operation.operation) {
        case 'create_category':
          return await this.createCategory(operation.params);
        case 'create_multiple_categories':
          return await this.createMultipleCategories(operation.params);
        case 'update_category':
          return await this.updateCategory(operation.params);
        case 'update_multiple_categories':
          return await this.updateMultipleCategories(operation.params);
        case 'delete_category':
          return await this.deleteCategory(operation.params);
        case 'delete_multiple_categories':
          return await this.deleteMultipleCategories(operation.params);
        case 'move_category':
          return await this.moveCategory(operation.params);
        case 'merge_categories':
          return await this.mergeCategories(operation.params);
        case 'list_categories':
          return await this.listCategories(operation.params);
        case 'reassign_transactions':
          return await this.reassignTransactions(operation.params);
        case 'download_categories':
          return await this.downloadCategories(operation.params);
        default:
          return {
            success: false,
            message: `Unknown operation: ${operation.operation}`,
            errors: [{
              type: 'execution',
              message: `Unknown operation: ${operation.operation}`
            }]
          };
      }
    } catch (error) {
      console.error('❌ CategoryExecutor - Error executing operation:', error);
      return {
        success: false,
        message: 'Failed to execute category operation',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Create a new category
   */
  private async createCategory(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Resolve parent ID from name if not provided
      let parentId = params.parentId || null;
      
      if (params.parentName && !parentId) {
        // Get existing categories to resolve parent ID
        const { data: existingCategories } = await supabase
          .from('chart_of_accounts')
          .select('id, name, type')
          .eq('company_id', this.companyId);
        
        const parent = existingCategories?.find(c => c.name.toLowerCase() === params.parentName!.toLowerCase());
        parentId = parent?.id || null;
      }

      const { data: category, error } = await supabase
        .from('chart_of_accounts')
        .insert([{
          name: params.categoryName!.trim(),
          type: params.type!,
          parent_id: parentId,
          company_id: this.companyId
        }])
        .select()
        .single();

      if (error) {
        return {
          success: false,
          message: 'Failed to create category',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Created category: ${category.name}`,
        data: {
          ...category,
          createdCategory: category,
          createdCategories: [category] // Add array format for UI refresh compatibility
        },
        operation: 'create_category',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to create category',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Create multiple categories
   */
  private async createMultipleCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Handle both 'categories' (from AI function call) and 'categoriesToCreate' (from types) for backward compatibility
      let categoriesToCreate = params.categoriesToCreate || [];
      
      // If categoriesToCreate is empty, try to get from 'categories' parameter (AI function call format)
      if (categoriesToCreate.length === 0 && (params as any).categories) {
        categoriesToCreate = (params as any).categories;
      }
      
      if (categoriesToCreate.length === 0) {
        return {
          success: false,
          message: 'No categories to create',
          errors: [{
            type: 'validation',
            message: 'No categories provided for creation'
          }]
        };
      }

      // Get existing categories to resolve parent IDs
      const { data: existingCategories } = await supabase
        .from('chart_of_accounts')
        .select('id, name, type')
        .eq('company_id', this.companyId);

      // Prepare categories for insertion with resolved parent IDs
      const preparedCategories = [];
      for (const category of categoriesToCreate) {
        let parentId = category.parentId || null;
        
        // Resolve parent ID from name if not provided
        if (category.parentName && !parentId) {
          const parent = existingCategories?.find(c => c.name.toLowerCase() === category.parentName!.toLowerCase());
          parentId = parent?.id || null;
        }

        preparedCategories.push({
          name: category.name.trim(),
          type: category.type,
          parent_id: parentId,
          company_id: this.companyId
        });
      }

      const { data: createdCategories, error } = await supabase
        .from('chart_of_accounts')
        .insert(preparedCategories)
        .select();

      if (error) {
        return {
          success: false,
          message: 'Failed to create multiple categories',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Created ${createdCategories.length} categories: ${createdCategories.map(c => c.name).join(', ')}`,
        data: createdCategories,
        operation: 'create_multiple_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to create multiple categories',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Update multiple categories
   */
  private async updateMultipleCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      const categoriesToUpdate = params.categoriesToUpdate || [];

      if (categoriesToUpdate.length === 0) {
        return {
          success: false,
          message: 'No categories specified for update',
          errors: [{
            type: 'validation',
            message: 'No categories provided for update'
          }]
        };
      }

      const updatedCategories = [];
      const errors: any[] = [];

      for (const category of categoriesToUpdate) {
        try {
          // Find the category to update
          let categoryId = category.categoryId;
          if (!categoryId && category.categoryName) {
            const { data: existingCategory } = await supabase
              .from('chart_of_accounts')
              .select('id, name, type, parent_id')
              .eq('company_id', this.companyId)
              .ilike('name', category.categoryName.trim())
              .single();
            
            if (!existingCategory) {
              errors.push({
                type: 'validation',
                message: `Category "${category.categoryName}" not found`
              });
              continue;
            }
            categoryId = existingCategory.id;
          }

          if (!categoryId) {
            errors.push({
              type: 'validation',
              message: `Category ID is required for update`
            });
            continue;
          }

          // Build update data
          const updateData: any = {};
          
                     if (category.newName) {
             updateData.name = category.newName.trim();
           }
          
          if (category.newType) {
            updateData.type = category.newType;
          }

          // Handle parent update
          if (category.newParentName || category.newParentId !== undefined) {
            let newParentId = category.newParentId;
            
            if (category.newParentName && newParentId === undefined) {
              // Find parent by name
              const { data: parent } = await supabase
                .from('chart_of_accounts')
                .select('id')
                .eq('company_id', this.companyId)
                .ilike('name', category.newParentName.trim())
                .single();
              
              newParentId = parent?.id || null;
            }
            
            updateData.parent_id = newParentId;
          }

          // Update the category
          const { data: updatedCategory, error } = await supabase
            .from('chart_of_accounts')
            .update(updateData)
            .eq('id', categoryId)
            .eq('company_id', this.companyId)
            .select()
            .single();

          if (error) {
            errors.push({
              type: 'database',
              message: `Failed to update category "${category.categoryName}": ${error.message}`
            });
          } else {
            updatedCategories.push(updatedCategory);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Error updating category "${category.categoryName}": ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      if (updatedCategories.length === 0) {
        return {
          success: false,
          message: 'No categories were updated',
          errors
        };
      }

      const successMessage = updatedCategories.length === 1 
        ? `Updated category "${updatedCategories[0].name}"`
        : `Updated ${updatedCategories.length} categories: ${updatedCategories.map(c => c.name).join(', ')}`;

      return {
        success: true,
        message: successMessage,
        data: {
          updatedCategories,
          errors: errors.length > 0 ? errors : undefined
        },
        operation: 'update_multiple_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to update multiple categories',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Delete multiple categories
   */
  private async deleteMultipleCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      const categoryNames = params.categoryNames || [];
      const categoryIds = params.categoryIds || [];

      if (categoryNames.length === 0 && categoryIds.length === 0) {
        return {
          success: false,
          message: 'No categories specified for deletion',
          errors: [{
            type: 'validation' as const,
            message: 'No categories provided for deletion'
          }]
        };
      }

      const deletedCategories = [];
      const errors: any[] = [];

      // Delete by names if provided
      for (const categoryName of categoryNames) {
        try {
          // Find the category by name
          const { data: category } = await supabase
            .from('chart_of_accounts')
            .select('id, name, type, parent_id')
            .eq('company_id', this.companyId)
            .ilike('name', categoryName.trim())
            .single();

          if (!category) {
                      errors.push({
            type: 'validation' as const,
            message: `Category "${categoryName}" not found`
          });
            continue;
          }

          // Check if category has children
          const { data: children } = await supabase
            .from('chart_of_accounts')
            .select('id, name')
            .eq('company_id', this.companyId)
            .eq('parent_id', category.id);

          if (children && children.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${categoryName}" because it has ${children.length} child categories. Please delete or move the children first.`
            });
            continue;
          }

          // Check if category is used in transactions
          const { data: transactions } = await supabase
            .from('transactions')
            .select('id, description')
            .eq('selected_category_id', category.id)
            .limit(1);

          if (transactions && transactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${categoryName}" because it is used in transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Check if category is used in imported transactions
          const { data: importedTransactions } = await supabase
            .from('imported_transactions')
            .select('id, description')
            .eq('selected_category_id', category.id)
            .limit(1);

          if (importedTransactions && importedTransactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${categoryName}" because it is used in imported transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Delete the category
          const { error: deleteError } = await supabase
            .from('chart_of_accounts')
            .delete()
            .eq('id', category.id);

          if (deleteError) {
            errors.push({
              type: 'database',
              message: `Failed to delete category "${categoryName}": ${deleteError.message}`
            });
          } else {
            deletedCategories.push(category);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Error deleting category "${categoryName}": ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      // Delete by IDs if provided
      for (const categoryId of categoryIds) {
        try {
          // Find the category by ID
          const { data: category } = await supabase
            .from('chart_of_accounts')
            .select('id, name, type, parent_id')
            .eq('company_id', this.companyId)
            .eq('id', categoryId)
            .single();

          if (!category) {
            errors.push({
              type: 'validation',
              message: `Category with ID "${categoryId}" not found`
            });
            continue;
          }

          // Check if category has children
          const { data: children } = await supabase
            .from('chart_of_accounts')
            .select('id, name')
            .eq('company_id', this.companyId)
            .eq('parent_id', category.id);

          if (children && children.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${category.name}" because it has ${children.length} child categories. Please delete or move the children first.`
            });
            continue;
          }

          // Check if category is used in transactions
          const { data: transactions } = await supabase
            .from('transactions')
            .select('id, description')
            .eq('selected_category_id', category.id)
            .limit(1);

          if (transactions && transactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${category.name}" because it is used in transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Check if category is used in imported transactions
          const { data: importedTransactions } = await supabase
            .from('imported_transactions')
            .select('id, description')
            .eq('selected_category_id', category.id)
            .limit(1);

          if (importedTransactions && importedTransactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete category "${category.name}" because it is used in imported transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Delete the category
          const { error: deleteError } = await supabase
            .from('chart_of_accounts')
            .delete()
            .eq('id', category.id);

          if (deleteError) {
            errors.push({
              type: 'database',
              message: `Failed to delete category "${category.name}": ${deleteError.message}`
            });
          } else {
            deletedCategories.push(category);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Error deleting category with ID "${categoryId}": ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      if (deletedCategories.length === 0) {
        return {
          success: false,
          message: 'No categories were deleted',
          errors
        };
      }

      const successMessage = deletedCategories.length === 1 
        ? `Deleted category "${deletedCategories[0].name}"`
        : `Deleted ${deletedCategories.length} categories: ${deletedCategories.map(c => c.name).join(', ')}`;

      return {
        success: true,
        message: successMessage,
        data: {
          deletedCategories,
          errors: errors.length > 0 ? errors : undefined
        },
        operation: 'delete_multiple_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to delete multiple categories',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Update an existing category
   */
  private async updateCategory(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Find the category to update
      let categoryId = params.categoryId;
      if (!categoryId && params.categoryName) {
        const { data: category } = await supabase
          .from('chart_of_accounts')
          .select('id, name, type, parent_id')
          .eq('company_id', this.companyId)
          .ilike('name', params.categoryName.trim())
          .single();
        
        if (!category) {
          return {
            success: false,
            message: `Category "${params.categoryName}" not found`,
            errors: [{
              type: 'validation',
              message: `Category not found: ${params.categoryName}`
            }]
          };
        }
        categoryId = category.id;
      }

      if (!categoryId) {
        return {
          success: false,
          message: 'Category ID or name is required for update',
          errors: [{
            type: 'validation',
            message: 'Category ID or name is required for update'
          }]
        };
      }

      // Build update data
      const updateData: any = {};
      
      if (params.newName) {
        updateData.name = params.newName.trim();
      }
      
      if (params.newType) {
        updateData.type = params.newType;
      }

      // Handle parent update
      if (params.newParentName || params.newParentId !== undefined) {
        let newParentId = params.newParentId;
        
        if (params.newParentName && newParentId === undefined) {
          // Find parent by name
          const { data: parent } = await supabase
            .from('chart_of_accounts')
            .select('id')
            .eq('company_id', this.companyId)
            .ilike('name', params.newParentName.trim())
            .single();
          
          newParentId = parent?.id || null;
        }
        
        updateData.parent_id = newParentId;
      }

      // Update the category
      const { data: updatedCategory, error } = await supabase
        .from('chart_of_accounts')
        .update(updateData)
        .eq('id', categoryId)
        .eq('company_id', this.companyId)
        .select()
        .single();

      if (error) {
        return {
          success: false,
          message: 'Failed to update category',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Updated category: ${updatedCategory.name}`,
        data: {
          ...updatedCategory,
          updatedCategory: updatedCategory,
          updatedCategories: [updatedCategory] // Add array format for UI refresh compatibility
        },
        operation: 'update_category',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to update category',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Delete a category
   */
  private async deleteCategory(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Find the category to delete
      let query = supabase
        .from('chart_of_accounts')
        .select('*')
        .eq('company_id', this.companyId);
      
      if (params.categoryId) {
        query = query.eq('id', params.categoryId);
      } else if (params.categoryName) {
        query = query.ilike('name', params.categoryName);
      }
      
      const { data: existingCategory, error: findError } = await query.single();

      if (findError || !existingCategory) {
        return {
          success: false,
          message: 'Category not found',
          errors: [{
            type: 'validation',
            message: `Category not found: ${params.categoryName || params.categoryId}`
          }]
        };
      }

      // Check if category is used in transactions
      const { data: transactions, error: txError } = await supabase
        .from('transactions')
        .select('id')
        .eq('selected_category_id', existingCategory.id)
        .eq('company_id', this.companyId)
        .limit(1);

      if (txError) {
        return {
          success: false,
          message: 'Failed to check transaction usage',
          errors: [{
            type: 'database',
            message: txError.message
          }]
        };
      }

      if (transactions && transactions.length > 0) {
        return {
          success: false,
          message: 'Cannot delete category with existing transactions',
          errors: [{
            type: 'validation',
            message: `Category "${existingCategory.name}" is used in transactions and cannot be deleted. Please reassign or delete the transactions first.`
          }]
        };
      }

      // Check if category is used in imported transactions
      const { data: importedTransactions, error: importedTxError } = await supabase
        .from('imported_transactions')
        .select('id')
        .eq('selected_category_id', existingCategory.id)
        .eq('company_id', this.companyId)
        .limit(1);

      if (importedTxError) {
        return {
          success: false,
          message: 'Failed to check imported transaction usage',
          errors: [{
            type: 'database',
            message: importedTxError.message
          }]
        };
      }

      if (importedTransactions && importedTransactions.length > 0) {
        return {
          success: false,
          message: 'Cannot delete category with existing imported transactions',
          errors: [{
            type: 'validation',
            message: `Category "${existingCategory.name}" is used in imported transactions and cannot be deleted. Please reassign or delete the transactions first.`
          }]
        };
      }

      // Delete the category (validation has already been done by the validator)
      const { error } = await supabase
        .from('chart_of_accounts')
        .delete()
        .eq('id', existingCategory.id)
        .eq('company_id', this.companyId);

      if (error) {
        return {
          success: false,
          message: 'Failed to delete category',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Deleted category: ${existingCategory.name}`,
        data: { 
          deletedCategory: existingCategory,
          deletedCategories: [existingCategory] // Add array format for UI refresh compatibility
        },
        operation: 'delete_category',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to delete category',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Move a category to a different parent
   */
  private async moveCategory(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Find the category to move
      let categoryId = params.categoryId;
      if (!categoryId && params.categoryName) {
        const { data: category } = await supabase
          .from('chart_of_accounts')
          .select('id, name, type, parent_id')
          .eq('company_id', this.companyId)
          .ilike('name', params.categoryName.trim())
          .single();
        
        if (!category) {
          return {
            success: false,
            message: `Category "${params.categoryName}" not found`,
            errors: [{
              type: 'validation',
              message: `Category not found: ${params.categoryName}`
            }]
          };
        }
        categoryId = category.id;
      }

      if (!categoryId) {
        return {
          success: false,
          message: 'Category ID or name is required for move operation',
          errors: [{
            type: 'validation',
            message: 'Category ID or name is required for move operation'
          }]
        };
      }

      // Find the new parent category
      let newParentId = params.newParentId;
      let newParentType = null;
      if (params.newParentName && newParentId === undefined) {
        const { data: parent } = await supabase
          .from('chart_of_accounts')
          .select('id, name, type')
          .eq('company_id', this.companyId)
          .ilike('name', params.newParentName.trim())
          .single();
        
        if (!parent) {
          return {
            success: false,
            message: `Parent category "${params.newParentName}" not found`,
            errors: [{
              type: 'validation',
              message: `Parent category not found: ${params.newParentName}`
            }]
          };
        }
        newParentId = parent.id;
        newParentType = parent.type;
      }

      // Get the current category to check for type changes
      const { data: currentCategory } = await supabase
        .from('chart_of_accounts')
        .select('id, name, type, parent_id')
        .eq('id', categoryId)
        .eq('company_id', this.companyId)
        .single();

      // Prepare update data
      const updateData: any = { parent_id: newParentId };
      
      // If moving under a parent with a different type, update the category type too
      if (newParentType && currentCategory && currentCategory.type !== newParentType) {
        updateData.type = newParentType;
      }

      // Update the category's parent (and potentially type)
      const { data: movedCategory, error } = await supabase
        .from('chart_of_accounts')
        .update(updateData)
        .eq('id', categoryId)
        .eq('company_id', this.companyId)
        .select()
        .single();

      if (error) {
        return {
          success: false,
          message: 'Failed to move category',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      const parentName = params.newParentName || 'root level';
      let successMessage = `Moved category "${movedCategory.name}" to ${parentName}`;
      
      // Add note about type change if it occurred
      if (newParentType && currentCategory && currentCategory.type !== newParentType) {
        successMessage += ` and changed type from ${currentCategory.type} to ${newParentType}`;
      }
      
      return {
        success: true,
        message: successMessage,
        data: {
          ...movedCategory,
          movedCategory: movedCategory,
          updatedCategories: [movedCategory], // Add array format for UI refresh compatibility (move is essentially an update)
          typeChanged: newParentType && currentCategory && currentCategory.type !== newParentType,
          oldType: currentCategory?.type,
          newType: movedCategory.type
        },
        operation: 'move_category',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to move category',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Merge categories
   */
  private async mergeCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Find the source category
      const { data: fromCategory } = await supabase
        .from('chart_of_accounts')
        .select('id, name, type, parent_id')
        .eq('company_id', this.companyId)
        .ilike('name', params.sourceCategoryName?.trim() || '')
        .single();

      if (!fromCategory) {
        return {
          success: false,
          message: `Source category "${params.sourceCategoryName}" not found`,
          errors: [{
            type: 'validation',
            message: `Source category not found: ${params.sourceCategoryName}`
          }]
        };
      }

      // Find the target category
      const { data: toCategory } = await supabase
        .from('chart_of_accounts')
        .select('id, name, type, parent_id')
        .eq('company_id', this.companyId)
        .ilike('name', params.targetCategoryName?.trim() || '')
        .single();

      if (!toCategory) {
        return {
          success: false,
          message: `Target category "${params.targetCategoryName}" not found`,
          errors: [{
            type: 'validation',
            message: `Target category not found: ${params.targetCategoryName}`
          }]
        };
      }

      if (fromCategory.id === toCategory.id) {
        return {
          success: false,
          message: 'Cannot merge a category into itself',
          errors: [{
            type: 'validation',
            message: 'Source and target categories are the same'
          }]
        };
      }

      // Update confirmed transactions
      const { data: updatedTransactions, error: transactionError } = await supabase
        .from('transactions')
        .update({ selected_category_id: toCategory.id })
        .eq('selected_category_id', fromCategory.id)
        .eq('company_id', this.companyId)
        .select();

      if (transactionError) {
        return {
          success: false,
          message: 'Failed to update transactions',
          errors: [{
            type: 'database',
            message: transactionError.message
          }]
        };
      }

      // Update imported transactions
      let updatedImportedTransactions: any[] = [];
      const { data: imported, error: importedError } = await supabase
        .from('imported_transactions')
        .update({ selected_category_id: toCategory.id })
        .eq('selected_category_id', fromCategory.id)
        .eq('company_id', this.companyId)
        .select();

      if (importedError) {
        return {
          success: false,
          message: 'Failed to update imported transactions',
          errors: [{
            type: 'database',
            message: importedError.message
          }]
        };
      }
      updatedImportedTransactions = imported || [];

      // Delete the source category
      const { error: deleteError } = await supabase
        .from('chart_of_accounts')
        .delete()
        .eq('id', fromCategory.id)
        .eq('company_id', this.companyId);

      if (deleteError) {
        return {
          success: false,
          message: 'Failed to delete source category',
          errors: [{
            type: 'database',
            message: deleteError.message
          }]
        };
      }

      const totalMoved = (updatedTransactions?.length || 0) + updatedImportedTransactions.length;

      return {
        success: true,
        message: `Successfully merged "${fromCategory.name}" into "${toCategory.name}". Moved ${totalMoved} transactions and deleted the source category.`,
        data: {
          fromCategory,
          toCategory,
          movedTransactions: updatedTransactions?.length || 0,
          movedImportedTransactions: updatedImportedTransactions.length,
          deletedCategory: fromCategory,
          mergedCategories: [fromCategory, toCategory] // Add array format for UI refresh compatibility
        },
        operation: 'merge_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to merge categories',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * List categories with optional filtering
   */
  private async listCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      let query = supabase
        .from('chart_of_accounts')
        .select('*')
        .eq('company_id', this.companyId)
        .order('name');

      // Apply type filter if specified
      if (params.filterType) {
        query = query.eq('type', params.filterType);
      }

      // Apply search term filter if specified
      let isMultipleNameSearch = false;
      let searchTerms: string[] = [];
      
      if (params.searchTerm) {
        // Check if search term contains comma-separated names
        if (params.searchTerm.includes(',')) {
          isMultipleNameSearch = true;
          searchTerms = params.searchTerm.split(',').map(term => term.trim()).filter(term => term.length > 0);
          
          // Search for case-insensitive matches with the specified names
          if (searchTerms.length > 0) {
            const orConditions = searchTerms.map(term => `name.ilike.${term}`).join(',');
            query = query.or(orConditions);
          }
        } else {
          // Single search term - use existing partial matching logic
          query = query.ilike('name', `%${params.searchTerm.trim()}%`);
        }
      }

      const { data: categories, error } = await query;

      if (error) {
        return {
          success: false,
          message: 'Failed to fetch categories',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      // Generate natural, conversational response based on the filter context
      let message = '';
      const categoryCount = categories?.length || 0;
      
      if (params.searchTerm) {
        if (isMultipleNameSearch) {
          // Multiple name search
          if (categoryCount === 0) {
            message = `I couldn't find any categories with the names: ${searchTerms.join(', ')}. Would you like me to create these categories for you?`;
          } else {
            const foundNames = categories.map(c => c.name);
            const notFoundNames = searchTerms.filter(term => 
              !foundNames.some(name => name.toLowerCase() === term.toLowerCase())
            );
            
            if (categoryCount === searchTerms.length) {
              // Found all requested categories
              const categoryDetails = categories.map(c => `"${c.name}" (${c.type})`).join(', ');
              message = `Found all ${categoryCount} requested categories: ${categoryDetails}`;
            } else {
              // Found some but not all
              const foundDetails = categories.map(c => `"${c.name}" (${c.type})`).join(', ');
              message = `Found ${categoryCount} of ${searchTerms.length} requested categories: ${foundDetails}`;
              if (notFoundNames.length > 0) {
                message += `. Missing: ${notFoundNames.join(', ')}. Would you like me to create the missing categories?`;
              }
            }
          }
        } else {
          // Single search term
          if (categoryCount === 0) {
            message = `No categories found matching "${params.searchTerm}".`;
          } else if (categoryCount === 1) {
            const category = categories[0];
            message = `Found 1 category matching "${params.searchTerm}": "${category.name}" (${category.type})`;
          } else {
            const categoryNames = categories.map(c => `"${c.name}" (${c.type})`).join(', ');
            message = `Found ${categoryCount} categories matching "${params.searchTerm}": ${categoryNames}`;
          }
        }
      } else if (params.filterType) {
        // Filter by type
        if (categoryCount === 0) {
          message = `You don't have any ${params.filterType} categories yet.`;
        } else if (categoryCount === 1) {
          const category = categories[0];
          message = `You have 1 ${params.filterType} category: "${category.name}"`;
        } else {
          const categoryNames = categories.map(c => `"${c.name}"`).join(', ');
          message = `You have ${categoryCount} ${params.filterType} categories: ${categoryNames}`;
        }
      } else {
        // List all categories
        if (categoryCount === 0) {
          message = "You don't have any categories yet.";
        } else if (categoryCount === 1) {
          const category = categories[0];
          message = `You have 1 category: "${category.name}"`;
        } else {
          message = `You have ${categoryCount} categories in total.`;
        }
      }

      return {
        success: true,
        message: message,
        data: categories || [],
        operation: 'list_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to fetch categories',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Reassign transactions from one category to another
   */
  private async reassignTransactions(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      // Find the source category
      const { data: fromCategory } = await supabase
        .from('chart_of_accounts')
        .select('id, name')
        .eq('company_id', this.companyId)
        .ilike('name', params.fromCategoryName?.trim() || '')
        .single();

      if (!fromCategory) {
        return {
          success: false,
          message: `Source category "${params.fromCategoryName}" not found`,
          errors: [{
            type: 'validation',
            message: `Source category not found: ${params.fromCategoryName}`
          }]
        };
      }

      // Find the target category
      const { data: toCategory } = await supabase
        .from('chart_of_accounts')
        .select('id, name')
        .eq('company_id', this.companyId)
        .ilike('name', params.toCategoryName?.trim() || '')
        .single();

      if (!toCategory) {
        return {
          success: false,
          message: `Target category "${params.toCategoryName}" not found`,
          errors: [{
            type: 'validation',
            message: `Target category not found: ${params.toCategoryName}`
          }]
        };
      }

      if (fromCategory.id === toCategory.id) {
        return {
          success: false,
          message: 'Cannot reassign transactions to the same category',
          errors: [{
            type: 'validation',
            message: 'Source and target categories are the same'
          }]
        };
      }

      // Update confirmed transactions
      const { data: updatedTransactions, error: transactionError } = await supabase
        .from('transactions')
        .update({ selected_category_id: toCategory.id })
        .eq('selected_category_id', fromCategory.id)
        .eq('company_id', this.companyId)
        .select();

      if (transactionError) {
        return {
          success: false,
          message: 'Failed to update transactions',
          errors: [{
            type: 'database',
            message: transactionError.message
          }]
        };
      }

      // Update imported transactions if requested
      let updatedImportedTransactions: any[] = [];
      if (params.includeImported !== false) {
        const { data: imported, error: importedError } = await supabase
          .from('imported_transactions')
          .update({ selected_category_id: toCategory.id })
          .eq('selected_category_id', fromCategory.id)
          .eq('company_id', this.companyId)
          .select();

        if (importedError) {
          return {
            success: false,
            message: 'Failed to update imported transactions',
            errors: [{
              type: 'database',
              message: importedError.message
            }]
          };
        }
        updatedImportedTransactions = imported || [];
      }

      const totalMoved = (updatedTransactions?.length || 0) + updatedImportedTransactions.length;

      return {
        success: true,
        message: `Reassigned ${totalMoved} transactions from "${fromCategory.name}" to "${toCategory.name}"`,
        data: {
          fromCategory,
          toCategory,
          movedTransactions: updatedTransactions?.length || 0,
          movedImportedTransactions: updatedImportedTransactions.length
        },
        operation: 'reassign_transactions',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to reassign transactions',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Download categories as CSV or Excel file
   */
  private async downloadCategories(params: CategoryOperationParams): Promise<OperationResult> {
    try {
      const format = params.downloadFormat || 'csv';
      const includeHierarchy = params.includeHierarchy || false;
      const filterByType = params.filterByType || '';

      // Build query
      let query = supabase
        .from('chart_of_accounts')
        .select('*')
        .eq('company_id', this.companyId);

      // Apply type filter if provided
      if (filterByType) {
        query = query.eq('type', filterByType);
      }

      // Execute query with ordering
      const { data: categories, error } = await query
        .order('parent_id', { ascending: true, nullsFirst: true })
        .order('type', { ascending: true })
        .order('name', { ascending: true });

      if (error) {
        return {
          success: false,
          message: 'Failed to fetch categories for download',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      if (!categories || categories.length === 0) {
        return {
          success: false,
          message: 'No categories found to download',
          errors: [{
            type: 'validation',
            message: 'No categories found to download'
          }]
        };
      }

      // Prepare data for export
      const exportData = categories.map((category) => {
        const baseData = {
          Name: category.name,
          Type: category.type,
          ID: category.id,
          Created: category.created_at ? new Date(category.created_at).toISOString().split('T')[0] : '',
          Updated: category.updated_at ? new Date(category.updated_at).toISOString().split('T')[0] : ''
        };

        if (includeHierarchy) {
          // Find parent category name
          const parentCategory = categories.find(cat => cat.id === category.parent_id);
          return {
            ...baseData,
            Parent: parentCategory ? parentCategory.name : '',
            Parent_ID: category.parent_id || ''
          };
        }

        return baseData;
      });

      const filename = `categories_export_${new Date().toISOString().split('T')[0]}.${format}`;

      return {
        success: true,
        message: `Prepared ${categories.length} categories for download`,
        data: {
          categories: categories, // Return raw category data for frontend processing
          exportData: exportData, // Also include processed data for reference
          filename,
          format,
          includeHierarchy,
          filterByType,
          downloadUrl: `/api/category/download?format=${format}${includeHierarchy ? '&includeHierarchy=true' : ''}${filterByType ? `&filterByType=${encodeURIComponent(filterByType)}` : ''}`
        },
        operation: 'download_categories',
        entityType: 'category'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to prepare categories for download',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }
} 