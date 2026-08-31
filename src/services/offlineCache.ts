import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import type { InventoryItem, SalesProof } from "@/types/database";

// ============================================================
// Cache Keys
// ============================================================
const CACHE_PREFIX = "@previc_cache_";
const CACHE_TIMESTAMP_PREFIX = "@previc_ts_";
const PENDING_SYNC_KEY = "@previc_pending_sync";

const CACHE_KEYS = {
  inventory: `${CACHE_PREFIX}inventory`,
  proofs: `${CACHE_PREFIX}proofs`,
  shops: `${CACHE_PREFIX}shops`,
  userProfile: `${CACHE_PREFIX}user_profile`,
} as const;

// Cache TTL: 5 minutes
const CACHE_TTL_MS = 5 * 60 * 1000;

// ============================================================
// Pending Sync Queue (for offline writes)
// ============================================================
export interface PendingSyncAction {
  id: string;
  type: "upsert_item" | "deduct_item" | "update_proof" | "update_item" | "delete_item";
  payload: any;
  timestamp: number;
  retries: number;
}

// ============================================================
// Network Status
// ============================================================
export async function isOnline(): Promise<boolean> {
  const state = await NetInfo.fetch();
  // On mobile data, isInternetReachable is often null on Android because
  // the reachability probe fails on cellular. Only treat an explicit
  // "not reachable" as offline — null means "unknown", which we treat
  // as online so the app still attempts API calls.
  if (!state.isConnected) return false;
  if (state.isInternetReachable === false) return false;
  return true;
}

export function onNetworkChange(callback: (isConnected: boolean) => void): () => void {
  const unsubscribe = NetInfo.addEventListener((state) => {
    const connected = state.isConnected === true && state.isInternetReachable !== false;
    callback(connected);
  });
  return unsubscribe;
}

// ============================================================
// Cache Operations
// ============================================================

/**
 * Set cache with timestamp
 */
async function setCache<T>(key: string, data: T): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(data));
    await AsyncStorage.setItem(`${CACHE_TIMESTAMP_PREFIX}${key}`, String(Date.now()));
  } catch (error) {
    console.error("Cache set error:", error);
  }
}

/**
 * Get cache if valid (within TTL)
 */
async function getCache<T>(key: string): Promise<T | null> {
  try {
    const data = await AsyncStorage.getItem(key);
    const timestamp = await AsyncStorage.getItem(`${CACHE_TIMESTAMP_PREFIX}${key}`);

    if (!data || !timestamp) return null;

    const age = Date.now() - parseInt(timestamp, 10);
    if (age > CACHE_TTL_MS) {
      // Cache expired
      await clearCacheKey(key);
      return null;
    }

    return JSON.parse(data) as T;
  } catch {
    return null;
  }
}

/**
 * Get cache regardless of TTL (for offline fallback)
 */
async function getCacheStale<T>(key: string): Promise<T | null> {
  try {
    const data = await AsyncStorage.getItem(key);
    if (!data) return null;
    return JSON.parse(data) as T;
  } catch {
    return null;
  }
}

/**
 * Clear a specific cache key
 */
async function clearCacheKey(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
    await AsyncStorage.removeItem(`${CACHE_TIMESTAMP_PREFIX}${key}`);
  } catch (error) {
    console.error("Cache clear error:", error);
  }
}

// ============================================================
// Inventory Cache
// ============================================================
export async function cacheInventory(items: InventoryItem[]): Promise<void> {
  await setCache(CACHE_KEYS.inventory, items);
}

export async function getCachedInventory(): Promise<InventoryItem[] | null> {
  return getCache<InventoryItem[]>(CACHE_KEYS.inventory);
}

export async function getStaleInventory(): Promise<InventoryItem[] | null> {
  return getCacheStale<InventoryItem[]>(CACHE_KEYS.inventory);
}

// ============================================================
// Proofs Cache
// ============================================================
export async function cacheProofs(proofs: SalesProof[]): Promise<void> {
  await setCache(CACHE_KEYS.proofs, proofs);
}

export async function getCachedProofs(): Promise<SalesProof[] | null> {
  return getCache<SalesProof[]>(CACHE_KEYS.proofs);
}

export async function getStaleProofs(): Promise<SalesProof[] | null> {
  return getCacheStale<SalesProof[]>(CACHE_KEYS.proofs);
}

// ============================================================
// Shops Cache
// ============================================================
export async function cacheShops(shops: { id: string; name: string }[]): Promise<void> {
  await setCache(CACHE_KEYS.shops, shops);
}

export async function getCachedShops(): Promise<{ id: string; name: string }[] | null> {
  return getCache<{ id: string; name: string }[]>(CACHE_KEYS.shops);
}

// ============================================================
// User Profile Cache
// ============================================================
export async function cacheUserProfile(profile: any): Promise<void> {
  await setCache(CACHE_KEYS.userProfile, profile);
}

export async function getCachedUserProfile(): Promise<any | null> {
  return getCache<any>(CACHE_KEYS.userProfile);
}

// ============================================================
// Pending Sync Queue (Offline Writes)
// ============================================================

/**
 * Add an action to the pending sync queue
 */
export async function addToPendingSync(action: Omit<PendingSyncAction, "id" | "timestamp" | "retries">): Promise<void> {
  try {
    const queue = await getPendingSyncQueue();
    const newAction: PendingSyncAction = {
      ...action,
      id: `${action.type}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      timestamp: Date.now(),
      retries: 0,
    };
    queue.push(newAction);
    await AsyncStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(queue));
  } catch (error) {
    console.error("Failed to add to pending sync:", error);
  }
}

/**
 * Get the pending sync queue
 */
export async function getPendingSyncQueue(): Promise<PendingSyncAction[]> {
  try {
    const data = await AsyncStorage.getItem(PENDING_SYNC_KEY);
    if (!data) return [];
    return JSON.parse(data);
  } catch {
    return [];
  }
}

/**
 * Remove an action from the pending sync queue
 */
export async function removeFromPendingSync(actionId: string): Promise<void> {
  try {
    const queue = await getPendingSyncQueue();
    const filtered = queue.filter((a) => a.id !== actionId);
    await AsyncStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(filtered));
  } catch (error) {
    console.error("Failed to remove from pending sync:", error);
  }
}

/**
 * Update retry count for a pending action
 */
export async function incrementRetryCount(actionId: string): Promise<void> {
  try {
    const queue = await getPendingSyncQueue();
    const updated = queue.map((a) =>
      a.id === actionId ? { ...a, retries: a.retries + 1 } : a
    );
    await AsyncStorage.setItem(PENDING_SYNC_KEY, JSON.stringify(updated));
  } catch (error) {
    console.error("Failed to increment retry count:", error);
  }
}

/**
 * Clear the entire pending sync queue
 */
export async function clearPendingSync(): Promise<void> {
  try {
    await AsyncStorage.removeItem(PENDING_SYNC_KEY);
  } catch (error) {
    console.error("Failed to clear pending sync:", error);
  }
}

/**
 * Get count of pending sync actions
 */
export async function getPendingSyncCount(): Promise<number> {
  const queue = await getPendingSyncQueue();
  return queue.length;
}

/**
 * Clear all cache data
 */
export async function clearAllCache(): Promise<void> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter(
      (k) => k.startsWith(CACHE_PREFIX) || k.startsWith(CACHE_TIMESTAMP_PREFIX)
    );
    // Remove each key individually (multiRemove may not be available)
    for (const key of cacheKeys) {
      await AsyncStorage.removeItem(key);
    }
  } catch (error) {
    console.error("Failed to clear all cache:", error);
  }
}
