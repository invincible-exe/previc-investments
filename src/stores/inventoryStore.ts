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
    imageUrl?: string | null
  ) => Promise<{ success: boolean; item?: InventoryItem; error?: string }>;
  deductItem: (
    inventoryId: string,
    localProofUri: string
  ) => Promise<{ success: boolean; error?: string }>;
  fetchPendingProofs: () => Promise<void>;
  updateProofStatus: (
    proofId: string,
    status: "approved" | "rejected"
  ) => Promise<void>;
  fetchSellerProofs: (sellerId: string) => Promise<void>;
  syncPendingActions: () => Promise<void>;
}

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

  upsertItem: async (shopId, itemName, type, tags = [], quantity = 1, imageUrl = null) => {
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
        payload: { shopId, itemName: sanitizedItemName, type: sanitizedType, tags: sanitizedTags, quantity },
      });

      // Optimistically update local cache
      const cached = await getStaleInventory() || [];
      const existing = cached.find(
        (i) => i.shop_id === shopId && i.item_name === sanitizedItemName
      );
      let updatedItems: InventoryItem[];
      if (existing) {
        updatedItems = cached.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + quantity } : i
        );
      } else {
        const newItem: InventoryItem = {
          id: `offline_${Date.now()}`,
          shop_id: shopId,
          item_name: sanitizedItemName,
          type: sanitizedType,
          quantity: quantity,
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
      });

      if (error) throw error;

      await get().fetchInventory(shopId);
      return { success: true, item: data as InventoryItem };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  },

  deductItem: async (inventoryId, localProofUri) => {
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
          payload: { inventoryId, sellerId: user.id, proofUri: localProofUri },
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

      // Online: upload and deduct normally
      const { url: proofUrl, error: uploadError } = await uploadProofImage(
        localProofUri,
        user.id
      );

      if (uploadError) {
        console.warn("Upload failed, using local URI:", uploadError);
      }

      const finalUrl = proofUrl || localProofUri;

      if (!finalUrl.startsWith("http")) {
        return { success: false, error: "Invalid proof URL" };
      }

      const { data, error } = await supabase.rpc("deduct_inventory", {
        p_inventory_id: inventoryId,
        p_seller_id: user.id,
        p_proof_url: finalUrl,
      });

      if (error) throw error;

      const { profile } = useAuthStore.getState();
      if (profile?.shop_id) {
        await get().fetchInventory(profile.shop_id);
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

      const { data, error } = await supabase
        .from("sales_proof")
        .select("*, inventory(*), seller:users(full_name, role)")
        .eq("status", "pending_review")
        .order("created_at", { ascending: false });

      if (error) throw error;

      const proofs = data as SalesProof[];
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

      // Optimistically update local cache
      set((state) => ({
        proofs: state.proofs.filter((p) => p.id !== proofId),
      }));

      // Send notification locally
      if (status === "approved") {
        await sendSaleApprovedNotification("Item", "Seller");
      } else {
        await sendSaleRejectedNotification("Item", "Seller");
      }

      return;
    }

    try {
      const { error } = await supabase
        .from("sales_proof")
        .update({ status })
        .eq("id", proofId);

      if (error) throw error;

      set((state) => ({
        proofs: state.proofs.filter((p) => p.id !== proofId),
      }));

      // Send notification
      if (status === "approved") {
        await sendSaleApprovedNotification("Item", "Seller");
      } else {
        await sendSaleRejectedNotification("Item", "Seller");
      }
    } catch (error: any) {
      set({ error: error.message });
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

      const { data, error } = await supabase
        .from("sales_proof")
        .select("*, inventory(item_name, type)")
        .eq("seller_id", sellerId)
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) throw error;

      const proofs = data as SalesProof[];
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
            const { shopId, itemName, type, tags } = action.payload;
            const { error } = await supabase.rpc("upsert_inventory", {
              p_shop_id: shopId,
              p_item_name: itemName,
              p_type: type,
              p_tags: tags,
            });
            if (error) throw error;
            break;
          }
          case "deduct_item": {
            const { inventoryId, sellerId, proofUri } = action.payload;
            const { url: proofUrl } = await uploadProofImage(proofUri, sellerId);
            const finalUrl = proofUrl || proofUri;
            if (finalUrl.startsWith("http")) {
              const { error } = await supabase.rpc("deduct_inventory", {
                p_inventory_id: inventoryId,
                p_seller_id: sellerId,
                p_proof_url: finalUrl,
              });
              if (error) throw error;
            }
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
}));
