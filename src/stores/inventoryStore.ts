import { create } from "zustand";
import { supabase, sanitizeInput } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { uploadProofImage } from "@/services/storage";
import {
  cacheInventory,
  getCachedInventory,
  getStaleInventory,
  cacheProofs,
  getCachedProofs,
  getStaleProofs,
  isOnline,
  addToPendingSync,
} from "@/services/offlineCache";
import { sendLowStockAlert, sendPendingSaleNotification, sendSaleApprovedNotification, sendSaleRejectedNotification } from "@/services/notifications";
import type { InventoryItem, SalesProof } from "@/types/database";

interface InventoryState {
  items: InventoryItem[];
  proofs: SalesProof[];
  loading: boolean;
  error: string | null;
  isOfflineMode: boolean;
  pendingSyncCount: number;

  fetchInventory: (shopId: string) => Promise<void>;
  fetchAllInventory: () => Promise<void>;
  upsertItem: (
    shopId: string,
    itemName: string,
    type: string,
    tags?: string[],
    quantity?: number,
    imageUrl?: string | null,
    price?: number
  ) => Promise<{ success: boolean; item?: InventoryItem; error?: string }>;
  deductItem: (
    inventoryId: string,
    localProofUri: string,
    salePrice?: number
  ) => Promise<{ success: boolean; error?: string }>;
  fetchPendingProofs: () => Promise<void>;
  updateProofStatus: (
    proofId: string,
    status: "approved" | "rejected"
  ) => Promise<void>;
  fetchSellerProofs: (sellerId: string) => Promise<void>;
  deleteProof: (proofId: string) => Promise<{ success: boolean; error?: string }>;
  syncPendingActions: () => Promise<void>;
  updateItem: (
    itemId: string,
    updates: { item_name?: string; type?: string; quantity?: number; price?: number; image_url?: string | null }
  ) => Promise<{ success: boolean; error?: string }>;
  deleteItem: (itemId: string) => Promise<{ success: boolean; error?: string }>;
  subscribeToInventory: (shopId: string) => void;
  unsubscribeFromInventory: () => void;
}

// Keep a reference to the current channel outside the store
let inventoryChannel: any = null;

export const useInventoryStore = create<InventoryState>((set, get) => ({
  items: [],
  proofs: [],
  loading: false,
  error: null,
  isOfflineMode: false,
  pendingSyncCount: 0,

  fetchInventory: async (shopId: string) => {
    // INPUT VALIDATION (CIA: Integrity)
    if (!shopId || typeof shopId !== "string") {
      set({ error: "Invalid shop ID" });
      return;
    }

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(shopId)) {
      set({ error: "Invalid shop ID format" });
      return;
    }

    set({ loading: true, error: null });

    try {
      const online = await isOnline();

      if (!online) {
        // Offline: try stale cache first
        const staleData = await getStaleInventory();
        if (staleData) {
          const filtered = staleData.filter((item) => item.shop_id === shopId);
          set({ items: filtered, isOfflineMode: true, loading: false });
          return;
        }
        set({ error: "No cached data available", loading: false });
        return;
      }

      // Online: fetch from Supabase
      const { data, error } = await supabase
        .from("inventory")
        .select("*")
        .eq("shop_id", shopId)
        .order("item_name");

      if (error) throw error;

      const items = data as InventoryItem[];
      set({ items, isOfflineMode: false });

      // Cache for offline use
      const allCached = await getStaleInventory();
      const otherShopItems = (allCached || []).filter((i) => i.shop_id !== shopId);
      await cacheInventory([...otherShopItems, ...items]);

      // Check for low stock and send notifications
      for (const item of items) {
        if (item.quantity <= 5 && item.quantity > 0) {
          const { profile } = useAuthStore.getState();
          // Send notification if item just hit low stock
          await sendLowStockAlert(item.item_name, item.quantity, profile?.full_name || "your shop");
        }
      }
    } catch (error: any) {
      // Fallback to cache on network error
      const staleData = await getStaleInventory();
      if (staleData) {
        const filtered = staleData.filter((item) => item.shop_id === shopId);
        set({ items: filtered, isOfflineMode: true, error: null });
      } else {
        set({ error: error.message });
      }
    } finally {
      set({ loading: false });
    }
  },

  fetchAllInventory: async () => {
    set({ loading: true, error: null });

    try {
      const online = await isOnline();

      if (!online) {
        const staleData = await getStaleInventory();
        if (staleData) {
          set({ items: staleData, isOfflineMode: true, loading: false });
          return;
        }
        set({ error: "No cached data available", loading: false });
        return;
      }

      const { data, error } = await supabase
        .from("inventory")
        .select("*, shops(name)")
        .order("item_name");

      if (error) throw error;

      const items = data as InventoryItem[];
      set({ items, isOfflineMode: false });
      await cacheInventory(items);
    } catch (error: any) {
      const staleData = await getStaleInventory();
      if (staleData) {
        set({ items: staleData, isOfflineMode: true, error: null });
      } else {
        set({ error: error.message });
      }
    } finally {
      set({ loading: false });
    }
  },

  upsertItem: async (shopId, itemName, type, tags = [], quantity = 1, imageUrl = null, price = 0) => {
    const sanitizedItemName = sanitizeInput(itemName);
    const sanitizedType = sanitizeInput(type);

    if (!sanitizedItemName || sanitizedItemName.length < 1) {
      return { success: false, error: "Item name is required" };
    }
    if (sanitizedItemName.length > 200) {
      return { success: false, error: "Item name must be 200 characters or less" };
    }
    if (!shopId || typeof shopId !== "string") {
      return { success: false, error: "Invalid shop ID" };
    }

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(shopId)) {
      return { success: false, error: "Invalid shop ID format" };
    }

    const validTypes = ["electronics", "clothing", "grocery", "accessories", "general"];
    if (!validTypes.includes(sanitizedType)) {
      return { success: false, error: "Invalid item type" };
    }

    if (!Array.isArray(tags)) {
      return { success: false, error: "Tags must be an array" };
    }
    if (tags.length > 20) {
      return { success: false, error: "Maximum 20 tags allowed" };
    }

    const sanitizedTags = tags.map((tag) => sanitizeInput(String(tag)).substring(0, 50));

    // Validate quantity
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999999) {
      return { success: false, error: "Quantity must be between 1 and 999999" };
    }

    const online = await isOnline();

    if (!online) {
      // Queue for sync when back online
      await addToPendingSync({
        type: "upsert_item",
        payload: { shopId, itemName: sanitizedItemName, type: sanitizedType, tags: sanitizedTags, quantity, price },
      });

      // Optimistically update local cache
      const cached = await getStaleInventory() || [];
      const existing = cached.find(
        (i) => i.shop_id === shopId && i.item_name === sanitizedItemName
      );
      let updatedItems: InventoryItem[];
      if (existing) {
        updatedItems = cached.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + quantity, price: price || i.price } : i
        );
      } else {
        const newItem: InventoryItem = {
          id: `offline_${Date.now()}`,
          shop_id: shopId,
          item_name: sanitizedItemName,
          type: sanitizedType,
          quantity: quantity,
          price: price,
          tags: sanitizedTags,
          image_url: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        updatedItems = [...cached, newItem];
      }
      await cacheInventory(updatedItems);
      set({ items: updatedItems.filter((i) => i.shop_id === shopId), isOfflineMode: true });

      return { success: true };
    }

    try {
      const { data, error } = await supabase.rpc("upsert_inventory", {
        p_shop_id: shopId,
        p_item_name: sanitizedItemName,
        p_type: sanitizedType,
        p_tags: sanitizedTags,
        p_quantity: quantity,
        p_image_url: imageUrl,
        p_price: price,
      });

      if (error) throw error;

      // Optimistic local update instead of full re-fetch for instant UI feedback
      const newItem = data as InventoryItem;
      if (newItem && newItem.id) {
        set((state) => {
          const existing = state.items.find(
            (i) => i.shop_id === shopId && i.item_name === sanitizedItemName
          );
          if (existing) {
            // Update existing item in-place
            return {
              items: state.items.map((i) =>
                i.id === existing.id
                  ? { ...i, quantity: i.quantity + quantity, price: price || i.price, image_url: imageUrl || i.image_url, updated_at: new Date().toISOString() }
                  : i
              ),
            };
          }
          // Add new item to local state
          return { items: [...state.items, newItem] };
        });
      }

      // Background refresh to stay in sync with server (non-blocking)
      get().fetchInventory(shopId).catch(() => {});

      return { success: true, item: newItem };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  deductItem: async (inventoryId, localProofUri, salePrice = 0) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!inventoryId || !uuidRegex.test(inventoryId)) {
      return { success: false, error: "Invalid inventory ID" };
    }
    if (!localProofUri || typeof localProofUri !== "string") {
      return { success: false, error: "Proof image is required" };
    }

    const online = await isOnline();

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) throw new Error("Not authenticated");

      if (!online) {
        // Queue the deduct for sync
        await addToPendingSync({
          type: "deduct_item",
          payload: { inventoryId, sellerId: user.id, proofUri: localProofUri, salePrice },
        });

        // Optimistically decrement in cache
        const cached = await getStaleInventory() || [];
        const updated = cached.map((i) =>
          i.id === inventoryId ? { ...i, quantity: Math.max(0, i.quantity - 1) } : i
        );
        await cacheInventory(updated);

        const { profile } = useAuthStore.getState();
        if (profile?.shop_id) {
          set({ items: updated.filter((i) => i.shop_id === profile.shop_id) });
        }
        set({ isOfflineMode: true });

        return { success: true };
      }

      // Online: upload proof image to Supabase Storage
      let proofUrl = "";
      let uploadError = "";

      // Try upload up to 2 times
      for (let attempt = 0; attempt < 2; attempt++) {
        const result = await uploadProofImage(localProofUri, user.id);
        if (result.url) {
          proofUrl = result.url;
          break;
        }
        uploadError = result.error || "Upload failed";
        console.warn(`Upload attempt ${attempt + 1} failed:`, uploadError);
      }

      if (!proofUrl || !proofUrl.startsWith("http")) {
        return {
          success: false,
          error: `Failed to upload proof image: ${uploadError}. Please check your internet connection and try again.`,
        };
      }

      const finalUrl = proofUrl;

      const { data, error } = await supabase.rpc("deduct_inventory", {
        p_inventory_id: inventoryId,
        p_seller_id: user.id,
        p_proof_url: finalUrl,
        p_sale_price: salePrice,
      });

      if (error) throw error;

      // Optimistic local decrement for instant UI feedback
      set((state) => ({
        items: state.items.map((i) =>
          i.id === inventoryId
            ? { ...i, quantity: Math.max(0, i.quantity - 1), updated_at: new Date().toISOString() }
            : i
        ),
      }));

      // Background refresh (non-blocking)
      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        get().fetchInventory(profile.shop_id).catch(() => {});
      }

      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  fetchPendingProofs: async () => {
    set({ loading: true });

    try {
      const online = await isOnline();

      if (!online) {
        const staleData = await getStaleProofs();
        if (staleData) {
          const pending = staleData.filter((p) => p.status === "pending_review");
          set({ proofs: pending, isOfflineMode: true, loading: false });
          return;
        }
        set({ loading: false });
        return;
      }

      // Use SECURITY DEFINER function to bypass RLS join issues
      const { data, error } = await supabase.rpc("get_pending_proofs");

      if (error) {
        // Fallback: try direct query
        console.warn("RPC failed, trying direct query:", error.message);
        const { data: fallback, error: fallbackError } = await supabase
          .from("sales_proof")
          .select("*, inventory(*), seller:users(full_name, role)")
          .eq("status", "pending_review")
          .order("created_at", { ascending: false });
        if (fallbackError) throw fallbackError;
        const proofs = fallback as SalesProof[];
        set({ proofs, isOfflineMode: false });
        await cacheProofs(proofs);
        return;
      }

      const proofs = (data || []).map((row: any) => ({
        id: row.id,
        inventory_id: row.inventory_id,
        seller_id: row.seller_id,
        proof_url: row.proof_url,
        status: row.status,
        sale_price: row.sale_price,
        notes: row.notes,
        reviewed_by: row.reviewed_by,
        reviewed_at: row.reviewed_at,
        created_at: row.created_at,
        inventory: { item_name: row.item_name, type: row.item_type, price: row.item_price },
        seller: { full_name: row.seller_name, role: row.seller_role },
      })) as SalesProof[];
      set({ proofs, isOfflineMode: false });
      await cacheProofs(proofs);
    } catch (error: any) {
      const staleData = await getStaleProofs();
      if (staleData) {
        const pending = staleData.filter((p) => p.status === "pending_review");
        set({ proofs: pending, isOfflineMode: true });
      } else {
        set({ error: error.message });
      }
    } finally {
      set({ loading: false });
    }
  },

  updateProofStatus: async (proofId, status) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!proofId || !uuidRegex.test(proofId)) {
      set({ error: "Invalid proof ID" });
      return;
    }

    if (!["approved", "rejected"].includes(status)) {
      set({ error: "Invalid status" });
      return;
    }

    const online = await isOnline();

    if (!online) {
      await addToPendingSync({
        type: "update_proof",
        payload: { proofId, status },
      });

      // Optimistically update local cache — change status, don't remove
      set((state) => ({
        proofs: state.proofs.map((p) =>
          p.id === proofId ? { ...p, status, reviewed_at: new Date().toISOString() } : p
        ),
      }));

      // Send notification locally
      if (status === "approved") {
        await sendSaleApprovedNotification("Item", "Seller");
      } else {
        await sendSaleRejectedNotification("Item", "Seller");
      }

      // Remove from list after 2 seconds so manager sees the status change
      setTimeout(() => {
        set((state) => ({
          proofs: state.proofs.filter((p) => p.id !== proofId),
        }));
      }, 2000);

      return;
    }

    try {
      const { error } = await supabase
        .from("sales_proof")
        .update({ status, reviewed_at: new Date().toISOString() })
        .eq("id", proofId);

      if (error) throw error;

      // Update status locally — don't remove immediately
      set((state) => ({
        proofs: state.proofs.map((p) =>
          p.id === proofId ? { ...p, status, reviewed_at: new Date().toISOString() } : p
        ),
      }));

      // Send notification
      if (status === "approved") {
        await sendSaleApprovedNotification("Item", "Seller");
      } else {
        await sendSaleRejectedNotification("Item", "Seller");
      }

      // Remove from list after 2 seconds so manager sees the status change
      setTimeout(() => {
        set((state) => ({
          proofs: state.proofs.filter((p) => p.id !== proofId),
        }));
      }, 2000);
    } catch (error: any) {
      set({ error: error.message });
    }
  },

  deleteProof: async (proofId: string) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!proofId || !uuidRegex.test(proofId)) {
      return { success: false, error: "Invalid proof ID" };
    }

    const online = await isOnline();
    if (!online) {
      await addToPendingSync({
        type: "update_proof",
        payload: { proofId, status: "deleted" },
      });
    }

    try {
      const { error } = await supabase
        .from("sales_proof")
        .delete()
        .eq("id", proofId);

      if (error) throw error;

      set((state) => ({
        proofs: state.proofs.filter((p) => p.id !== proofId),
      }));

      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  updateItem: async (itemId, updates) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!itemId || !uuidRegex.test(itemId)) {
      return { success: false, error: "Invalid item ID" };
    }

    // Validate fields if provided
    if (updates.item_name !== undefined) {
      const sanitized = sanitizeInput(updates.item_name);
      if (!sanitized || sanitized.length < 1) {
        return { success: false, error: "Item name is required" };
      }
      if (sanitized.length > 200) {
        return { success: false, error: "Item name must be 200 characters or less" };
      }
      updates.item_name = sanitized;
    }

    if (updates.type !== undefined) {
      const validTypes = ["electronics", "clothing", "grocery", "accessories", "general"];
      if (!validTypes.includes(updates.type)) {
        return { success: false, error: "Invalid item type" };
      }
    }

    if (updates.quantity !== undefined) {
      if (!Number.isInteger(updates.quantity) || updates.quantity < 0 || updates.quantity > 999999) {
        return { success: false, error: "Quantity must be between 0 and 999999" };
      }
    }

    if (updates.price !== undefined) {
      if (typeof updates.price !== "number" || updates.price < 0) {
        return { success: false, error: "Price must be 0 or greater" };
      }
    }

    const online = await isOnline();

    if (!online) {
      // Optimistic update in cache
      const cached = await getStaleInventory() || [];
      const updated = cached.map((i) =>
        i.id === itemId ? { ...i, ...updates, updated_at: new Date().toISOString() } : i
      );
      await cacheInventory(updated);

      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        set({ items: updated.filter((i) => i.shop_id === profile.shop_id) });
      }

      await addToPendingSync({
        type: "update_item",
        payload: { itemId, updates },
      });

      return { success: true };
    }

    try {
      const { error } = await supabase
        .from("inventory")
        .update(updates)
        .eq("id", itemId);

      if (error) throw error;

      // Optimistic local update for instant UI feedback
      set((state) => ({
        items: state.items.map((i) =>
          i.id === itemId ? { ...i, ...updates, updated_at: new Date().toISOString() } : i
        ),
      }));

      // Background refresh (non-blocking)
      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        get().fetchInventory(profile.shop_id).catch(() => {});
      }

      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  deleteItem: async (itemId: string) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!itemId || !uuidRegex.test(itemId)) {
      return { success: false, error: "Invalid item ID" };
    }

    const online = await isOnline();

    if (!online) {
      await addToPendingSync({
        type: "delete_item",
        payload: { itemId },
      });

      const cached = await getStaleInventory() || [];
      const updated = cached.filter((i) => i.id !== itemId);
      await cacheInventory(updated);

      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        set({ items: updated.filter((i) => i.shop_id === profile.shop_id) });
      }

      return { success: true };
    }      try {
      const { error } = await supabase
        .from("inventory")
        .delete()
        .eq("id", itemId);

      if (error) throw error;

      // Optimistic local removal for instant UI feedback
      set((state) => ({
        items: state.items.filter((i) => i.id !== itemId),
      }));

      // Background refresh (non-blocking)
      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        get().fetchInventory(profile.shop_id).catch(() => {});
      }

      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  fetchSellerProofs: async (sellerId: string) => {
    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!sellerId || !uuidRegex.test(sellerId)) {
      set({ error: "Invalid seller ID" });
      return;
    }

    set({ loading: true });

    try {
      const online = await isOnline();

      if (!online) {
        const staleData = await getStaleProofs();
        if (staleData) {
          const sellerProofs = staleData.filter((p) => p.seller_id === sellerId);
          set({ proofs: sellerProofs, isOfflineMode: true, loading: false });
          return;
        }
        set({ loading: false });
        return;
      }

      // Use SECURITY DEFINER function to bypass RLS join issues
      const { data, error } = await supabase.rpc("get_my_proofs", { p_seller_id: sellerId });

      if (error) {
        // Fallback: try direct query
        const { data: fallback, error: fallbackError } = await supabase
          .from("sales_proof")
          .select("*, inventory(item_name, type, price)")
          .eq("seller_id", sellerId)
          .order("created_at", { ascending: false })
          .limit(20);
        if (fallbackError) throw fallbackError;
        const proofs = fallback as SalesProof[];
        set({ proofs, isOfflineMode: false });
        await cacheProofs(proofs);
        return;
      }

      const proofs = (data || []).map((row: any) => ({
        id: row.id,
        inventory_id: row.inventory_id,
        seller_id: row.seller_id,
        proof_url: row.proof_url,
        status: row.status,
        sale_price: row.sale_price,
        notes: row.notes,
        reviewed_by: row.reviewed_by,
        reviewed_at: row.reviewed_at,
        created_at: row.created_at,
        inventory: { item_name: row.item_name, type: row.item_type, price: row.item_price },
        seller: { full_name: row.seller_name, role: row.seller_role },
      })) as SalesProof[];
      set({ proofs, isOfflineMode: false });
      await cacheProofs(proofs);
    } catch (error: any) {
      const staleData = await getStaleProofs();
      if (staleData) {
        const sellerProofs = staleData.filter((p) => p.seller_id === sellerId);
        set({ proofs: sellerProofs, isOfflineMode: true });
      } else {
        set({ error: error.message });
      }
    } finally {
      set({ loading: false });
    }
  },

  syncPendingActions: async () => {
    const online = await isOnline();
    if (!online) return;

    const { getPendingSyncQueue, removeFromPendingSync, incrementRetryCount } = await import(
      "@/services/offlineCache"
    );
    const queue = await getPendingSyncQueue();

    for (const action of queue) {
      if (action.retries >= 3) {
        await removeFromPendingSync(action.id);
        continue;
      }

      try {
        switch (action.type) {
          case "upsert_item": {
            const { shopId, itemName, type, tags, price } = action.payload;
            const { error } = await supabase.rpc("upsert_inventory", {
              p_shop_id: shopId,
              p_item_name: itemName,
              p_type: type,
              p_tags: tags,
              p_price: price || 0,
            });
            if (error) throw error;
            break;
          }
          case "update_item": {
            const { itemId, updates } = action.payload;
            const { error } = await supabase
              .from("inventory")
              .update(updates)
              .eq("id", itemId);
            if (error) throw error;
            break;
          }
          case "deduct_item": {
            const { inventoryId, sellerId, proofUri, salePrice } = action.payload;
            const { url: proofUrl } = await uploadProofImage(proofUri, sellerId);
            const finalUrl = proofUrl || proofUri;
            if (finalUrl.startsWith("http")) {
              const { error } = await supabase.rpc("deduct_inventory", {
                p_inventory_id: inventoryId,
                p_seller_id: sellerId,
                p_proof_url: finalUrl,
                p_sale_price: salePrice || 0,
              });
              if (error) throw error;
            }
            break;
          }
          case "delete_item": {
            const { itemId } = action.payload;
            const { error } = await supabase
              .from("inventory")
              .delete()
              .eq("id", itemId);
            if (error) throw error;
            break;
          }
          case "update_proof": {
            const { proofId, status } = action.payload;
            const { error } = await supabase
              .from("sales_proof")
              .update({ status })
              .eq("id", proofId);
            if (error) throw error;
            break;
          }
        }
        await removeFromPendingSync(action.id);
      } catch (error) {
        console.error(`Sync failed for ${action.type}:`, error);
        await incrementRetryCount(action.id);
      }
    }
  },

  subscribeToInventory: (shopId: string) => {
    // Unsubscribe any existing channel first
    if (inventoryChannel) {
      inventoryChannel.unsubscribe();
      inventoryChannel = null;
    }

    inventoryChannel = supabase
      .channel(`inventory:${shopId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "inventory",
          filter: `shop_id=eq.${shopId}`,
        },
        (payload) => {
          const { eventType, new: newRecord, old: oldRecord } = payload;
          const currentItems = get().items;

          if (eventType === "INSERT") {
            const exists = currentItems.find((i) => i.id === newRecord.id);
            if (!exists) {
              set({ items: [...currentItems, newRecord as InventoryItem] });
            }
          } else if (eventType === "UPDATE") {
            set({
              items: currentItems.map((i) =>
                i.id === newRecord.id ? (newRecord as InventoryItem) : i
              ),
            });
          } else if (eventType === "DELETE") {
            set({ items: currentItems.filter((i) => i.id !== oldRecord.id) });
          }
        }
      )
      .subscribe();
  },

  unsubscribeFromInventory: () => {
    if (inventoryChannel) {
      inventoryChannel.unsubscribe();
      inventoryChannel = null;
    }
  },
}));
