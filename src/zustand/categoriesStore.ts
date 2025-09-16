import { create } from 'zustand';
import { api } from '@/lib/api';
import { supabase } from '@/lib/supabase';

// Types
export interface Category {
  id: string;
  name: string;
  type: string;
  company_id: string;
  parent_id?: string | null;
  subtype?: string;
  plaid_account_id?: string | null;
}

// ... (other types)

// Helper function to sort categories
const sortCategories = (categories: Category[]): Category[] => {
  return [...categories].sort((a, b) => {
    if (a.parent_id === null && b.parent_id !== null) return -1;
    if (a.parent_id !== null && b.parent_id === null) return 1;
    
    // Handle cases where type might be undefined
    const typeA = a.type || '';
    const typeB = b.type || '';
    const typeCompare = typeA.localeCompare(typeB);
    if (typeCompare !== 0) return typeCompare;
    
    // Handle cases where name might be undefined
    const nameA = a.name || '';
    const nameB = b.name || '';
    return nameA.localeCompare(nameB);
  });
};

// Store interface
interface CategoriesState {
  // Categories data
  categories: Category[];
  isLoading: boolean;
  error: string | null;
  isSearchResults: boolean; // Flag to indicate if the list is filtered
  subscriptions: ReturnType<typeof supabase.channel>[];
  
  // Highlighting and action tracking
  highlightedCategoryIds: Set<string>;
  lastActionCategoryId: string | null;
  
  // Actions
  setCategories: (categories: Category[], isSearch: boolean) => void;
  refreshCategories: () => Promise<void>;
  subscribeToCategories: (companyId: string) => () => void;
  unsubscribeFromCategories: () => void;
  highlightCategory: (categoryId: string) => void;
  clearHighlight: () => void;
  addCategory: (categoryData: any) => Promise<Category | null>;
  createCategoryForTransaction: (categoryData: any) => Promise<{ success: boolean; categoryId?: string; error?: string }>;
  updateCategory: (idOrName: string, updates: any) => Promise<boolean>;
  updateCategoryWithMergeCheck: (id: string, updates: any, options: any) => Promise<any>;
  deleteCategory: (idOrName: string) => Promise<boolean>;
  mergeCategories: (categoryIds: string[], targetId: string, companyId: string) => Promise<boolean>;
  mergeFromRename: (originalCategory: Category, existingCategory: Category, companyId: string) => Promise<boolean>;
}

export const useCategoriesStore = create<CategoriesState>((set, get) => ({
  // Initial state
  categories: [],
  isLoading: false,
  error: null,
  isSearchResults: false,
  subscriptions: [],
  highlightedCategoryIds: new Set(),
  lastActionCategoryId: null,
  
  // Actions
  setCategories: (categories, isSearch) => {
    set({
      categories: sortCategories(categories),
      isSearchResults: isSearch,
      isLoading: false,
      error: null
    });
  },

  refreshCategories: async () => {
    set({ isLoading: true, error: null });
    try {
      const response = await api.get('/api/category');
      
      if (!response.ok) {
        const errorData = await response.json();
        set({ error: errorData.error || 'Failed to refresh categories', isLoading: false });
        return;
      }
      
      const result = await response.json();
      get().setCategories(result.categories || [], false);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to refresh categories';
      set({ error: errorMessage, isLoading: false });
    }
  },

  highlightCategory: (categoryId: string) => {
    set({ 
      highlightedCategoryIds: new Set([categoryId]),
      lastActionCategoryId: categoryId 
    });
    
    // Clear highlight after 3 seconds
    setTimeout(() => {
      set({ highlightedCategoryIds: new Set() });
    }, 3000);
  },

  clearHighlight: () => {
    set({ highlightedCategoryIds: new Set() });
  },
  
  addCategory: async (categoryData) => {
    try {
      const response = await api.post('/api/category/create', categoryData);
      
      if (!response.ok) {
        const errorData = await response.json();
        set({ error: errorData.error || 'Failed to create category' });
        return null;
      }
      
      const result = await response.json();
      const newCategory = result.category as Category;
      
      if (result.categories) {
        get().setCategories(result.categories, false);
      } else {
        const updatedCategories = [...get().categories, newCategory];
        get().setCategories(updatedCategories, get().isSearchResults);
      }
      
      get().highlightCategory(newCategory.id);
      return newCategory;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create category';
      set({ error: errorMessage });
      return null;
    }
  },

  createCategoryForTransaction: async (categoryData) => {
    try {
      const response = await api.post('/api/category/create', categoryData);
      
      if (!response.ok) {
        const errorData = await response.json();
        return { success: false, error: errorData.error || 'Failed to create category' };
      }
      
      const result = await response.json();
      const newCategory = result.category as Category;
      
      if (result.categories) {
        get().setCategories(result.categories, false);
      } else {
        const updatedCategories = [...get().categories, newCategory];
        get().setCategories(updatedCategories, get().isSearchResults);
      }
      
      return { success: true, categoryId: newCategory.id };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to create category';
      return { success: false, error: errorMessage };
    }
  },

  updateCategory: async (idOrName, updates) => {
    const originalCategories = get().categories;
    const categoryId = idOrName;
    const processedUpdates = updates;
    
    try {
      const updatedCategories = originalCategories.map((cat) =>
        cat.id === categoryId ? { ...cat, ...processedUpdates } : cat
      );
      get().setCategories(updatedCategories, get().isSearchResults);
      
      get().highlightCategory(categoryId);
      
      const response = await api.put('/api/category/update', {id: categoryId, ...updates});

      if (!response.ok) {
        // Revert
        get().setCategories(originalCategories, get().isSearchResults);
        const errorData = await response.json();
        set({ error: errorData.error || 'Failed to update category' });
        return false;
      }
      
      const result = await response.json();
      if (result.categories) {
        get().setCategories(result.categories, false);
      }
      
      return true;
    } catch (err) {
      // Revert and handle error
      get().setCategories(originalCategories, get().isSearchResults);
      const errorMessage = err instanceof Error ? err.message : 'Failed to update category';
      set({ error: errorMessage });
      return false;
    }
  },

  updateCategoryWithMergeCheck: async (id: string, updates: any, options: any) => {
    // This is a placeholder implementation - you may need to implement the actual merge logic
    try {
      const success = await get().updateCategory(id, updates);
      return { success, needsMerge: false, existingCategory: null, error: null };
    } catch (error) {
      return { 
        success: false, 
        needsMerge: false, 
        existingCategory: null, 
        error: error instanceof Error ? error.message : 'Update failed' 
      };
    }
  },

  mergeFromRename: async (originalCategory: Category, existingCategory: Category, companyId: string) => {
    // This is a placeholder implementation - you may need to implement the actual merge logic
    try {
      // Implement merge logic here
      return true;
    } catch (error) {
      return false;
    }
  },
  
  deleteCategory: async (idOrName) => {
    const originalCategories = get().categories;
    const categoryId = idOrName;

    try {
      const updatedCategories = originalCategories.filter((cat) => cat.id !== categoryId);
      get().setCategories(updatedCategories, get().isSearchResults);
      
      const response = await api.delete('/api/category/delete', {body: JSON.stringify({categoryId})});
      
      if (!response.ok) {
        // Revert
        get().setCategories(originalCategories, get().isSearchResults);
        const errorData = await response.json();
        set({ error: errorData.error || 'Failed to delete category' });
        return false;
      }
      
      const result = await response.json();
      if (result.categories) {
        get().setCategories(result.categories, false);
      }
      
      return true;
    } catch (err) {
      // Revert by refreshing
      await get().refreshCategories();
      const errorMessage = err instanceof Error ? err.message : 'Failed to delete category';
      set({ error: errorMessage });
      return false;
    }
  },

  mergeCategories: async (categoryIds: string[], targetId: string, companyId: string) => {
    // This is a placeholder implementation - you may need to implement the actual merge logic
    try {
      // Implement merge logic here
      return true;
    } catch (error) {
      return false;
    }
  },



  subscribeToCategories: (companyId: string) => {
    get().unsubscribeFromCategories();

    const subscriptions: ReturnType<typeof supabase.channel>[] = [];

    const categoriesSubscription = supabase
      .channel('categories_changes')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'chart_of_accounts',
        filter: `company_id=eq.${companyId}`
      }, (payload) => {
        console.log('Categories changed:', payload.eventType);
        if (!get().isSearchResults) {
          get().refreshCategories();
        }
      })
      .subscribe();
    
    subscriptions.push(categoriesSubscription);
    set({ subscriptions });

    return () => {
      subscriptions.forEach(subscription => {
        supabase.removeChannel(subscription);
      });
      set({ subscriptions: [] });
    };
  },
  unsubscribeFromCategories: () => {
    const { subscriptions } = get();
    subscriptions.forEach(subscription => {
      supabase.removeChannel(subscription);
    });
    set({ subscriptions: [] });
  }
}));