import { 
  PayeeOperation, 
  PayeeOperationParams, 
  PayeeValidationContext, 
  PayeeError 
} from './types';

export class PayeeValidator {
  private context: PayeeValidationContext;

  constructor(context: PayeeValidationContext) {
    this.context = context;
  }

  /**
   * Validate a payee operation
   */
  async validateOperation(operation: PayeeOperation): Promise<{ isValid: boolean; errors: PayeeError[]; requiresConfirmation?: boolean; confirmationMessage?: string }> {
    const errors: PayeeError[] = [];

    try {
      switch (operation.operation) {
        case 'create_payee':
          errors.push(...await this.validateCreatePayee(operation.params));
          break;
        case 'create_multiple_payees':
          errors.push(...await this.validateCreateMultiplePayees(operation.params));
          break;
        case 'update_payee':
          errors.push(...await this.validateUpdatePayee(operation.params));
          break;
        case 'update_multiple_payees':
          errors.push(...await this.validateUpdateMultiplePayees(operation.params));
          break;
        case 'delete_payee':
          errors.push(...await this.validateDeletePayee(operation.params));
          break;
        case 'delete_multiple_payees':
          errors.push(...await this.validateDeleteMultiplePayees(operation.params));
          break;
        case 'merge_payees':
          errors.push(...await this.validateMergePayees(operation.params));
          break;
        case 'list_payees':
          // No validation needed for list operations
          break;
        case 'download_payees':
          // No validation needed for download operations
          break;
        case 'reassign_payee_transactions':
          // No validation needed for reassignment operations
          break;
        default:
          errors.push({
            type: 'validation',
            message: `Unknown operation: ${operation.operation}`,
            payeeName: operation.params.payeeName as string | undefined
          });
      }
    } catch (error) {
      errors.push({
        type: 'validation',
        message: error instanceof Error ? error.message : 'Unknown validation error',
        payeeName: operation.params.payeeName as string | undefined
      });
    }

    // Check if this is a destructive operation that requires confirmation
    const destructiveOperations = ['delete_payee', 'delete_multiple_payees', 'merge_payees'];
    const isDestructiveOperation = destructiveOperations.includes(operation.operation);
    
    if (isDestructiveOperation && errors.length === 0) {
      // Generate confirmation message based on operation type
      let confirmationMessage = '';
      
      if (operation.operation === 'delete_payee') {
        const payeeName = operation.params.payeeName as string;
        confirmationMessage = `Are you sure you want to delete the payee "${payeeName}"? This action cannot be undone.`;
      } else if (operation.operation === 'delete_multiple_payees') {
        const payeeNames = operation.params.payeeNames as string[];
        confirmationMessage = `Are you sure you want to delete ${payeeNames.length} payee(s): ${payeeNames.join(', ')}? This action cannot be undone.`;
      } else if (operation.operation === 'merge_payees') {
        const sourcePayeeName = operation.params.sourcePayeeName as string;
        const targetPayeeName = operation.params.targetPayeeName as string;
        confirmationMessage = `Are you sure you want to merge "${sourcePayeeName}" into "${targetPayeeName}"? This will delete "${sourcePayeeName}" and move all its transactions to "${targetPayeeName}". This action cannot be undone.`;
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
   * Validate create payee operation
   */
  private async validateCreatePayee(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    // Validate required fields
    if (!params.payeeName || !params.payeeName.trim()) {
      errors.push({
        type: 'validation',
        message: 'Payee name is required',
        payeeName: params.payeeName
      });
      return errors;
    }

    const payeeName = params.payeeName.trim();

    // Validate payee name length
    if (payeeName.length < 2) {
      errors.push({
        type: 'validation',
        message: 'Payee name must be at least 2 characters long',
        payeeName
      });
    }

    if (payeeName.length > 100) {
      errors.push({
        type: 'validation',
        message: 'Payee name must be less than 100 characters',
        payeeName
      });
    }

    // Check for duplicate names
    const duplicatePayee = this.findDuplicatePayee(payeeName);
    if (duplicatePayee) {
      errors.push({
        type: 'validation',
        message: `A payee named "${payeeName}" already exists`,
        payeeName,
        conflictingPayee: duplicatePayee
      });
    }

    // Validate name format (basic validation)
    if (!/^[a-zA-Z0-9\s\-_&.,()]+$/.test(payeeName)) {
      errors.push({
        type: 'validation',
        message: 'Payee name contains invalid characters. Use only letters, numbers, spaces, and common punctuation.',
        payeeName
      });
    }

    return errors;
  }

  /**
   * Validate update payee operation
   */
  private async validateUpdatePayee(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    // Find the payee to update
    const payee = this.findPayeeByIdOrName(params.payeeId, params.payeeName);
    if (!payee) {
      errors.push({
        type: 'validation',
        message: `Payee not found: ${params.payeeName || params.payeeId}`,
        payeeName: params.payeeName,
        payeeId: params.payeeId
      });
      return errors;
    }

    // Validate new name if provided
    if (params.newName) {
      const newName = params.newName.trim();
      
      if (newName.length < 2) {
        errors.push({
          type: 'validation',
          message: 'Payee name must be at least 2 characters long',
          payeeName: newName
        });
      }

      if (newName.length > 100) {
        errors.push({
          type: 'validation',
          message: 'Payee name must be less than 100 characters',
          payeeName: newName
        });
      }

      // Check for duplicate names (excluding the current payee)
      const duplicatePayee = this.findDuplicatePayee(newName, payee.id);
      if (duplicatePayee) {
        errors.push({
          type: 'validation',
          message: `A payee named "${newName}" already exists`,
          payeeName: newName,
          conflictingPayee: duplicatePayee
        });
      }

      // Validate name format
      if (!/^[a-zA-Z0-9\s\-_&.,()]+$/.test(newName)) {
        errors.push({
          type: 'validation',
          message: 'Payee name contains invalid characters. Use only letters, numbers, spaces, and common punctuation.',
          payeeName: newName
        });
      }
    }

    return errors;
  }

  /**
   * Validate delete payee operation
   */
  private async validateDeletePayee(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    // Find the payee to delete
    const payee = this.findPayeeByIdOrName(params.payeeId, params.payeeName);
    if (!payee) {
      errors.push({
        type: 'validation',
        message: `Payee not found: ${params.payeeName || params.payeeId}`,
        payeeName: params.payeeName,
        payeeId: params.payeeId
      });
      return errors;
    }

    // Check for transaction usage using context data
    const transactionsUsingPayee = this.context.transactions?.filter(t => t.payee_id === payee.id) || [];
    const importedTransactionsUsingPayee = this.context.importedTransactions?.filter(t => t.payee_id === payee.id) || [];
    
    const hasTransactions = transactionsUsingPayee.length > 0 || importedTransactionsUsingPayee.length > 0;
    const totalTransactions = transactionsUsingPayee.length + importedTransactionsUsingPayee.length;

    if (hasTransactions) {
      // Build detailed guidance message
      let guidanceMessage = `I cannot delete "${payee.name}" because it's being used in ${totalTransactions} transaction${totalTransactions > 1 ? 's' : ''}`;
      
      if (transactionsUsingPayee.length > 0) {
        guidanceMessage += `\n• Confirmed transactions: ${transactionsUsingPayee.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${transactionsUsingPayee.length > 3 ? ` and ${transactionsUsingPayee.length - 3} more` : ''}`;
      }
      
      if (importedTransactionsUsingPayee.length > 0) {
        guidanceMessage += `\n• Pending transactions: ${importedTransactionsUsingPayee.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${importedTransactionsUsingPayee.length > 3 ? ` and ${importedTransactionsUsingPayee.length - 3} more` : ''}`;
      }

      guidanceMessage += `\n\nTo successfully delete "${payee.name}", you need to:`;
      guidanceMessage += `\n1. First, reassign these transactions to a different payee. You can say: "Reassign all transactions from ${payee.name} to [new payee name]"`;
      guidanceMessage += `\n2. Or merge this payee with another payee. You can say: "Merge ${payee.name} with [target payee name]"`;
      guidanceMessage += `\n\nWould you like me to help you with any of these steps?`;

      errors.push({
        type: 'validation',
        message: guidanceMessage,
        payeeName: payee.name,
        payeeId: payee.id,
        details: {
          transactions: transactionsUsingPayee,
          importedTransactions: importedTransactionsUsingPayee,
          suggestions: [
            `Reassign all transactions from ${payee.name} to [new payee name]`,
            `Merge ${payee.name} with [target payee name]`
          ]
        }
      });
    }

    return errors;
  }

  /**
   * Validate merge payees operation
   */
  private async validateMergePayees(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    // Find source payee
    const sourcePayee = this.findPayeeByIdOrName(params.sourcePayeeId, params.sourcePayeeName);
    if (!sourcePayee) {
      errors.push({
        type: 'validation',
        message: `Source payee not found: ${params.sourcePayeeName || params.sourcePayeeId}`,
        payeeName: params.sourcePayeeName,
        payeeId: params.sourcePayeeId
      });
      return errors;
    }

    // Find target payee
    const targetPayee = this.findPayeeByIdOrName(params.targetPayeeId, params.targetPayeeName);
    if (!targetPayee) {
      errors.push({
        type: 'validation',
        message: `Target payee not found: ${params.targetPayeeName || params.targetPayeeId}`,
        payeeName: params.targetPayeeName,
        payeeId: params.targetPayeeId
      });
      return errors;
    }

    // Check if source and target are the same
    if (sourcePayee.id === targetPayee.id) {
      errors.push({
        type: 'validation',
        message: 'Cannot merge a payee with itself',
        payeeName: sourcePayee.name
      });
      return errors;
    }

    // Check for transaction usage to provide guidance
    const sourceTransactions = this.context.transactions?.filter(t => t.payee_id === sourcePayee.id) || [];
    const sourceImportedTransactions = this.context.importedTransactions?.filter(t => t.payee_id === sourcePayee.id) || [];
    const targetTransactions = this.context.transactions?.filter(t => t.payee_id === targetPayee.id) || [];
    const targetImportedTransactions = this.context.importedTransactions?.filter(t => t.payee_id === targetPayee.id) || [];
    
    const sourceTotal = sourceTransactions.length + sourceImportedTransactions.length;
    const targetTotal = targetTransactions.length + targetImportedTransactions.length;

    // Provide informative guidance about the merge
    if (sourceTotal > 0 || targetTotal > 0) {
      let guidanceMessage = `Merge Summary:`;
      guidanceMessage += `\n• Source payee "${sourcePayee.name}": ${sourceTotal} transaction${sourceTotal > 1 ? 's' : ''}`;
      guidanceMessage += `\n• Target payee "${targetPayee.name}": ${targetTotal} transaction${targetTotal > 1 ? 's' : ''}`;
      guidanceMessage += `\n• After merge: All ${sourceTotal} transaction${sourceTotal > 1 ? 's' : ''} from "${sourcePayee.name}" will be moved to "${targetPayee.name}"`;
      guidanceMessage += `\n• Total transactions under "${targetPayee.name}": ${sourceTotal + targetTotal}`;
      guidanceMessage += `\n• "${sourcePayee.name}" will be deleted`;

      if (sourceTotal > 0) {
        guidanceMessage += `\n\nSource transactions to be moved:`;
        if (sourceTransactions.length > 0) {
          guidanceMessage += `\n• Confirmed: ${sourceTransactions.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${sourceTransactions.length > 3 ? ` and ${sourceTransactions.length - 3} more` : ''}`;
        }
        if (sourceImportedTransactions.length > 0) {
          guidanceMessage += `\n• Pending: ${sourceImportedTransactions.slice(0, 3).map(t => `${t.description} (${t.date})`).join(', ')}${sourceImportedTransactions.length > 3 ? ` and ${sourceImportedTransactions.length - 3} more` : ''}`;
        }
      }

      guidanceMessage += `\n\nThis merge will:`;
      guidanceMessage += `\n✅ Move all transactions from "${sourcePayee.name}" to "${targetPayee.name}"`;
      guidanceMessage += `\n✅ Delete "${sourcePayee.name}"`;
      guidanceMessage += `\n✅ Keep all existing transactions under "${targetPayee.name}"`;
      guidanceMessage += `\n\nProceed with the merge?`;

      // Add this as an informational message, not an error
      // We'll handle this in the executor to show confirmation
    }

    return errors;
  }

  /**
   * Find payee by ID or name
   */
  private findPayeeByIdOrName(payeeId?: string, payeeName?: string) {
    if (payeeId) {
      return this.context.existingPayees.find(payee => payee.id === payeeId);
    }
    if (payeeName) {
      return this.context.existingPayees.find(payee => 
        payee.name.toLowerCase() === payeeName.trim().toLowerCase()
      );
    }
    return undefined;
  }

  /**
   * Find duplicate payee
   */
  private findDuplicatePayee(name: string, excludeId?: string) {
    return this.context.existingPayees.find(payee => 
      payee.name.toLowerCase() === name.toLowerCase() &&
      (!excludeId || payee.id !== excludeId)
    );
  }

  /**
   * Get suggestions for resolving validation errors
   */
  getSuggestions(error: PayeeError): string[] {
    const suggestions: string[] = [];

    if (error.type === 'validation') {
      if (error.message.includes('already exists')) {
        suggestions.push('Try using a different name for the payee');
        suggestions.push('Check if you meant to update an existing payee instead');
        suggestions.push('Consider adding a suffix like "Inc." or "LLC" to differentiate');
      }
      
      if (error.message.includes('invalid characters')) {
        suggestions.push('Use only letters, numbers, spaces, and common punctuation');
        suggestions.push('Avoid special characters like @, #, $, %, etc.');
      }
      
      if (error.message.includes('not found')) {
        suggestions.push('Check the spelling of the payee name');
        suggestions.push('Verify the payee exists in your system');
      }
      
      if (error.message.includes('Cannot merge a payee with itself')) {
        suggestions.push('Select a different target payee for the merge');
      }
    }

    return suggestions;
  }

  /**
   * Get fuzzy matches for similar payee names
   */
  getFuzzyMatches(name: string, maxResults: number = 3): Array<{ payee: any; similarity: number }> {
    const matches: Array<{ payee: any; similarity: number }> = [];
    
    for (const payee of this.context.existingPayees) {
      const similarity = this.calculateSimilarity(name.toLowerCase(), payee.name.toLowerCase());
      if (similarity > 0.6) { // Threshold for similarity
        matches.push({ payee, similarity });
      }
    }
    
    // Sort by similarity and return top matches
    return matches
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, maxResults);
  }

  /**
   * Calculate similarity between two strings using Levenshtein distance
   */
  private calculateSimilarity(str1: string, str2: string): number {
    const matrix = [];
    
    for (let i = 0; i <= str2.length; i++) {
      matrix[i] = [i];
    }
    
    for (let j = 0; j <= str1.length; j++) {
      matrix[0][j] = j;
    }
    
    for (let i = 1; i <= str2.length; i++) {
      for (let j = 1; j <= str1.length; j++) {
        if (str2.charAt(i - 1) === str1.charAt(j - 1)) {
          matrix[i][j] = matrix[i - 1][j - 1];
        } else {
          matrix[i][j] = Math.min(
            matrix[i - 1][j - 1] + 1,
            matrix[i][j - 1] + 1,
            matrix[i - 1][j] + 1
          );
        }
      }
    }
    
    const maxLength = Math.max(str1.length, str2.length);
    return maxLength === 0 ? 1 : (maxLength - matrix[str2.length][str1.length]) / maxLength;
  }

  /**
   * Validate create multiple payees operation
   */
  private async validateCreateMultiplePayees(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    const payeeNames = params.payeeNames || [];
    if (payeeNames.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No payee names provided for multiple creation'
      });
      return errors;
    }

    for (const payeeName of payeeNames) {
      if (!payeeName || !payeeName.trim()) {
        errors.push({
          type: 'validation',
          message: 'Payee name is required',
          payeeName
        });
        continue;
      }

      const trimmedName = payeeName.trim();

      // Validate payee name length
      if (trimmedName.length < 2) {
        errors.push({
          type: 'validation',
          message: 'Payee name must be at least 2 characters long',
          payeeName: trimmedName
        });
      }

      if (trimmedName.length > 100) {
        errors.push({
          type: 'validation',
          message: 'Payee name must be less than 100 characters',
          payeeName: trimmedName
        });
      }

      // Check for duplicate names
      const duplicatePayee = this.findDuplicatePayee(trimmedName);
      if (duplicatePayee) {
        errors.push({
          type: 'validation',
          message: `A payee named "${trimmedName}" already exists`,
          payeeName: trimmedName,
          conflictingPayee: duplicatePayee
        });
      }

      // Validate name format
      if (!/^[a-zA-Z0-9\s\-_&.,()]+$/.test(trimmedName)) {
        errors.push({
          type: 'validation',
          message: 'Payee name contains invalid characters. Use only letters, numbers, spaces, and common punctuation.',
          payeeName: trimmedName
        });
      }
    }

    return errors;
  }

  /**
   * Validate update multiple payees operation
   */
  private async validateUpdateMultiplePayees(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    const payeesToUpdate = params.payeesToUpdate || [];
    if (payeesToUpdate.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No payee updates provided for multiple update'
      });
      return errors;
    }

    for (const update of payeesToUpdate) {
      // Find the payee to update
      const payee = this.findPayeeByIdOrName(update.payeeId, update.payeeName);
      if (!payee) {
        errors.push({
          type: 'validation',
          message: `Payee not found: ${update.payeeName || update.payeeId}`,
          payeeName: update.payeeName,
          payeeId: update.payeeId
        });
        continue;
      }

      // Validate new name if provided
      if (update.newName) {
        const newName = update.newName.trim();
        
        if (newName.length < 2) {
          errors.push({
            type: 'validation',
            message: 'Payee name must be at least 2 characters long',
            payeeName: newName
          });
        }

        if (newName.length > 100) {
          errors.push({
            type: 'validation',
            message: 'Payee name must be less than 100 characters',
            payeeName: newName
          });
        }

        // Check for duplicate names (excluding the current payee)
        const duplicatePayee = this.findDuplicatePayee(newName, payee.id);
        if (duplicatePayee) {
          errors.push({
            type: 'validation',
            message: `A payee named "${newName}" already exists`,
            payeeName: newName,
            conflictingPayee: duplicatePayee
          });
        }

        // Validate name format
        if (!/^[a-zA-Z0-9\s\-_&.,()]+$/.test(newName)) {
          errors.push({
            type: 'validation',
            message: 'Payee name contains invalid characters. Use only letters, numbers, spaces, and common punctuation.',
            payeeName: newName
          });
        }
      }
    }

    return errors;
  }

  /**
   * Validate delete multiple payees operation
   */
  private async validateDeleteMultiplePayees(params: PayeeOperationParams): Promise<PayeeError[]> {
    const errors: PayeeError[] = [];

    const payeeNames = params.payeeNames || [];
    if (payeeNames.length === 0) {
      errors.push({
        type: 'validation',
        message: 'No payee names provided for multiple deletion'
      });
      return errors;
    }

    for (const payeeName of payeeNames) {
      // Find the payee to delete
      const payee = this.findPayeeByIdOrName(undefined, payeeName);
      if (!payee) {
        errors.push({
          type: 'validation',
          message: `Payee not found: ${payeeName}`,
          payeeName
        });
        continue;
      }

      // Check for transaction usage using context data
      const transactionsUsingPayee = this.context.transactions?.filter(t => t.payee_id === payee.id) || [];
      const importedTransactionsUsingPayee = this.context.importedTransactions?.filter(t => t.payee_id === payee.id) || [];
      
      const hasTransactions = transactionsUsingPayee.length > 0 || importedTransactionsUsingPayee.length > 0;
      const totalTransactions = transactionsUsingPayee.length + importedTransactionsUsingPayee.length;

      if (hasTransactions) {
        errors.push({
          type: 'validation',
          message: `Cannot delete "${payee.name}" because it's being used in ${totalTransactions} transaction${totalTransactions > 1 ? 's' : ''}`,
          payeeName: payee.name,
          payeeId: payee.id,
          details: {
            transactions: transactionsUsingPayee,
            importedTransactions: importedTransactionsUsingPayee
          }
        });
      }
    }

    return errors;
  }
} 