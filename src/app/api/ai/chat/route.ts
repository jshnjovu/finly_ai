import { NextRequest, NextResponse } from "next/server";
import { getUserIdFromRequest } from "@/lib/jwt";
import { supabase } from "@/lib/supabase";
import { AIHandler } from "@/lib/ai/ai-handler";
import { ServerStoreAdapter } from "@/lib/ai/server-store-adapter";

export async function POST(request: NextRequest) {
  try {
    // Get user ID from request
    const userId = getUserIdFromRequest(request);
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { message } = body;

    if (!message) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    // Get current company from headers
    const companyId = request.headers.get('x-company-id');
    if (!companyId) {
      return NextResponse.json({ error: "Company context required" }, { status: 400 });
    }

    // Get OpenAI API key
    const apiKey = process.env.NEXT_PUBLIC_OPENAI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "OpenAI API key not configured" }, { status: 500 });
    }

    // Create server store adapter and load data
    const serverStoreAdapter = new ServerStoreAdapter(companyId);
    await serverStoreAdapter.loadData();

    // Create mock stores for now (will be replaced with actual store integration)
    const mockPayeesStore = {
      payees: serverStoreAdapter.getPayeesStore().payees,
      refreshPayees: async () => {},
      createPayee: async () => ({ success: false, message: 'Not implemented' }),
      updatePayee: async () => ({ success: false, message: 'Not implemented' }),
      deletePayee: async () => ({ success: false, message: 'Not implemented' }),
      mergePayees: async () => ({ success: false, message: 'Not implemented' })
    };

    const mockCategoriesStore = {
      categories: serverStoreAdapter.getCategoriesStore().categories,
      refreshCategories: async () => {},
      createCategory: async () => ({ success: false, message: 'Not implemented' }),
      updateCategory: async () => ({ success: false, message: 'Not implemented' }),
      deleteCategory: async () => ({ success: false, message: 'Not implemented' }),
      moveCategory: async () => ({ success: false, message: 'Not implemented' })
    };

    // Create AI Handler (now includes ChatService internally)
    const aiHandler = new AIHandler({
      companyId,
      apiKey,
      payeesStore: mockPayeesStore,
      categoriesStore: mockCategoriesStore,
      serverStoreAdapter: serverStoreAdapter
    });

    // Process the message through AI Handler (which uses ChatService internally)
    const aiResponse = await aiHandler.processUserMessage(message);

    // Return the AI response with UI refresh instructions
    return NextResponse.json({
      type: 'text',
      content: aiResponse.content,
      requiresConfirmation: aiResponse.requiresConfirmation,
      pendingAction: aiResponse.pendingAction,
      errors: aiResponse.errors,
      data: aiResponse.data,
      uiRefresh: aiResponse.uiRefresh // Add UI refresh instructions
    });

  } catch (error) {
    console.error("Error in AI chat route:", error);
    return NextResponse.json({ 
      error: "Internal server error",
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 });
  }
}
