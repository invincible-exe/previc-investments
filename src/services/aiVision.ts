import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";
import { sanitizeInput } from "@/lib/supabase";
import type { AnalyzedProduct } from "@/types/database";

// ============================================================
// API Keys
// ============================================================
const GEMINI_API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY || "";
const DEEPSEEK_API_KEY = process.env.EXPO_PUBLIC_DEEPSEEK_API_KEY || "";
const OPENAI_API_KEY = process.env.EXPO_PUBLIC_OPENAI_API_KEY || "";

const validTypes = ["electronics", "clothing", "grocery", "accessories", "general"];

// ============================================================
// Fetch with timeout — prevents AI calls from hanging the UI
// ============================================================
const AI_TIMEOUT_MS = 15_000; // 15 seconds per provider attempt

/**
 * Fetch with a per-request timeout.  If an external `signal` is provided
 * (e.g. from a cancel button) it is respected — the caller can abort early
 * without waiting for the timeout.
 */
async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = AI_TIMEOUT_MS,
  externalSignal?: AbortSignal | null
): Promise<Response> {
  const controller = new AbortController();

  // If the caller already aborted, bail immediately
  if (externalSignal?.aborted) {
    controller.abort();
    throw new DOMException("Aborted", "AbortError");
  }

  // Wire the external signal to our controller so caller-initiated abort works
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort);

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}

// ============================================================
// Validation helpers
// ============================================================
function validateImageUri(uri: string): boolean {
  if (!uri || typeof uri !== "string") return false;
  if (!uri.startsWith("file://") && !uri.startsWith("content://")) return false;
  if (uri.includes("..")) return false;
  return true;
}

function validateAnalysisResponse(data: any): boolean {
  if (!data || typeof data !== "object") return false;
  if (!data.itemName || typeof data.itemName !== "string") return false;
  if (!data.type || typeof data.type !== "string") return false;
  if (!validTypes.includes(data.type)) return false;
  if (!Array.isArray(data.labels)) return false;
  return true;
}

function sanitizeAnalysisResult(data: any): AnalyzedProduct {
  return {
    itemName: sanitizeInput(String(data.itemName || "unknown_product"))
      .toLowerCase()
      .replace(/[^a-z0-9_\s]/g, "")
      .replace(/\s+/g, "_")
      .substring(0, 100),
    type: validTypes.includes(data.type) ? data.type : "general",
    labels: Array.isArray(data.labels)
      ? data.labels
          .map((l: any) => sanitizeInput(String(l)).substring(0, 100))
          .filter((l: string) => l.length > 0)
          .slice(0, 20)
      : [],
    barcodes: Array.isArray(data.barcodes)
      ? data.barcodes
          .map((b: any) => String(b).replace(/[^0-9]/g, ""))
          .filter((b: string) => b.length >= 6 && b.length <= 15)
          .slice(0, 5)
      : [],
  };
}

// ============================================================
// Receipt/M-Pesa analysis — extracts amount from payment screenshots
// ============================================================
export interface ReceiptAnalysis {
  amount: number;
  recipient: string;
  transactionId: string;
  date: string;
  rawText: string;
}

const RECEIPT_PROMPT = `You are a payment receipt reader for an inventory system.
Analyze this image which is likely an M-Pesa payment confirmation, bank receipt, or payment screenshot.

Extract the payment details and return ONLY valid JSON with this schema:
{
  "amount": number - the payment amount in KES (e.g. 150, 2500). If you see "KES" or "Ksh" followed by a number, use that. Use 0 if no amount is found.
  "recipient": "string" - the recipient name or business name if visible, otherwise empty string
  "transactionId": "string" - transaction reference/ID if visible, otherwise empty string
  "date": "string" - the transaction date if visible, otherwise empty string
  "rawText": "string" - any other text visible on the receipt (brief summary)
}

Rules:
- Look for numbers near "KES", "Ksh", "Amount", "Total", "Paid"
- The amount should be a number without commas (e.g. 1500, not 1,500)
- If you cannot read the amount, return amount as 0
- Return ONLY the JSON, no markdown, no explanation`;

async function callGeminiForReceipt(imageUri: string, signal?: AbortSignal | null): Promise<ReceiptAnalysis> {
  const base64 = await readImageAsBase64(imageUri);

  const response = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: RECEIPT_PROMPT },
              {
                inline_data: {
                  mime_type: "image/jpeg",
                  data: base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 512,
          temperature: 0.1,
        },
      }),
    },
    AI_TIMEOUT_MS,
    signal
  );

  if (!response.ok) throw new Error("Gemini receipt analysis failed");

  const data = await response.json();
  const parts = data.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((p: any) => p.text && !p.thought);
  const content = textPart?.text;

  if (!content) throw new Error("No content in Gemini receipt response");

  let cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/```[\w]*\n?/g, "")
    .replace(/```/g, "")
    .trim();

  let result;
  try {
    result = JSON.parse(cleaned);
  } catch {
    const braceStart = cleaned.indexOf("{");
    const braceEnd = cleaned.lastIndexOf("}");
    if (braceStart !== -1 && braceEnd > braceStart) {
      result = JSON.parse(cleaned.substring(braceStart, braceEnd + 1));
    } else {
      throw new Error("Could not parse receipt data");
    }
  }

  return {
    amount: typeof result.amount === "number" ? result.amount : 0,
    recipient: String(result.recipient || ""),
    transactionId: String(result.transactionId || ""),
    date: String(result.date || ""),
    rawText: String(result.rawText || ""),
  };
}

async function callDeepSeekForReceipt(imageUri: string, signal?: AbortSignal | null): Promise<ReceiptAnalysis> {
  const base64 = await readImageAsBase64(imageUri);

  const response = await fetchWithTimeout("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: "deepseek-v4-flash-vision-exp",
      messages: [
        { role: "system", content: RECEIPT_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Read the payment amount from this receipt. Return ONLY the JSON." },
            {
              type: "image_url",
              image_url: { url: `data:image/jpeg;base64,${base64}`, detail: "low" },
            },
          ],
        },
      ],
      max_tokens: 512,
      temperature: 0.1,
    }),
  }, AI_TIMEOUT_MS, signal);

  if (!response.ok) throw new Error("DeepSeek receipt analysis failed");

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("No content in DeepSeek receipt response");

  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const jsonStr = cleaned.replace(/```json?\n?/g, "").replace(/```/g, "").trim();

  const result = JSON.parse(jsonStr);
  return {
    amount: typeof result.amount === "number" ? result.amount : 0,
    recipient: String(result.recipient || ""),
    transactionId: String(result.transactionId || ""),
    date: String(result.date || ""),
    rawText: String(result.rawText || ""),
  };
}

export async function analyzeReceiptImage(
  imageUri: string,
  signal?: AbortSignal | null
): Promise<ReceiptAnalysis> {
  if (!validateImageUri(imageUri)) {
    throw new Error("Invalid image URI");
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  if (GEMINI_API_KEY) {
    try {
      return await callGeminiForReceipt(imageUri, signal);
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      console.warn("Gemini receipt analysis failed, trying fallback:", err.message);
    }
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  if (DEEPSEEK_API_KEY) {
    try {
      return await callDeepSeekForReceipt(imageUri, signal);
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      console.warn("DeepSeek receipt analysis failed, trying fallback:", err.message);
    }
  }

  // No API key available — return zero amount so the user can enter manually
  return { amount: 0, recipient: "", transactionId: "", date: "", rawText: "" };
}
async function readImageAsBase64(imageUri: string): Promise<string> {
  // Resize and compress before encoding for faster API calls
  // 480px width keeps image recognizable while reducing base64 size ~40% vs 600px
  const manipulated = await ImageManipulator.manipulateAsync(
    imageUri,
    [{ resize: { width: 480 } }],
    {
      compress: 0.45,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    }
  );

  const base64 = manipulated.base64;
  if (!base64 || base64.length < 100) throw new Error("Invalid image data");

  return base64;
}

// ============================================================
// System prompt (shared across all providers)
// ============================================================
const SYSTEM_PROMPT = `You are a product identification AI for an inventory management system.
Analyze the product image and extract structured data.

Return ONLY valid JSON (no markdown, no explanation) with this exact schema:
{
  "itemName": "string - product name in lowercase with underscores (e.g. 'oraimo_earphone', 'tecno_spark_10')",
  "type": "string - product category (one of: 'electronics', 'clothing', 'grocery', 'accessories', 'general')",
  "labels": ["string array of visible text labels, brand names, or key features on the product"],
  "barcodes": ["string array of any barcode numbers visible on the product packaging. Look for EAN-13, UPC-A, Code 128, or QR code numbers. Only include actual numeric barcode sequences, not random numbers."]
}

Rules:
- itemName must be snake_case, max 3 words
- Be specific: "oraimo_buds_3" not just "earphone"
- Extract ALL visible text as labels
- If you see a barcode on the packaging, extract the numeric sequence (usually 8-13 digits)
- Barcodes are typically printed below a barcode pattern (vertical lines) on the back or bottom of packaging
- If no barcode is visible, return barcodes as an empty array []
- If you cannot identify the product, return type as "general" with best guess name`;

// ============================================================
// Main entry point — tries providers in order: Gemini > DeepSeek > OpenAI
// ============================================================
export async function analyzeProductImage(
  imageUri: string,
  signal?: AbortSignal | null
): Promise<AnalyzedProduct> {
  if (!validateImageUri(imageUri)) {
    throw new Error("Invalid image URI");
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  // Try Gemini first (free tier)
  if (GEMINI_API_KEY) {
    try {
      return await callGeminiVision(imageUri, signal);
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      console.warn("Gemini failed, trying fallback:", err.message);
    }
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  // Try DeepSeek (cheap, requires credits)
  if (DEEPSEEK_API_KEY) {
    try {
      return await callDeepSeekVision(imageUri, signal);
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      console.warn("DeepSeek failed, trying fallback:", err.message);
    }
  }

  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  // Try OpenAI (expensive)
  if (OPENAI_API_KEY) {
    try {
      return await callOpenAIVision(imageUri, signal);
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      console.warn("OpenAI failed:", err.message);
    }
  }

  throw new Error(
    "No AI API key configured. Add EXPO_PUBLIC_GEMINI_API_KEY (free) to your .env file.\nGet one at https://aistudio.google.com/apikey"
  );
}

// ============================================================
// Google Gemini (free tier — gemini-2.0-flash)
// ============================================================
async function callGeminiVision(imageUri: string, signal?: AbortSignal | null): Promise<AnalyzedProduct> {
  const base64 = await readImageAsBase64(imageUri);

  const response = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": GEMINI_API_KEY,
      },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              { text: SYSTEM_PROMPT + "\n\nIdentify this product from the image. Return ONLY the JSON." },
              {
                inline_data: {
                  mime_type: "image/jpeg",
                  data: base64,
                },
              },
            ],
          },
        ],
        generationConfig: {
          maxOutputTokens: 1024,
          temperature: 0.1,
          thinkingConfig: {
            includeThoughts: false,
          },
        },
      }),
    },
    AI_TIMEOUT_MS,
    signal
  );

  if (!response.ok) {
    const err = await response.text();
    console.error("Gemini API error:", err);
    throw new Error("Gemini analysis failed");
  }

  const data = await response.json();
  // Gemini 3.x returns multiple parts; skip any 'thought' parts, grab the actual text
  const parts = data.candidates?.[0]?.content?.parts || [];
  const textPart = parts.find((p: any) => p.text && !p.thought);
  const content = textPart?.text;

  if (!content) {
    throw new Error("No content in Gemini response");
  }

  // Strip <think> blocks and markdown code fences
  let cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/```[\w]*\n?/g, "")    // remove ```json\n or ```\n lines
    .replace(/```/g, "")              // remove bare ```
    .trim();

  // Try direct parse first
  let result;
  try {
    result = JSON.parse(cleaned);
  } catch {
    // Fallback: extract the first { ... } JSON object from the text
    const braceStart = cleaned.indexOf("{");
    const braceEnd = cleaned.lastIndexOf("}");
    if (braceStart !== -1 && braceEnd > braceStart) {
      try {
        result = JSON.parse(cleaned.substring(braceStart, braceEnd + 1));
      } catch {
        throw new Error("Invalid response format from Gemini");
      }
    } else {
      throw new Error("Invalid response format from Gemini");
    }
  }

  if (!validateAnalysisResponse(result)) {
    throw new Error("Invalid Gemini response data");
  }

  return sanitizeAnalysisResult(result);
}

// ============================================================
// DeepSeek V4 Flash Vision (requires credits)
// ============================================================
async function callDeepSeekVision(imageUri: string, signal?: AbortSignal | null): Promise<AnalyzedProduct> {
  const base64 = await readImageAsBase64(imageUri);

  const response = await fetchWithTimeout("https://api.deepseek.com/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${DEEPSEEK_API_KEY}`,
    },
    body: JSON.stringify({
      model: "deepseek-v4-flash-vision-exp",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Identify this product from the image. Return ONLY the JSON." },
            {
              type: "image_url",
              image_url: { url: `data:image/jpeg;base64,${base64}`, detail: "low" },
            },
          ],
        },
      ],
      max_tokens: 1024,
      temperature: 0.1,
    }),
  }, AI_TIMEOUT_MS, signal);

  if (!response.ok) {
    const err = await response.text();
    console.error("DeepSeek API error:", err);
    throw new Error("DeepSeek analysis failed");
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("No content in DeepSeek response");

  const cleaned = content.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  const jsonStr = cleaned.replace(/```json?\n?/g, "").replace(/```/g, "").trim();

  let result;
  try {
    result = JSON.parse(jsonStr);
  } catch {
    throw new Error("Invalid response format from DeepSeek");
  }

  if (!validateAnalysisResponse(result)) {
    throw new Error("Invalid DeepSeek response data");
  }

  return sanitizeAnalysisResult(result);
}

// ============================================================
// OpenAI GPT-4o (most expensive)
// ============================================================
async function callOpenAIVision(imageUri: string, signal?: AbortSignal | null): Promise<AnalyzedProduct> {
  const base64 = await readImageAsBase64(imageUri);

  const response = await fetchWithTimeout("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`,
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: [
            { type: "text", text: "Identify this product from the image. Return ONLY the JSON." },
            {
              type: "image_url",
              image_url: { url: `data:image/jpeg;base64,${base64}`, detail: "high" },
            },
          ],
        },
      ],
      max_tokens: 1024,
      temperature: 0.1,
    }),
  }, AI_TIMEOUT_MS, signal);

  if (!response.ok) {
    const err = await response.text();
    console.error("OpenAI API error:", err);
    throw new Error("OpenAI analysis failed");
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("No content in OpenAI response");

  const jsonStr = content.replace(/```json?\n?/g, "").replace(/```/g, "").trim();

  let result;
  try {
    result = JSON.parse(jsonStr);
  } catch {
    throw new Error("Invalid response format from OpenAI");
  }

  if (!validateAnalysisResponse(result)) {
    throw new Error("Invalid OpenAI response data");
  }

  return sanitizeAnalysisResult(result);
}
