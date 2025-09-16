"use client";

import React, { useState, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useAIStore } from "@/zustand/aiStore";
import { usePayeesStore } from "@/zustand/payeesStore";
import { useCategoriesStore } from "@/zustand/categoriesStore";
import { api } from "@/lib/api";
import * as Papa from "papaparse";

interface AISidePanelProps {
  isOpen?: boolean;
  setIsOpen?: (isOpen: boolean) => void;
}

const DEFAULT_PANEL_WIDTH = 400;

/**
 * Convert technical validation errors into natural, user-friendly messages
 */
const formatValidationError = (errors: any[]): string => {
  if (!errors || errors.length === 0) {
    return "I encountered an issue. Please try again.";
  }

  // Handle specific validation error types
  const error = errors[0]; // Take the first error for now
  
  if (error.type === "validation") {
    // Handle payee-related validation errors
    if (error.message.includes("already exists")) {
      if (error.message.includes("payee")) {
        const payeeName = error.payeeName || "this payee";
        return `A payee named "${payeeName}" already exists. Would you like me to help you find or update the existing payee instead?`;
      }
      if (error.message.includes("category")) {
        const categoryName = error.categoryName || "this category";
        return `A category named "${categoryName}" already exists. Would you like me to help you find or update the existing category instead?`;
      }
      return `This item already exists. Would you like me to help you find or update the existing item instead?`;
    }
    
    // Handle other validation errors
    if (error.message.includes("required")) {
      return "I need more information to complete this action. Could you please provide the missing details?";
    }
    
    if (error.message.includes("invalid")) {
      return "The information provided doesn't seem to be in the correct format. Could you please check and try again?";
    }
    
    if (error.message.includes("not found")) {
      return "I couldn't find the item you're looking for. Could you please check the name and try again?";
    }
    
    if (error.message.includes("permission") || error.message.includes("unauthorized")) {
      return "I don't have permission to perform this action. Please check your access rights.";
    }
  }
  
  // Handle non-validation errors
  if (error.type === "error") {
    return "I encountered an issue while processing your request. Please try again.";
  }
  
  // Fallback: return the error message without technical prefixes
  // Remove any technical prefixes like "Validation failed:" or "Error:"
  const cleanMessage = error.message || "I encountered an issue. Please try again.";
  return cleanMessage.replace(/^(Validation failed|Error|Failed):\s*/i, "");
};

export default function AISidePanel({}: AISidePanelProps) {
  const { isPanelOpen, setPanelOpen, messages, addMessage } = useAIStore();
  
  // Get store methods for UI refresh
  const { setPayees, highlightPayee } = usePayeesStore();
  const { setCategories, highlightCategory } = useCategoriesStore();
  
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [downloadInstructions, setDownloadInstructions] = useState<any>(null);

  // Download button component
  const DownloadButton = ({ instructions }: { instructions: any }) => {
    const handleDownload = () => {
      console.log('📥 Download Button - Clicked with instructions:', instructions);
      if ((window as any).aiDownloadFunction) {
        console.log('📥 Download Button - Calling download function');
        (window as any).aiDownloadFunction();
      } else {
        console.error('❌ Download Button - No download function found');
      }
    };

    const getButtonText = () => {
      const count = instructions.downloadCount || 0;
      const type = instructions.downloadType === 'payees' ? 'Payee' : 'Category';
      const format = instructions.downloadFilename?.split('.').pop()?.toUpperCase() || 'CSV';
      return `Download ${count} ${format} file`;
    };

    return (
      <button
        onClick={handleDownload}
        className="mt-3 inline-flex items-center px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500"
      >
        <svg className="w-4 h-4 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
        </svg>
        {getButtonText()}
      </button>
    );
  };
  
  const handleSendMessage = async () => {
    if (inputValue.trim() && !isLoading) {
      const userMessage = inputValue.trim();
      console.log('🚀 AI Chat Flow - User Input:', userMessage);
      
      addMessage({ role: "user", content: userMessage });
      setInputValue("");
      setIsLoading(true);
      
      // Clear any previous download instructions
      setDownloadInstructions(null);

      try {
        console.log('📤 AI Chat Flow - Sending to API...');
        const response = await api.post("/api/ai/chat", { message: userMessage });
        const data = await response.json();
        
        console.log('📥 AI Chat Flow - API Response:', {
          status: response.status,
          ok: response.ok,
          data: data
        });

        if (response.ok) {
          console.log('✅ AI Chat Flow - Processing successful response');
          // Check if the response contains specific errors from validation
          if (data.errors && data.errors.length > 0) {
            const userFriendlyMessage = formatValidationError(data.errors);
            addMessage({ 
              role: "assistant", 
              content: userFriendlyMessage,
              showConfirmation: data.requiresConfirmation,
              pendingAction: data.pendingAction
            });
          } else {
            addMessage({ 
              role: "assistant", 
              content: data.content,
              showConfirmation: data.requiresConfirmation,
              pendingAction: data.pendingAction
            });
          }

          // Handle UI refresh instructions
          if (data.uiRefresh) {
            console.log('🔄 AI Chat Flow - UI Refresh Instructions:', data.uiRefresh);
            await handleUIRefresh(data.uiRefresh, userMessage);
          } else {
            console.log('ℹ️ AI Chat Flow - No UI refresh instructions');
          }
        } else {
          console.log('❌ AI Chat Flow - API Error:', data.error);
          addMessage({ 
            role: "assistant", 
            content: data.error || "Sorry, I encountered an error. Please try again." 
          });
        }
      } catch (error) {
        console.error('💥 AI Chat Flow - Exception:', error);
        addMessage({ 
          role: "assistant", 
          content: "Sorry, I encountered an error. Please try again." 
        });
      } finally {
        setIsLoading(false);
        console.log('🏁 AI Chat Flow - Completed');
      }
    }
  };
  
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputValue(e.target.value);
  };
  
  const handleKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      handleSendMessage();
    }
  };

  // Panel styling
  const panelStyle = {
    width: isPanelOpen ? DEFAULT_PANEL_WIDTH : 0,
    transition: "width 0.3s cubic-bezier(0.4, 0, 0.2, 1)",
    minWidth: isPanelOpen ? 320 : 0,
    maxWidth: 600,
    overflow: "hidden",
    boxShadow: isPanelOpen ? "rgba(0,0,0,0.1) 0px 0px 16px" : "none",
    background: "white",
    height: "calc(100vh - 2.75rem)",
    display: "flex",
    flexDirection: "column" as const,
    borderLeft: isPanelOpen ? "1px solid #e5e7eb" : "none",
    position: "sticky" as const,
    top: "2.75rem",
    zIndex: 30,
  };

  /**
   * Handle UI refresh instructions from AI operations
   */
  const handleUIRefresh = async (uiRefresh: any, userMessage: string) => {
    console.log('🔄 UI Refresh - Starting with instructions:', uiRefresh);
    
    try {
      // Handle download instructions first
      if (uiRefresh.triggerDownload && uiRefresh.downloadData) {
        console.log('📥 UI Refresh - Creating download button:', {
          type: uiRefresh.downloadType,
          filename: uiRefresh.downloadFilename,
          dataCount: uiRefresh.downloadData.payees ? uiRefresh.downloadData.payees.length : (uiRefresh.downloadData.categories ? uiRefresh.downloadData.categories.length : 0),
          downloadData: uiRefresh.downloadData
        });
        
        // Instead of automatically triggering download, we'll create a download function
        // that can be called when the user clicks the download button
        const createDownloadFunction = () => {
          try {
            console.log('📥 Download Function - Starting with data:', {
              downloadType: uiRefresh.downloadType,
              downloadData: uiRefresh.downloadData,
              hasPayees: !!uiRefresh.downloadData.payees,
              hasCategories: !!uiRefresh.downloadData.categories,
              payeesCount: uiRefresh.downloadData.payees?.length || 0,
              categoriesCount: uiRefresh.downloadData.categories?.length || 0
            });
            
            let csvData: any[] = [];
            let csvContent: string = '';
            
            if (uiRefresh.downloadType === 'payees' && uiRefresh.downloadData.payees) {
              console.log('📥 Download Function - Processing payees data');
              // Format payee data for CSV export (matching existing exportPayees function)
              csvData = uiRefresh.downloadData.payees.map((payee: any) => ({
                Name: payee.name,
                ID: payee.id,
                Created: payee.created_at ? new Date(payee.created_at).toISOString().split('T')[0] : '',
                Updated: payee.updated_at ? new Date(payee.updated_at).toISOString().split('T')[0] : ''
              }));
            } else if (uiRefresh.downloadType === 'categories' && uiRefresh.downloadData.categories) {
              console.log('📥 Download Function - Processing categories data');
              // Format category data for CSV export (matching existing exportCategories function)
              csvData = uiRefresh.downloadData.categories.map((category: any) => {
                const parentCategory = uiRefresh.downloadData.categories.find((cat: any) => cat.id === category.parent_id);
                return {
                  Name: category.name,
                  Type: category.type,
                  Parent: parentCategory ? parentCategory.name : '',
                  ID: category.id,
                  Created: category.created_at ? new Date(category.created_at).toISOString().split('T')[0] : '',
                  Updated: category.updated_at ? new Date(category.updated_at).toISOString().split('T')[0] : ''
                };
              });
            }
            
            if (csvData.length > 0) {
              // Use Papa.unparse to create CSV content (same as existing UI functions)
              csvContent = Papa.unparse(csvData);
              
              // Create blob and trigger download (same pattern as existing UI functions)
              const blob = new Blob([csvContent], { type: 'text/csv' });
              const url = window.URL.createObjectURL(blob);
              const link = document.createElement('a');
              link.href = url;
              link.download = uiRefresh.downloadFilename || 'download.csv';
              link.style.display = 'none';
              
              // Add to DOM, click, and remove
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
              
              // Clean up the blob URL
              window.URL.revokeObjectURL(url);
              
              console.log('✅ Download triggered successfully');
            } else {
              console.warn('⚠️ No data available for download');
            }
          } catch (error) {
            console.error('❌ Error creating download:', error);
          }
        };
        
        // Store the download function globally so it can be accessed by the download button
        (window as any).aiDownloadFunction = createDownloadFunction;
        
        // Set download instructions for the UI to show the download button
        setDownloadInstructions(uiRefresh);
        
        console.log('✅ UI Refresh - Download button function created and stored');
      }
      
      // Handle search term updates
      if (uiRefresh.searchTerm || uiRefresh.searchTerms) {
        // Use searchTerms if available, otherwise fallback to searchTerm
        const searchTerms = uiRefresh.searchTerms || [uiRefresh.searchTerm];
        const primarySearchTerm = searchTerms[0]; // Use first term for backward compatibility
        
        console.log('🔍 UI Refresh - Setting search terms:', searchTerms);
        console.log('🔍 UI Refresh - Primary search term:', primarySearchTerm);
        
        // Use the searchType from uiRefresh if available, otherwise fallback to operationType
        let searchType = 'payee'; // default
        if (uiRefresh.searchType) {
          searchType = uiRefresh.searchType;
          console.log('🔍 UI Refresh - Using searchType from uiRefresh:', searchType);
        } else if (uiRefresh.operationType) {
          if (uiRefresh.operationType === 'category') {
            searchType = 'category';
          } else if (uiRefresh.operationType === 'payee') {
            searchType = 'payee';
          } else if (uiRefresh.operationType === 'mixed') {
            // For mixed operations, determine based on which data is present
            if (uiRefresh.searchResults?.categories && !uiRefresh.searchResults?.payees) {
              searchType = 'category';
            } else if (uiRefresh.searchResults?.payees && !uiRefresh.searchResults?.categories) {
              searchType = 'payee';
            } else {
              // If both are present, default to category for mixed operations
              searchType = 'category';
            }
          }
          console.log('🔍 UI Refresh - Determined search type from operationType:', searchType);
        }
        
        console.log('🔍 UI Refresh - Final search type:', searchType);
        
        // Update search fields in the categories page
        const searchEvent = new CustomEvent('ai-search-update', {
          detail: {
            searchTerm: primarySearchTerm,
            searchTerms: searchTerms,
            searchType: searchType
          }
        });
        console.log('📡 UI Refresh - Dispatching search event:', searchEvent.detail);
        window.dispatchEvent(searchEvent);
      } else {
        console.log('ℹ️ UI Refresh - No search term to set');
      }

      if (uiRefresh.searchResults) {
        console.log('📊 UI Refresh - Processing search results');
        if (uiRefresh.searchResults.payees) {
          console.log('👥 UI Refresh - Setting payee search results:', uiRefresh.searchResults.payees.length, 'payees');
          setPayees(uiRefresh.searchResults.payees, true);
        }
        if (uiRefresh.searchResults.categories) {
          console.log('📁 UI Refresh - Setting category search results:', uiRefresh.searchResults.categories.length, 'categories');
          setCategories(uiRefresh.searchResults.categories, true);
        }
      } else {
        console.log('🔄 UI Refresh - Refreshing stores');
        if (uiRefresh.refreshPayees) {
          console.log('👥 UI Refresh - Refreshing payees store');
          const { refreshPayees } = usePayeesStore.getState();
          await refreshPayees();
        }
        if (uiRefresh.refreshCategories) {
          console.log('📁 UI Refresh - Refreshing categories store');
          const { refreshCategories } = useCategoriesStore.getState();
          await refreshCategories();
        }
      }

      // Highlight affected items
      if (uiRefresh.highlightPayeeId) {
        console.log('✨ UI Refresh - Highlighting payee:', uiRefresh.highlightPayeeId);
        highlightPayee(uiRefresh.highlightPayeeId);
      }
      
      if (uiRefresh.highlightCategoryId) {
        console.log('✨ UI Refresh - Highlighting category:', uiRefresh.highlightCategoryId);
        highlightCategory(uiRefresh.highlightCategoryId);
      }

      console.log('✅ UI Refresh - Completed successfully');

    } catch (error) {
      console.error('❌ UI Refresh - Error handling UI refresh:', error);
    }
  };

  return (
    <div style={panelStyle}>
      {isPanelOpen && (
        <div className="flex h-full flex-col bg-white shadow-xl font-sans text-xs">
          {/* Header */}
          <div className="px-4 py-6 sm:px-6 bg-gray-50 border-b border-gray-200">
            <div className="flex items-start justify-between">
              <div className="font-semibold leading-6 text-gray-900 text-xs">
                AI Assistant
              </div>
              <div className="ml-3 flex h-7 items-center space-x-2">
                <button
                  type="button"
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500 p-1"
                  onClick={() => setPanelOpen(false)}
                >
                  <span className="sr-only">Close panel</span>
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 bg-white">
            <div className="space-y-4">
              {messages.map((message, index) => (
                <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`rounded-lg px-4 py-3 max-w-[85%] border ${
                      message.role === "user" 
                        ? "bg-white border-gray-200 text-gray-800" 
                        : "bg-gray-50 border-gray-200 text-gray-900"
                    }`}
                  >
                    <div
                      className={`whitespace-pre-line leading-relaxed text-xs ${
                        message.role === "user" ? "font-medium" : "font-normal"
                      }`}
                    >
                      {message.content}
                    </div>
                    {/* Show download button for assistant messages that have download instructions */}
                    {message.role === "assistant" && downloadInstructions && index === messages.length - 1 && (
                      <DownloadButton instructions={downloadInstructions} />
                    )}
                    {/* Enhance the message display to show batch operation results */}
                    {message.role === "assistant" && message.content.includes("✅ Successfully completed all") && (
                      <div className="mt-2 text-xs text-green-600 bg-green-50 p-2 rounded">
                        <strong>Batch Operation Completed</strong>
                      </div>
                    )}
                    {message.role === "assistant" && message.content.includes("⚠️ Completed") && (
                      <div className="mt-2 text-xs text-yellow-600 bg-yellow-50 p-2 rounded">
                        <strong>Partial Success</strong> - Some operations completed successfully
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {isLoading && (
                <div className="flex justify-start">
                  <div className="rounded-lg px-4 py-3 max-w-[85%] border bg-gray-50 border-gray-200 text-gray-900">
                    <div className="whitespace-pre-line leading-relaxed text-xs font-normal">
                      Thinking...
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Functional Input */}
          <div className="border-t border-gray-200 px-4 py-6 sm:px-6 text-xs bg-gray-50">
            <div className="flex space-x-2 items-center">
              <input
                type="text"
                placeholder="Ask me anything..."
                value={inputValue}
                onChange={handleInputChange}
                onKeyPress={handleKeyPress}
                disabled={isLoading}
                className="flex-1 rounded-md border border-gray-300 px-3 py-2 bg-white text-xs"
              />
              <button
                onClick={handleSendMessage}
                disabled={isLoading}
                className="rounded-md bg-blue-600 px-4 py-2 text-white text-xs hover:bg-blue-700 disabled:bg-blue-300"
                aria-label="Send message"
              >
                {isLoading ? "..." : "Send"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}