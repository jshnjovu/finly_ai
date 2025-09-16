import { supabase } from '@/lib/supabase';
import { 
  PayeeOperation, 
  PayeeOperationParams, 
  OperationResult,
  PayeeError 
} from './types';
import { PayeeValidator } from './payee-validator';

export class PayeeExecutor {
  private companyId: string;

  constructor(companyId: string) {
    this.companyId = companyId;
  }

  /**
   * Execute a payee operation
   */
  async executeOperation(operation: PayeeOperation, confirmed: boolean = false): Promise<OperationResult> {
    try {
      // Get fresh data for validation
      const { data: payees, error: fetchError } = await supabase
        .from('payees')
        .select('id, name')
        .eq('company_id', this.companyId);

      if (fetchError) {
        return {
          success: false,
          message: 'Failed to fetch payees for validation',
          errors: [{
            type: 'database',
            message: fetchError.message
          }]
        };
      }

      // For delete and merge operations, also fetch transaction data for better guidance
      let transactions: any[] = [];
      let importedTransactions: any[] = [];
      
      if (operation.operation === 'delete_payee' || operation.operation === 'merge_payees') {
        const [transactionsResult, importedResult] = await Promise.all([
          supabase
            .from('transactions')
            .select('id, description, date, payee_id')
            .eq('company_id', this.companyId),
          supabase
            .from('imported_transactions')
            .select('id, description, date, payee_id')
            .eq('company_id', this.companyId)
        ]);
        
        transactions = transactionsResult.data || [];
        importedTransactions = importedResult.data || [];
      }

      // Validate the operation
      const validator = new PayeeValidator({
        existingPayees: payees || [],
        operation,
        companyId: this.companyId,
        transactions,
        importedTransactions
      });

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
        case 'create_payee':
          return await this.createPayee(operation.params);
        case 'create_multiple_payees':
          return await this.createMultiplePayees(operation.params);
        case 'update_payee':
          return await this.updatePayee(operation.params);
        case 'update_multiple_payees':
          return await this.updateMultiplePayees(operation.params);
        case 'delete_payee':
          return await this.deletePayee(operation.params);
        case 'delete_multiple_payees':
          return await this.deleteMultiplePayees(operation.params);
        case 'merge_payees':
          return await this.mergePayees(operation.params);
        case 'list_payees':
          return await this.listPayees(operation.params);
        case 'reassign_payee_transactions':
          return await this.reassignPayeeTransactions(operation.params);
        case 'download_payees':
          return await this.downloadPayees(operation.params);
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
      return {
        success: false,
        message: 'Failed to execute payee operation',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Create a new payee
   */
  private async createPayee(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      const { data: payee, error } = await supabase
        .from('payees')
        .insert([{
          name: params.payeeName!.trim(),
          company_id: this.companyId
        }])
        .select()
        .single();

      if (error) {
        return {
          success: false,
          message: 'Failed to create payee',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Created payee: ${payee.name}`,
        data: {
          ...payee,
          createdPayee: payee,
          createdPayees: [payee] // Add array format for UI refresh compatibility
        },
        operation: 'create_payee',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to create payee',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Create multiple new payees
   */
  private async createMultiplePayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      const payeeNames = params.payeeNames || [];
      if (payeeNames.length === 0) {
        return {
          success: false,
          message: 'No payee names provided for multiple creation',
          errors: [{
            type: 'validation',
            message: 'No payee names provided for multiple creation'
          }]
        };
      }

      const payeesToInsert = payeeNames.map(name => ({
        name: name.trim(),
        company_id: this.companyId
      }));

      const { data: createdPayees, error } = await supabase
        .from('payees')
        .insert(payeesToInsert)
        .select();

      if (error) {
        return {
          success: false,
          message: 'Failed to create multiple payees',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Created ${createdPayees.length} payees`,
        data: {
          createdPayees: createdPayees, // Array format for UI refresh compatibility
          createdPayee: createdPayees[0] // Single item for backward compatibility
        },
        operation: 'create_multiple_payees',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to create multiple payees',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Update an existing payee
   */
  private async updatePayee(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      // Find the payee to update
      let query = supabase
        .from('payees')
        .select('*')
        .eq('company_id', this.companyId);
      
      if (params.payeeId) {
        query = query.eq('id', params.payeeId);
      } else if (params.payeeName) {
        query = query.ilike('name', params.payeeName);
      }
      
      const { data: existingPayee, error: findError } = await query.single();

      if (findError || !existingPayee) {
        return {
          success: false,
          message: 'Payee not found',
          errors: [{
            type: 'validation',
            message: `Payee not found: ${params.payeeName || params.payeeId}`
          }]
        };
      }

      // Update the payee
      const { data: updatedPayee, error } = await supabase
        .from('payees')
        .update({ name: params.newName!.trim() })
        .eq('id', existingPayee.id)
        .eq('company_id', this.companyId)
        .select()
        .single();

      if (error) {
        return {
          success: false,
          message: 'Failed to update payee',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Updated payee: ${updatedPayee.name}`,
        data: {
          ...updatedPayee,
          updatedPayee: updatedPayee,
          updatedPayees: [updatedPayee] // Add array format for UI refresh compatibility
        },
        operation: 'update_payee',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to update payee',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Update multiple existing payees
   */
  private async updateMultiplePayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      const payeesToUpdate = params.payeesToUpdate || [];
      if (payeesToUpdate.length === 0) {
        return {
          success: false,
          message: 'No payee updates provided for multiple update',
          errors: [{
            type: 'validation',
            message: 'No payee updates provided for multiple update'
          }]
        };
      }

      const updatedPayees: any[] = [];
      const errors: any[] = [];

      for (const update of payeesToUpdate) {
        try {
          // Find the payee to update
          let query = supabase
            .from('payees')
            .select('*')
            .eq('company_id', this.companyId);
          
          if (update.payeeId) {
            query = query.eq('id', update.payeeId);
          } else if (update.payeeName) {
            query = query.ilike('name', update.payeeName);
          }
          
          const { data: existingPayee, error: findError } = await query.single();

          if (findError || !existingPayee) {
            errors.push({
              type: 'validation',
              message: `Payee not found: ${update.payeeName || update.payeeId}`
            });
            continue;
          }

          // Update the payee
          const { data: updatedPayee, error } = await supabase
            .from('payees')
            .update({ name: update.newName!.trim() })
            .eq('id', existingPayee.id)
            .eq('company_id', this.companyId)
            .select()
            .single();

          if (error) {
            errors.push({
              type: 'database',
              message: `Failed to update payee ${update.payeeName}: ${error.message}`
            });
          } else {
            updatedPayees.push(updatedPayee);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Failed to update payee ${update.payeeName}: ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      if (updatedPayees.length === 0) {
        return {
          success: false,
          message: 'Failed to update any payees',
          errors
        };
      }

      return {
        success: true,
        message: `Updated ${updatedPayees.length} payees`,
        data: {
          updatedPayees: updatedPayees, // Array format for UI refresh compatibility
          updatedPayee: updatedPayees[0] // Single item for backward compatibility
        },
        operation: 'update_multiple_payees',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to update multiple payees',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Delete a payee
   */
  private async deletePayee(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      // Find the payee to delete
      let query = supabase
        .from('payees')
        .select('*')
        .eq('company_id', this.companyId);
      
      if (params.payeeId) {
        query = query.eq('id', params.payeeId);
      } else if (params.payeeName) {
        query = query.ilike('name', params.payeeName);
      }
      
      const { data: existingPayee, error: findError } = await query.single();

      if (findError || !existingPayee) {
        return {
          success: false,
          message: 'Payee not found',
          errors: [{
            type: 'validation',
            message: `Payee not found: ${params.payeeName || params.payeeId}`
          }]
        };
      }

      // Check if payee is used in transactions
      const { data: transactions, error: txError } = await supabase
        .from('transactions')
        .select('id')
        .eq('payee_id', existingPayee.id)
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
          message: 'Cannot delete payee with existing transactions',
          errors: [{
            type: 'validation',
            message: `Payee "${existingPayee.name}" is used in transactions and cannot be deleted. Please reassign or delete the transactions first.`
          }]
        };
      }

      // Check if payee is used in imported transactions
      const { data: importedTransactions, error: importedTxError } = await supabase
        .from('imported_transactions')
        .select('id')
        .eq('payee_id', existingPayee.id)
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
          message: 'Cannot delete payee with existing imported transactions',
          errors: [{
            type: 'validation',
            message: `Payee "${existingPayee.name}" is used in imported transactions and cannot be deleted. Please reassign or delete the transactions first.`
          }]
        };
      }

      // Delete the payee
      const { error } = await supabase
        .from('payees')
        .delete()
        .eq('id', existingPayee.id)
        .eq('company_id', this.companyId);

      if (error) {
        return {
          success: false,
          message: 'Failed to delete payee',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      return {
        success: true,
        message: `Deleted payee: ${existingPayee.name}`,
        data: {
          deletedPayee: existingPayee,
          deletedPayees: [existingPayee] // Add array format for UI refresh compatibility
        },
        operation: 'delete_payee',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to delete payee',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Delete multiple existing payees
   */
  private async deleteMultiplePayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      const payeeNames = params.payeeNames || [];
      const payeeIds = params.payeeIds || [];

      if (payeeNames.length === 0 && payeeIds.length === 0) {
        return {
          success: false,
          message: 'No payees specified for deletion',
          errors: [{
            type: 'validation',
            message: 'No payees provided for deletion'
          }]
        };
      }

      const deletedPayees: any[] = [];
      const errors: any[] = [];

      // Delete by names if provided
      for (const payeeName of payeeNames) {
        try {
          // Find the payee to delete
          const { data: existingPayee, error: findError } = await supabase
            .from('payees')
            .select('*')
            .eq('company_id', this.companyId)
            .ilike('name', payeeName.trim())
            .single();

          if (findError || !existingPayee) {
            errors.push({
              type: 'validation',
              message: `Payee not found: ${payeeName}`
            });
            continue;
          }

          // Check if payee is used in transactions
          const { data: transactions, error: txError } = await supabase
            .from('transactions')
            .select('id')
            .eq('payee_id', existingPayee.id)
            .eq('company_id', this.companyId)
            .limit(1);

          if (txError) {
            errors.push({
              type: 'database',
              message: `Failed to check transaction usage for ${payeeName}: ${txError.message}`
            });
            continue;
          }

          if (transactions && transactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete payee "${payeeName}" because it is used in transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Check if payee is used in imported transactions
          const { data: importedTransactions, error: importedTxError } = await supabase
            .from('imported_transactions')
            .select('id')
            .eq('payee_id', existingPayee.id)
            .eq('company_id', this.companyId)
            .limit(1);

          if (importedTxError) {
            errors.push({
              type: 'database',
              message: `Failed to check imported transaction usage for ${payeeName}: ${importedTxError.message}`
            });
            continue;
          }

          if (importedTransactions && importedTransactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete payee "${payeeName}" because it is used in imported transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Delete the payee
          const { error } = await supabase
            .from('payees')
            .delete()
            .eq('id', existingPayee.id)
            .eq('company_id', this.companyId);

          if (error) {
            errors.push({
              type: 'database',
              message: `Failed to delete payee ${payeeName}: ${error.message}`
            });
          } else {
            deletedPayees.push(existingPayee);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Failed to delete payee ${payeeName}: ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      // Delete by IDs if provided
      for (const payeeId of payeeIds) {
        try {
          // Find the payee to delete
          const { data: existingPayee, error: findError } = await supabase
            .from('payees')
            .select('*')
            .eq('company_id', this.companyId)
            .eq('id', payeeId)
            .single();

          if (findError || !existingPayee) {
            errors.push({
              type: 'validation',
              message: `Payee with ID "${payeeId}" not found`
            });
            continue;
          }

          // Check if payee is used in transactions
          const { data: transactions, error: txError } = await supabase
            .from('transactions')
            .select('id')
            .eq('payee_id', existingPayee.id)
            .eq('company_id', this.companyId)
            .limit(1);

          if (txError) {
            errors.push({
              type: 'database',
              message: `Failed to check transaction usage for ${existingPayee.name}: ${txError.message}`
            });
            continue;
          }

          if (transactions && transactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete payee "${existingPayee.name}" because it is used in transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Check if payee is used in imported transactions
          const { data: importedTransactions, error: importedTxError } = await supabase
            .from('imported_transactions')
            .select('id')
            .eq('payee_id', existingPayee.id)
            .eq('company_id', this.companyId)
            .limit(1);

          if (importedTxError) {
            errors.push({
              type: 'database',
              message: `Failed to check imported transaction usage for ${existingPayee.name}: ${importedTxError.message}`
            });
            continue;
          }

          if (importedTransactions && importedTransactions.length > 0) {
            errors.push({
              type: 'validation',
              message: `Cannot delete payee "${existingPayee.name}" because it is used in imported transactions. Please reassign the transactions first.`
            });
            continue;
          }

          // Delete the payee
          const { error } = await supabase
            .from('payees')
            .delete()
            .eq('id', existingPayee.id)
            .eq('company_id', this.companyId);

          if (error) {
            errors.push({
              type: 'database',
              message: `Failed to delete payee ${existingPayee.name}: ${error.message}`
            });
          } else {
            deletedPayees.push(existingPayee);
          }
        } catch (error) {
          errors.push({
            type: 'execution',
            message: `Failed to delete payee with ID "${payeeId}": ${error instanceof Error ? error.message : 'Unknown error'}`
          });
        }
      }

      if (deletedPayees.length === 0) {
        return {
          success: false,
          message: 'No payees were deleted',
          errors
        };
      }

      const successMessage = deletedPayees.length === 1 
        ? `Deleted payee "${deletedPayees[0].name}"`
        : `Deleted ${deletedPayees.length} payees: ${deletedPayees.map(p => p.name).join(', ')}`;

      return {
        success: true,
        message: successMessage,
        data: {
          deletedPayees: deletedPayees, // Array format for UI refresh compatibility
          deletedPayee: deletedPayees[0] // Single item for backward compatibility
        },
        operation: 'delete_multiple_payees',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to delete multiple payees',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Merge two payees
   */
  private async mergePayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      // Find source payee
      let sourcePayeeId = params.sourcePayeeId;
      if (!sourcePayeeId && params.sourcePayeeName) {
        const { data: sourcePayee } = await supabase
          .from('payees')
          .select('*')
          .eq('company_id', this.companyId)
          .ilike('name', params.sourcePayeeName.trim())
          .single();
        
        if (!sourcePayee) {
          return {
            success: false,
            message: `Source payee "${params.sourcePayeeName}" not found`,
            errors: [{
              type: 'validation',
              message: `Source payee not found: ${params.sourcePayeeName}`
            }]
          };
        }
        sourcePayeeId = sourcePayee.id;
      }

      // Find target payee
      let targetPayeeId = params.targetPayeeId;
      if (!targetPayeeId && params.targetPayeeName) {
        const { data: targetPayee } = await supabase
          .from('payees')
          .select('*')
          .eq('company_id', this.companyId)
          .ilike('name', params.targetPayeeName.trim())
          .single();
        
        if (!targetPayee) {
          return {
            success: false,
            message: `Target payee "${params.targetPayeeName}" not found`,
            errors: [{
              type: 'validation',
              message: `Target payee not found: ${params.targetPayeeName}`
            }]
          };
        }
        targetPayeeId = targetPayee.id;
      }

      if (!sourcePayeeId || !targetPayeeId) {
        return {
          success: false,
          message: 'Both source and target payee IDs or names are required for merge',
          errors: [{
            type: 'validation',
            message: 'Both source and target payee IDs or names are required for merge'
          }]
        };
      }

      if (sourcePayeeId === targetPayeeId) {
        return {
          success: false,
          message: 'Cannot merge a payee with itself',
          errors: [{
            type: 'validation',
            message: 'Cannot merge a payee with itself'
          }]
        };
      }

      // Update all transactions to use the target payee
      const { error: updateError } = await supabase
        .from('transactions')
        .update({ payee_id: targetPayeeId })
        .eq('payee_id', sourcePayeeId)
        .eq('company_id', this.companyId);

      if (updateError) {
        return {
          success: false,
          message: 'Failed to update transactions',
          errors: [{
            type: 'database',
            message: updateError.message
          }]
        };
      }

      // Delete the source payee
      const { error: deleteError } = await supabase
        .from('payees')
        .delete()
        .eq('id', sourcePayeeId)
        .eq('company_id', this.companyId);

      if (deleteError) {
        return {
          success: false,
          message: 'Failed to delete source payee',
          errors: [{
            type: 'database',
            message: deleteError.message
          }]
        };
      }

      return {
        success: true,
        message: `Merged payees. All transactions moved to target payee.`,
        data: { sourcePayeeId, targetPayeeId },
        operation: 'merge_payees',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to merge payees',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * List payees
   */
  private async listPayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      console.log('👥 PayeeExecutor - listPayees called with params:', params);
      
      let query = supabase
        .from('payees')
        .select('*')
        .eq('company_id', this.companyId)
        .order('name');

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

      const { data: payees, error } = await query;

      if (error) {
        console.error('❌ PayeeExecutor - Database error:', error);
        return {
          success: false,
          message: 'Failed to fetch payees',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      console.log('✅ PayeeExecutor - Found payees:', {
        count: payees?.length || 0,
        payees: payees?.map(p => p.name) || []
      });

      // Generate natural, conversational response
      let message = '';
      const payeeCount = payees?.length || 0;
      
      if (params.searchTerm) {
        if (isMultipleNameSearch) {
          // Multiple name search
          if (payeeCount === 0) {
            message = `I couldn't find any payees with the names: ${searchTerms.join(', ')}. Would you like me to create these payees for you?`;
          } else {
            const foundNames = payees.map(p => p.name);
            const notFoundNames = searchTerms.filter(term => 
              !foundNames.some(name => name.toLowerCase() === term.toLowerCase())
            );
            
            if (payeeCount === searchTerms.length) {
              // Found all requested payees
              const payeeDetails = payees.map(p => `"${p.name}"`).join(', ');
              message = `Found all ${payeeCount} requested payees: ${payeeDetails}`;
            } else {
              // Found some but not all
              const foundDetails = payees.map(p => `"${p.name}"`).join(', ');
              message = `Found ${payeeCount} of ${searchTerms.length} requested payees: ${foundDetails}`;
              if (notFoundNames.length > 0) {
                message += `. Missing: ${notFoundNames.join(', ')}. Would you like me to create the missing payees?`;
              }
            }
          }
        } else {
          // Single search term
          if (payeeCount === 0) {
            message = `No payees found matching "${params.searchTerm}".`;
          } else if (payeeCount === 1) {
            const payee = payees[0];
            message = `Found 1 payee matching "${params.searchTerm}": "${payee.name}"`;
          } else {
            const payeeNames = payees.map(p => `"${p.name}"`).join(', ');
            message = `Found ${payeeCount} payees matching "${params.searchTerm}": ${payeeNames}`;
          }
        }
      } else {
        // List all payees
        if (payeeCount === 0) {
          message = "You don't have any payees yet.";
        } else if (payeeCount === 1) {
          const payee = payees[0];
          message = `You have 1 payee: "${payee.name}"`;
        } else {
          message = `You have ${payeeCount} payees in total.`;
        }
      }

      return {
        success: true,
        message: message,
        data: payees || [],
        operation: 'list_payees',
        entityType: 'payee'
      };
    } catch (error) {
      console.error('❌ PayeeExecutor - Exception in listPayees:', error);
      return {
        success: false,
        message: 'Failed to fetch payees',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Reassign transactions from one payee to another
   */
  private async reassignPayeeTransactions(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      // Find the source payee
      const { data: fromPayee } = await supabase
        .from('payees')
        .select('id, name')
        .eq('company_id', this.companyId)
        .ilike('name', params.fromPayeeName?.trim() || '')
        .single();

      if (!fromPayee) {
        return {
          success: false,
          message: `Source payee "${params.fromPayeeName}" not found`,
          errors: [{
            type: 'validation',
            message: `Source payee not found: ${params.fromPayeeName}`
          }]
        };
      }

      // Find the target payee
      const { data: toPayee } = await supabase
        .from('payees')
        .select('id, name')
        .eq('company_id', this.companyId)
        .ilike('name', params.toPayeeName?.trim() || '')
        .single();

      if (!toPayee) {
        return {
          success: false,
          message: `Target payee "${params.toPayeeName}" not found`,
          errors: [{
            type: 'validation',
            message: `Target payee not found: ${params.toPayeeName}`
          }]
        };
      }

      if (fromPayee.id === toPayee.id) {
        return {
          success: false,
          message: 'Cannot reassign transactions to the same payee',
          errors: [{
            type: 'validation',
            message: 'Source and target payees are the same'
          }]
        };
      }

      // Update confirmed transactions
      const { data: updatedTransactions, error: transactionError } = await supabase
        .from('transactions')
        .update({ payee_id: toPayee.id })
        .eq('payee_id', fromPayee.id)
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
          .update({ payee_id: toPayee.id })
          .eq('payee_id', fromPayee.id)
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
        message: `Reassigned ${totalMoved} transactions`,
        data: { fromPayee, toPayee, totalMoved },
        operation: 'reassign_payee_transactions',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to reassign payee transactions',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }

  /**
   * Download payees as CSV or Excel file
   */
  private async downloadPayees(params: PayeeOperationParams): Promise<OperationResult> {
    try {
      const format = params.downloadFormat || 'csv';
      const searchTerm = params.downloadSearchTerm || '';

      // Build query
      let query = supabase
        .from('payees')
        .select('*')
        .eq('company_id', this.companyId);

      // Apply search filter if provided
      if (searchTerm) {
        query = query.ilike('name', `%${searchTerm}%`);
      }

      // Execute query
      const { data: payees, error } = await query.order('name');

      if (error) {
        return {
          success: false,
          message: 'Failed to fetch payees for download',
          errors: [{
            type: 'database',
            message: error.message
          }]
        };
      }

      if (!payees || payees.length === 0) {
        return {
          success: false,
          message: 'No payees found to download',
          errors: [{
            type: 'validation',
            message: 'No payees found matching the criteria'
          }]
        };
      }

      // Prepare data for export
      const exportData = payees.map(payee => ({
        id: payee.id,
        name: payee.name,
        created_at: payee.created_at,
        updated_at: payee.updated_at
      }));

      // Generate download URL
      const downloadUrl = `/api/payee/download?format=${format}${searchTerm ? `&searchTerm=${encodeURIComponent(searchTerm)}` : ''}`;

      return {
        success: true,
        message: `Prepared ${payees.length} payees for download`,
        data: { payees, downloadData: exportData },
        operation: 'download_payees',
        entityType: 'payee'
      };
    } catch (error) {
      return {
        success: false,
        message: 'Failed to prepare payees for download',
        errors: [{
          type: 'execution',
          message: error instanceof Error ? error.message : 'Unknown error'
        }]
      };
    }
  }
} 