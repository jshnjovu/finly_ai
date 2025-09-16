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
    const searchTerm = searchParams.get('searchTerm') || '';

    // Build query
    let query = supabase
      .from("payees")
      .select("*")
      .eq("company_id", companyId);

    // Apply search filter if provided
    if (searchTerm) {
      query = query.ilike("name", `%${searchTerm}%`);
    }

    // Execute query
    const { data: payees, error } = await query.order("name");

    if (error) {
      console.error("Error fetching payees for download:", error);
      return NextResponse.json(
        { error: "Failed to fetch payees" },
        { status: 500 }
      );
    }

    if (!payees || payees.length === 0) {
      return NextResponse.json(
        { error: "No payees found to download" },
        { status: 404 }
      );
    }

    // Prepare data for export
    const exportData = payees.map((payee) => ({
      Name: payee.name,
      ID: payee.id,
      Created: payee.created_at ? new Date(payee.created_at).toISOString().split('T')[0] : '',
      Updated: payee.updated_at ? new Date(payee.updated_at).toISOString().split('T')[0] : ''
    }));

    let responseBody: string;
    let contentType: string;
    let filename: string;

    if (format === 'csv') {
      // Generate CSV
      responseBody = Papa.unparse(exportData);
      contentType = 'text/csv';
      filename = `payees_export_${new Date().toISOString().split('T')[0]}.csv`;
    } else {
      // For now, default to CSV if format is not supported
      responseBody = Papa.unparse(exportData);
      contentType = 'text/csv';
      filename = `payees_export_${new Date().toISOString().split('T')[0]}.csv`;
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
    console.error("Error in GET /api/payee/download:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
} 