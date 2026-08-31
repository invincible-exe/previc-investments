import { supabase, sanitizeInput } from "@/lib/supabase";
import * as FileSystem from "expo-file-system/legacy";
import * as ImageManipulator from "expo-image-manipulator";

const BUCKET_NAME = "sale-proofs";
const INVENTORY_BUCKET = "inventory-images";

// ============================================================
// SECURITY: File Validation (CIA: Integrity)
// ============================================================

/**
 * Validate file before upload (Defense in Depth)
 * @param fileUri - File URI to validate
 * @returns validation result
 */
function validateFile(fileUri: string): { valid: boolean; error?: string } {
  if (!fileUri || typeof fileUri !== "string") {
    return { valid: false, error: "Invalid file URI" };
  }

  // Check file extension
  const validExtensions = [".jpg", ".jpeg", ".png", ".webp"];
  const hasValidExtension = validExtensions.some((ext) =>
    fileUri.toLowerCase().endsWith(ext)
  );

  if (!hasValidExtension) {
    return {
      valid: false,
      error: "Invalid file type. Only JPG, PNG, and WebP are allowed.",
    };
  }

  // Check file path length (prevent path traversal)
  if (fileUri.length > 500) {
    return { valid: false, error: "File path too long" };
  }

  // Check for suspicious patterns
  const suspiciousPatterns = [
    /\.\.\//, // Path traversal
    /\/etc\//, // System files
    /\/proc\//, // Process files
    /~\//, // Home directory
  ];

  for (const pattern of suspiciousPatterns) {
    if (pattern.test(fileUri)) {
      return { valid: false, error: "Invalid file path" };
    }
  }

  return { valid: true };
}

/**
 * Validate filename (CIA: Integrity)
 * @param filename - Filename to validate
 * @returns sanitized filename
 */
function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9_\-.]/g, "_") // Replace special chars
    .replace(/_{2,}/g, "_") // Replace multiple underscores
    .substring(0, 100); // Limit length
}

// ============================================================
// Storage Functions
// ============================================================

/**
 * Ensure the storage bucket exists (run once during setup).
 */
export async function ensureBucketExists(): Promise<void> {
  try {
    const { data: buckets } = await supabase.storage.listBuckets();
    const exists = buckets?.some((b) => b.name === BUCKET_NAME);

    if (!exists) {
      const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
        public: true,
        fileSizeLimit: 10 * 1024 * 1024, // 10MB
        allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
      });

      if (error && !error.message.includes("already exists")) {
        console.error("Bucket creation error:", error);
      }
    }
  } catch (error) {
    console.error("Bucket check error:", error);
  }
}

/**
 * Compress and resize an image for upload.
 * This prevents OOM crashes from converting large camera photos to base64.
 */
async function compressImageForUpload(imageUri: string): Promise<string> {
  const manipulated = await ImageManipulator.manipulateAsync(
    imageUri,
    [{ resize: { width: 1200 } }],
    {
      compress: 0.7,
      format: ImageManipulator.SaveFormat.JPEG,
    }
  );
  return manipulated.uri;
}

/**
 * Upload a proof image to Supabase Storage.
 * Returns the public URL of the uploaded image.
 */
export async function uploadProofImage(
  imageUri: string,
  sellerId: string
): Promise<{ url: string; error?: string }> {
  // INPUT VALIDATION (CIA: Integrity)
  if (!sellerId || typeof sellerId !== "string") {
    return { url: "", error: "Invalid seller ID" };
  }

  // Validate UUID format
  const uuidRegex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(sellerId)) {
    return { url: "", error: "Invalid seller ID format" };
  }

  // Validate file
  const fileValidation = validateFile(imageUri);
  if (!fileValidation.valid) {
    return { url: "", error: fileValidation.error };
  }

  try {
    // Compress image before upload to prevent OOM from large base64 strings
    const compressedUri = await compressImageForUpload(imageUri);

    // Generate unique filename (sanitized)
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const filename = sanitizeFilename(`${timestamp}_${randomStr}.jpg`);
    const path = `proofs/${sellerId}/${filename}`;

    // Read file as base64
    const base64 = await FileSystem.readAsStringAsync(compressedUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    // SECURITY: Validate base64 data
    if (!base64 || base64.length < 100) {
      return { url: "", error: "Invalid image data" };
    }

    // SECURITY: Check file size (base64 is ~33% larger than original)
    const estimatedSize = (base64.length * 3) / 4;
    const maxSize = 10 * 1024 * 1024; // 10MB
    if (estimatedSize > maxSize) {
      return { url: "", error: "File too large (max 10MB)" };
    }

    // Convert base64 to ArrayBuffer
    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from(BUCKET_NAME)
      .upload(path, bytes, {
        contentType: "image/jpeg",
        upsert: false,
      });

    if (error) {
      return { url: "", error: error.message };
    }

    // Get public URL
    const { data: urlData } = supabase.storage
      .from(BUCKET_NAME)
      .getPublicUrl(data.path);

    // SECURITY: Validate URL
    if (!urlData.publicUrl.startsWith("https://")) {
      return { url: "", error: "Invalid URL format" };
    }

    return { url: urlData.publicUrl };
  } catch (error: any) {
    return { url: "", error: error.message || "Upload failed" };
  }
}

/**
 * Delete a proof image from storage.
 */
export async function deleteProofImage(path: string): Promise<void> {
  // INPUT VALIDATION (CIA: Integrity)
  if (!path || typeof path !== "string") {
    console.error("Invalid path for deletion");
    return;
  }

  // SECURITY: Prevent path traversal
  if (path.includes("..") || path.includes("/etc/")) {
    console.error("Invalid path detected");
    return;
  }

  try {
    await supabase.storage.from(BUCKET_NAME).remove([path]);
  } catch (error) {
    console.error("Delete error:", error);
  }
}

/**
 * Upload an inventory item image to Supabase Storage.
 * Returns the public URL of the uploaded image.
 */
export async function uploadInventoryImage(
  imageUri: string
): Promise<{ url: string; error?: string }> {
  const fileValidation = validateFile(imageUri);
  if (!fileValidation.valid) {
    return { url: "", error: fileValidation.error };
  }

  try {
    // Compress image before upload to prevent OOM from large base64 strings
    const compressedUri = await compressImageForUpload(imageUri);

    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const filename = sanitizeFilename(`inv_${timestamp}_${randomStr}.jpg`);
    const path = `items/${filename}`;

    const base64 = await FileSystem.readAsStringAsync(compressedUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!base64 || base64.length < 100) {
      return { url: "", error: "Invalid image data" };
    }

    const estimatedSize = (base64.length * 3) / 4;
    const maxSize = 10 * 1024 * 1024;
    if (estimatedSize > maxSize) {
      return { url: "", error: "File too large (max 10MB)" };
    }

    const binaryString = atob(base64);
    const bytes = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }

    const { data, error } = await supabase.storage
      .from(INVENTORY_BUCKET)
      .upload(path, bytes, {
        contentType: "image/jpeg",
        upsert: false,
      });

    if (error) {
      return { url: "", error: error.message };
    }

    const { data: urlData } = supabase.storage
      .from(INVENTORY_BUCKET)
      .getPublicUrl(data.path);

    if (!urlData.publicUrl.startsWith("https://")) {
      return { url: "", error: "Invalid URL format" };
    }

    return { url: urlData.publicUrl };
  } catch (error: any) {
    return { url: "", error: error.message || "Upload failed" };
  }
}

/**
 * Get file size estimate (for UI display)
 * @param base64Data - Base64 encoded data
 * @returns estimated file size in bytes
 */
export function estimateFileSize(base64Data: string): number {
  return Math.ceil((base64Data.length * 3) / 4);
}

/**
 * Format file size for display
 * @param bytes - File size in bytes
 * @returns formatted string
 */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
