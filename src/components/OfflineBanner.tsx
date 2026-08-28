import React, { useEffect, useRef } from "react";
import { View, Text, Animated, Platform, StatusBar } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";

/**
 * A banner that appears at the top of the screen when the device is offline
 * Animates in/out smoothly
 */
export function OfflineBanner() {
  const { isOffline } = useNetworkStatus();
  const slideAnim = useRef(new Animated.Value(-60)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isOffline) {
      Animated.parallel([
        Animated.spring(slideAnim, {
          toValue: 0,
          friction: 8,
          tension: 40,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(slideAnim, {
          toValue: -60,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isOffline]);

  if (!isOffline) return null;

  return (
    <Animated.View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        zIndex: 9999,
        paddingTop: Platform.OS === "ios" ? 56 : (StatusBar.currentHeight || 24) + 8,
        transform: [{ translateY: slideAnim }],
        opacity: opacityAnim,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#f59e0b",
          paddingVertical: 10,
          paddingHorizontal: 16,
          marginHorizontal: 12,
          borderRadius: 12,
          marginBottom: 8,
        }}
      >
        <Ionicons name="cloud-offline" size={18} color="#0c0c14" />
        <Text
          style={{
            color: "#0c0c14",
            fontWeight: "700",
            fontSize: 13,
            marginLeft: 8,
          }}
        >
          You're offline — Changes will sync when reconnected
        </Text>
      </View>
    </Animated.View>
  );
}

/**
 * A compact inline offline indicator (for use inside screens)
 */
export function OfflineIndicator({ compact = false }: { compact?: boolean }) {
  const { isOffline } = useNetworkStatus();

  if (!isOffline) return null;

  if (compact) {
    return (
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: "rgba(245,158,11,0.15)",
          paddingHorizontal: 10,
          paddingVertical: 4,
          borderRadius: 8,
        }}
      >
        <Ionicons name="cloud-offline" size={14} color="#f59e0b" />
        <Text style={{ color: "#f59e0b", fontSize: 11, fontWeight: "600", marginLeft: 4 }}>
          Offline
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "rgba(245,158,11,0.12)",
        paddingVertical: 12,
        paddingHorizontal: 16,
        marginHorizontal: 16,
        borderRadius: 12,
        marginBottom: 12,
        borderWidth: 1,
        borderColor: "rgba(245,158,11,0.2)",
      }}
    >
      <Ionicons name="cloud-offline" size={20} color="#f59e0b" />
      <View style={{ marginLeft: 10, flex: 1 }}>
        <Text style={{ color: "#f59e0b", fontSize: 13, fontWeight: "700" }}>
          Offline Mode
        </Text>
        <Text style={{ color: "rgba(245,158,11,0.6)", fontSize: 11, marginTop: 2 }}>
          Viewing cached data. Changes will sync when back online.
        </Text>
      </View>
    </View>
  );
}
