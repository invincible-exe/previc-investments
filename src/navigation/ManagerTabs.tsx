import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import { View, ActivityIndicator, Text } from "react-native";
import AdminDashboard from "@/screens/AdminDashboard";
import ManagerInventory from "@/screens/ManagerInventory";
import ManagerCameraScan from "@/screens/ManagerCameraScan";
import BarcodeScanner from "@/screens/BarcodeScanner";
import SalesProofsFeed from "@/screens/SalesProofsFeed";
import SettingsScreen from "@/screens/SettingsScreen";
import UserManagementScreen from "@/screens/UserManagementScreen";
import { useShops } from "@/hooks/useShops";

const Tab = createBottomTabNavigator();

export default function ManagerTabs() {
  const { shops, loading } = useShops();

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: "#0c0c14", alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color="#0ea5e9" />
      </View>
    );
  }

  return (
    <Tab.Navigator
      screenOptions={{
        headerStyle: {
          backgroundColor: "#0c0c14",
          shadowColor: "transparent",
          elevation: 0,
        },
        headerTintColor: "#fff",
        headerTitleStyle: { fontWeight: "700", fontSize: 18 },
        tabBarStyle: {
          backgroundColor: "#11111b",
          borderTopColor: "rgba(255,255,255,0.06)",
          borderTopWidth: 1,
          paddingBottom: 6,
          paddingTop: 6,
          height: 64,
          shadowColor: "#000",
          shadowOffset: { width: 0, height: -4 },
          shadowOpacity: 0.3,
          shadowRadius: 12,
          elevation: 12,
        },
        tabBarActiveTintColor: "#0ea5e9",
        tabBarInactiveTintColor: "#4b5563",
        tabBarLabelStyle: { fontSize: 10, fontWeight: "600", marginTop: 2 },
      }}
    >
      <Tab.Screen
        name="Admin"
        component={AdminDashboard}
        options={{
          title: "Dashboard",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "shield-checkmark" : "shield-checkmark-outline"}
              size={size}
              color={color}
            />
          ),
        }}
      />

      {shops.map((shop) => (
        <Tab.Screen
          key={shop.id}
          name={`Shop_${shop.id}`}
          options={{
            title: shop.name,
            tabBarIcon: ({ color, size, focused }) => (
              <Ionicons
                name={focused ? "storefront" : "storefront-outline"}
                size={size}
                color={color}
              />
            ),
          }}
        >
          {() => (
            <ManagerInventory shopId={shop.id} shopName={shop.name} />
          )}
        </Tab.Screen>
      ))}

      <Tab.Screen
        name="ScanItem"
        component={ManagerCameraScan}
        options={{
          title: "AI Scan",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "camera" : "camera-outline"}
              size={size + 2}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="BarcodeScan"
        component={BarcodeScanner}
        options={{
          title: "Barcode",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "barcode" : "barcode-outline"}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="SalesProofs"
        component={SalesProofsFeed}
        options={{
          title: "Proofs",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "receipt" : "receipt-outline"}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="Team"
        component={UserManagementScreen}
        options={{
          title: "Team",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "people" : "people-outline"}
              size={size}
              color={color}
            />
          ),
        }}
      />

      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: "Settings",
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "settings" : "settings-outline"}
              size={size}
              color={color}
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}
