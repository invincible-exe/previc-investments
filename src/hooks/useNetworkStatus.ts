import { useState, useEffect } from "react";
import { onNetworkChange } from "@/services/offlineCache";

/**
 * Hook to track network connectivity status
 * Returns whether the device is currently online or offline
 */
export function useNetworkStatus(): { isOnline: boolean; isOffline: boolean } {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    const unsubscribe = onNetworkChange((connected) => {
      setIsOnline(connected);
    });

    return () => unsubscribe();
  }, []);

  return {
    isOnline,
    isOffline: !isOnline,
  };
}
