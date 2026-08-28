import * as FileSystem from "expo-file-system";
import { sanitizeInput } from "@/lib/supabase";
import type { AnalyzedProduct } from "@/types/database";

// ============================================================
// SECURITY: Environment Variables (CIA: Confidentiality)
// ============================================================
const DEEPSEEK_API_KEY = process.env.EXPO_PUBLIC_DEEPSEEK_API_KEY || "";
const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY || "";

// ============================================================
// SECURITY: API Key Validation (CIA: Integrity)
// ============================================================
function validateApiKey(key: string, provider: string): boolean {
  if (!key || typeof key !== "string") {
    return false;
  }

  // Basic format validation
  if (provider === "deepseek" && !key.startsWith("sk-")) {
    return false;
  }

  if (provider === "openai" && !key.startsWith("sk-")) {
    return false;
  }

  // Length validation
  if (key.length < 10 || key.length > 200) {
    return false;
  }

  return true;
}

// ============================================================
// SECURITY: Input Validation (CIA: Integrity)
// ============================================================
function validateImageUri(uri: string): boolean {
  if (!uri || typeof uri !== "string") {
    return false;
  }

  // Check URI format
  if (!uri.startsWith("file://") && !uri.startsWith("content://")) {
    return false;
  }

  // Check for path traversal
  if (uri.includes("..")) {
    return false;
  }

  return true;
}

/**
 * Analyze a product image.
 * Priority: DeepSeek V4 Vision > OpenAI GPT-4o
 */
export async function analyzeProductImage(
  imageUri: string
): Promise<AnalyzedProduct> {
  // INPUT VALIDATION (CIA: Integrity)
  if (!validateImageUri(imageUri)) {
    throw new Error("Invalid image URI");
  }

  // Check API keys are configured
  const hasDeepSeek = validateApiKey(DEEPSEEK_API_KEY, "deepseek");
  const hasOpenAI = validateApiKey(OPENAI_API_KEY, "openai");

  if (hasDeepSeek) {
    return callDeepSeekVision(imageUri);
  }
  if (hasOpenAI) {
    return callOpenAIVision(imageUri);
  }

  throw new Error(
    "No AI API key configured. Set EXPO_PUBLIC_DEEPSEEK_API_KEY or EXPO_PUBLIC_OPENAI_API_KEY in your .env file."
  );
}

// ============================================================
// SECURITY: Response Validation (CIA: Integrity)
// ============================================================
function validateAnalysisResponse(data: any): boolean {
  if (!data || typeof data !== "object") {
    return false;
  }

  // Check required fields
  if (!data.itemName || typeof data.itemName !== "string") {
    return false;
  }

  if (!data.type || typeof data.type !== "string") {
    return false;
  }

  // Validate type is one of allowed values
  const validTypes = ["electronics", "clothing", "grocery", "accessories", "general"];
  if (!validTypes.includes(data.type)) {
    return false;
  }

  // Validate labels is array
  if (!Array.isArray(data.labels)) {
    return false;
  }

  return true;
}

/**
 * Sanitize analysis response (CIA: Integrity)
 */
function sanitizeAnalysisResult(data: any): AnalyzedProduct {
  return {
    itemName: sanitizeInput(String(data.itemName || "unknown_product"))
      .toLowerCase()
      .replace(/[^a-z0-9_\s]/g, "") // Only allow letters, numbers, underscores, spaces
      .replace(/\s+/g, "_") // Replace spaces with underscores
      .substring(0, 100), // Limit length
    type: validTypes.includes(data.type) ? data.type : "general",
    labels: Array.isArray(data.labels)
      ? data.labels
          .map((l: any) => sanitizeInput(String(l)).substring(0, 100))
          .filter((l: string) => l.length > 0)
          .slice(0, 20) // Limit to 20 labels
      : [],
  };
}

// Valid types constant
const validTypes = ["electronics", "clothing", "grocery", "accessories", "general"];

// ─────────────────────────────────────────────
// DeepSeek V4 Flash Vision
// $0.22/1M input tokens off-peak, OpenAI-compatible format
// ─────────────────────────────────────────────
async function callDeepSeekVision(imageUri: string): Promise<AnalyzedProduct> {
  // INPUT VALIDATION (CIA: Integrity)
  if (!validateApiKey(DEEPSEEK_API_KEY, "deepseek")) {
    throw new Error("Invalid DeepSeek API key");
  }

  // SECURITY: Read file with size limit
  const fileInfo = await FileSystem.getInfoAsync(imageUri);
  if (!fileInfo.exists) {
    throw new Error("Image file not found");
  }

  // SECURITY: Check file size (max 5MB for API)
  const maxSize = 5 * 1024 * 1024; // 5MB
  if (fileInfo.size > maxSize) {
    throw new Error("Image too large (max 5MB)");
  }

  const base64 = await FileSystem.readAsStringAsync(imageUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  // SECURITY: Validate base64 data
  if (!base64 || base64.length < 100) {
    throw new Error("Invalid image data");
  }

  // SECURITY: Rate limiting (client-side)
  const now = Date.now();
  const minInterval = 1000; // 1 second between requests

  // Simple in-memory rate limit
  const lastRequestTime = await import("@/lib/supabase").then((m) => {
    const key = "deepseek_last_request";
    const last = (globalThis as any)[key] || 0;
    (globalThis as any)[key] = now;
    return last;
  });

  if (now - lastRequestTime < minInterval) {
    throw new Error("Please wait before making another request");
  }

  const response = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: "deepseek-v4-flash-vision-exp",
      messages: [
        {
          role: "system",
          content: `You are a product identification AI for an inventory management system.
Analyze the product image and extract structured data.

Return ONLY valid JSON (no markdown, no explanation) with this exact schema:
{
  "itemName": "string - product name in lowercase with underscores (e.g. 'oraimo_earphone', 'tecno_spark_10')",
  "type": "string - product category (one of: 'electronics', 'clothing', 'grocery', 'accessories', 'general')",
  "labels": ["string array of visible text labels, brand names, or key features on the product"]
}

Rules:
- itemName must be snake_case, max 3 words
- Be specific: "oraimo_buds_3" not just "earphone"
- Extract ALL visible text as labels
- If you cannot identify the product, return type as "general" with best guess name`,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Identify this product from the image. Return ONLY the JSON.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${base64}`,
                detail: "low",
              },
            },
          ],
        },
      ],
      max_tokens: 300,
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    // SECURITY: Don't expose full error details
    throw new Error("AI analysis failed. Please try again.");
  }

  const data = await response.json();
  const content = data.choices[0]?.message?.content;

  if (!content) {
    throw new Error("No content in AI response");
  }

  // SECURITY: Clean and parse response
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();

  const jsonStr = cleaned
    .replace(/```json?\n?/g, "")
    .replace(/```/g, "")
    .trim();

  // SECURITY: Validate JSON structure
  let result;
  try {
    result = JSON.parse(jsonStr);
  } catch (e) {
    throw new Error("Invalid response format from AI");
  }

  // SECURITY: Validate response structure
  if (!validateAnalysisResponse(result)) {
    throw new Error("Invalid AI response data");
  }

  return sanitizeAnalysisResult(result);
}

// ─────────────────────────────────────────────
// OpenAI GPT-4o Vision (alternative, more expensive)
// ─────────────────────────────────────────────
async function callOpenAIVision(imageUri: string): Promise<AnalyzedProduct> {
  // INPUT VALIDATION (CIA: Integrity)
  if (!validateApiKey(OPENAI_API_KEY, "openai")) {
    throw new Error("Invalid OpenAI API key");
  }

  // SECURITY: Read file with size limit
  const fileInfo = await FileSystem.getInfoAsync(imageUri);
  if (!fileInfo.exists) {
    throw new Error("Image file not found");
  }

  // SECURITY: Check file size (max 5MB for API)
  const maxSize = 5 * 1024 * 1024; // 5MB
  if (fileInfo.size > maxSize) {
    throw new Error("Image too large (max 5MB)");
  }

  const base64 = await FileSystem.readAsStringAsync(imageUri, {
    encoding: FileSystem.EncodingType.Base64,
  });

  // SECURITY: Validate base64 data
  if (!base64 || base64.length < 100) {
    throw new Error("Invalid image data");
  }

  // SECURITY: Rate limiting (client-side)
  const now = Date.now();
  const minInterval = 1000; // 1 second between requests

  // Simple in-memory rate limit
  const lastRequestTime = await import("@/lib/supabase").then((m) => {
    const key = "openai_last_request";
    const last = (globalThis as any)[key] || 0;
    (globalThis as any)[key] = now;
    return last;
  });

  if (now - lastRequestTime < minInterval) {
    throw new Error("Please wait before making another request");
  }

  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        {
          role: "system",
          content: `You are a product identification AI for an inventory management system.
Analyze the product image and extract structured data.

Return ONLY valid JSON (no markdown, no explanation) with this exact schema:
{
  "itemName": "string - product name in lowercase with underscores",
  "type": "string - product category (one of: 'electronics', 'clothing', 'grocery', 'accessories', 'general')",
  "labels": ["string array of visible text labels, brand names, or key features"]
}

Rules:
- itemName must be snake_case, max 3 words
- Be specific: "oraimo_buds_3" not just "earphone"
- Extract ALL visible text as labels
- If you cannot identify the product, return type as "general" with best guess name`,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "Identify this product from the image. Return ONLY the JSON.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/jpeg;base64,${base64}`,
                detail: "high",
              },
            },
          ],
        },
      ],
      max_tokens: 300,
      temperature: 0.1,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    // SECURITY: Don't expose full error details
    throw new Error("AI analysis failed. Please try again.");
  }

  const data = await response.json();
  const content = data.choices[0]?.message?.content;

  if (!content) {
    throw new Error("No content in AI response");
  }

  // SECURITY: Clean and parse response
  const jsonStr = content
    .replace(/```json?\n?/g, "")
    .replace(/```/g, "")
    .trim();

  // SECURITY: Validate JSON structure
  let result;
  try {
    result = JSON.parse(jsonStr);
  } catch (e) {
    throw new Error("Invalid response format from AI");
  }

  // SECURITY: Validate response structure
  if (!validateAnalysisResponse(result)) {
    throw new Error("Invalid AI response data");
  }

  return sanitizeAnalysisResult(result);
}
