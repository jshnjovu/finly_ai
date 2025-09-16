import { api } from "./api";

// Tool to get all categories for the current company
export async function listCategories(filter?: { type?: 'expense' | 'revenue' | 'asset' | 'liability' | 'equity' | 'cogs' }) {
  try {
    const response = await api.get("/api/category");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to fetch categories.");
    }

    let categories = data.categories;

    if (filter?.type) {
      categories = categories.filter((c: any) => c.type === filter.type);
    }
    
    return categories;
  } catch (error) {
    console.error("AI Tool Error (listCategories):", error);
    return { error: (error as Error).message };
  }
}

// Tool to get all payees for the current company
export async function listPayees() {
  try {
    const response = await api.get("/api/payee");
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || "Failed to fetch payees.");
    }
    
    return data.payees;
  } catch (error) {
    console.error("AI Tool Error (listPayees):", error);
    return { error: (error as Error).message };
  }
}
