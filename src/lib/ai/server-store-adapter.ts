import { supabase } from '@/lib/supabase';

export interface ServerPayeesStore {
  payees: Array<{ id: string; name: string }>;
  getState: () => { payees: Array<{ id: string; name: string }> };
}

export interface ServerCategoriesStore {
  categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }>;
  getState: () => { categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }> };
}

export interface ServerTransactionsStore {
  transactions: Array<{ id: string; description: string; date: string; spent?: string; received?: string; selected_category_id?: string; payee_id?: string }>;
  getState: () => { transactions: Array<{ id: string; description: string; date: string; spent?: string; received?: string; selected_category_id?: string; payee_id?: string }> };
}

export class ServerStoreAdapter {
  private companyId: string;
  private payees: Array<{ id: string; name: string }> = [];
  private categories: Array<{ id: string; name: string; type: string; parent_id?: string | null }> = [];
  private transactions: Array<{ id: string; description: string; date: string; spent?: string; received?: string; selected_category_id?: string; payee_id?: string }> = [];

  constructor(companyId: string) {
    this.companyId = companyId;
  }

  async loadData(): Promise<void> {
    await Promise.all([
      this.loadPayees(),
      this.loadCategories(),
      this.loadTransactions()
    ]);
  }

  private async loadPayees(): Promise<void> {
    const { data, error } = await supabase
      .from('payees')
      .select('id, name')
      .eq('company_id', this.companyId);

    if (error) {
      console.error('Error loading payees:', error);
      this.payees = [];
    } else {
      this.payees = data || [];
    }
  }

  private async loadCategories(): Promise<void> {
    const { data, error } = await supabase
      .from('chart_of_accounts')
      .select('id, name, type, parent_id')
      .eq('company_id', this.companyId);

    if (error) {
      console.error('Error loading categories:', error);
      this.categories = [];
    } else {
      this.categories = data || [];
    }
  }

  private async loadTransactions(): Promise<void> {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, description, date, spent, received, selected_category_id, payee_id')
      .eq('company_id', this.companyId)
      .order('date', { ascending: false })
      .limit(100);

    if (error) {
      console.error('Error loading transactions:', error);
      this.transactions = [];
    } else {
      this.transactions = data || [];
    }
  }

  getPayeesStore(): ServerPayeesStore {
    return {
      payees: this.payees,
      getState: () => ({ payees: this.payees })
    };
  }

  getCategoriesStore(): ServerCategoriesStore {
    return {
      categories: this.categories,
      getState: () => ({ categories: this.categories })
    };
  }

  getTransactionsStore(): ServerTransactionsStore {
    return {
      transactions: this.transactions,
      getState: () => ({ transactions: this.transactions })
    };
  }
} 