import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";

interface Shop {
  id: string;
  name: string;
}

let cachedShops: Shop[] | null = null;

/**
 * Centralized hook for fetching shops.
 * Caches the result in module scope so repeated calls across screens
 * don't trigger duplicate network requests.
 */
export function useShops() {
  const [shops, setShops] = useState<Shop[]>(cachedShops || []);
  const [loading, setLoading] = useState(!cachedShops);

  const fetchShops = useCallback(async () => {
    try {
      const { data } = await supabase
        .from("shops")
        .select("id, name")
        .order("name");

      if (data) {
        cachedShops = data as Shop[];
        setShops(data as Shop[]);
      }
    } catch (error) {
      console.error("Failed to fetch shops:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (cachedShops) {
      setShops(cachedShops);
      setLoading(false);
      // Still refresh in background
      fetchShops();
    } else {
      fetchShops();
    }
  }, [fetchShops]);

  return { shops, loading, refetch: fetchShops };
}
