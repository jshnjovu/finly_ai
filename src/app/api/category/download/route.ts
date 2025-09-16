import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { validateCompanyContext } from "@/lib/auth-utils";
import * as Papa from "papaparse";

export async function GET(request: NextRequest) {
  try {
    // Verify authentication and company context
    const contextResult = validateCompanyContext(request);
    if ('error' in contextResult) {
      return NextResponse.json(
        { error: contextResult.error },
        { status: 401 }
      );
    }

    const { companyId } = contextResult;
    const { searchParams } = new URL(request.url);
    
    // Get query parameters
    const format = searchParams.get('format') || 'csv';
    const includeHierarchy = searchParams.get('includeHierarchy') === 'true';
    const filterByType = searchParams.get('filterByType') || '';

    // Build query
    let query = supabase
      .from("chart_of_accounts")
      .select("*")
      .eq("company_id", companyId);

    // Apply type filter if provided
    if (filterByType) {
      query = query.eq("type", filterByType);
    }

    // Execute query with ordering
    const { data: categories, error } = await query
      .order("parent_id", { ascending: true, nullsFirst: true })
      .order("type", { ascending: true })
      .order("name", { ascending: true });

    if (error) {
      console.error("Error fetching categories for download:", error);
      return NextResponse.json(
        { error: "Failed to fetch categories" },
        { status: 500 }
      );
    }

    if (!categories || categories.length === 0) {
      return NextResponse.json(
        { error: "No categories found to download" },
        { status: 404 }
      );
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

    let responseBody: string;
    let contentType: string;
    let filename: string;

    if (format === 'csv') {
      // Generate CSV
      responseBody = Papa.unparse(exportData);
      contentType = 'text/csv';
      filename = `categories_export_${new Date().toISOString().split('T')[0]}.csv`;
    } else {
      // For now, default to CSV if format is not supported
      responseBody = Papa.unparse(exportData);
      contentType = 'text/csv';
      filename = `categories_export_${new Date().toISOString().split('T')[0]}.csv`;
    }

    // Create response with proper headers for file download
    const response = new NextResponse(responseBody, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-cache',
      },
    });

    return response;

  } catch (error) {
    console.error("Error in GET /api/category/download:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
} 