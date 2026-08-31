import React, { useEffect, useState, useRef, useCallback } from "react";
import { View, Text, ActivityIndicator } from "react-native";
import { NavigationContainer, NavigationContainerRef } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuthStore } from "@/stores/authStore";
import LoginScreen from "@/screens/LoginScreen";
import ShopPickerScreen from "@/screens/ShopPickerScreen";
import ManagerTabs from "@/navigation/ManagerTabs";
import SellerTabs from "@/navigation/SellerTabs";
import { Ionicons } from "@expo/vector-icons";
import { OfflineBanner } from "@/components/OfflineBanner";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ensureBucketExists } from "@/services/storage";
import {
  configureNotificationHandler,
  registerForPushNotifications,
  addNotificationResponseListener,
} from "@/services/notifications";
import { useInventoryStore } from "@/stores/inventoryStore";
import AsyncStorage from "@react-native-async-storage/async-storage"

const AuthStack = createNativeStackNavigator();

function AuthNavigator() {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
      }}
    >
      <AuthStack.Screen name="Login" component={LoginScreen} />
    </AuthStack.Navigator>
  );
}

export default function RootNavigator() {
  const { session, profile, initialized } = useAuthStore();
  const syncPendingActions = useInventoryStore((s) => s.syncPendingActions);
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null);
  const [shopChecked, setShopChecked] = useState(false);
  const navigationRef = useRef<NavigationContainerRef<any>>(null);

  useEffect(() => {
    useAuthStore.getState().initialize();

    // Configure notifications
    configureNotificationHandler();

    // Register for push notifications
    registerForPushNotifications();

    // Handle notification taps — navigate to relevant screens
    const subscription = addNotificationResponseListener((response) => {
      const data = response.notification.request.content.data;
      if (data?.type === "pending-sale") {
        navigationRef.current?.navigate("SalesProofs");
      } else if (data?.type === "low-stock") {
        navigationRef.current?.navigate("Admin");
      } else if (data?.type === "sale-approved" || data?.type === "sale-rejected") {
        navigationRef.current?.navigate("RecentSales");
      }
    });

    return () => subscription.remove();
  }, []);

  // Check for saved shop selection
  useEffect(() => {
    if (profile) {
      AsyncStorage.getItem("selectedShopId").then((saved) => {
        if (saved) {
          setSelectedShopId(saved);
        }
        setShopChecked(true);
      });
    }
  }, [profile?.id]);

  // Try to sync pending actions when app comes to foreground
  useEffect(() => {
    if (session && profile) {
      syncPendingActions();
      ensureBucketExists();
    }
  }, [session?.user?.id]);

  const handleShopSelected = async (shopId: string) => {
    setSelectedShopId(shopId);
    await AsyncStorage.setItem("selectedShopId", shopId);
  };

  if (!initialized) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#0c0c14",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <View
          style={{
            width: 64,
            height: 64,
            backgroundColor: "#0ea5e9",
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
            marginBottom: 16,
          }}
        >
          <Ionicons name="cube" size={32} color="white" />
        </View>
        <ActivityIndicator size="large" color="#0ea5e9" />
      </View>
    );
  }    return (
    <ErrorBoundary>
    <View style={{ flex: 1 }}>
      {/* Global offline banner - visible on all screens */}
      <OfflineBanner />

      <NavigationContainer ref={navigationRef}>
        {!session || !profile ? (
          <AuthNavigator />
        ) : profile.role === "manager" ? (
          <ManagerTabs />
        ) : !shopChecked ? (
          // Loading while checking saved shop
          <View style={{ flex: 1, backgroundColor: "#0c0c14", alignItems: "center", justifyContent: "center" }}>
            <ActivityIndicator size="large" color="#0ea5e9" />
          </View>
        ) : !selectedShopId ? (
          // Seller hasn't picked a shop yet
          <ShopPickerScreen onShopSelected={handleShopSelected} />
        ) : (
          // Seller has picked a shop
          <SellerTabs shopId={selectedShopId} />
        )}
      </NavigationContainer>
    </View>
    </ErrorBoundary>
  );
}
