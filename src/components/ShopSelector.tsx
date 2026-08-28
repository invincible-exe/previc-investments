import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

interface Shop {
  id: string;
  name: string;
}

interface ShopSelectorProps {
  shops: Shop[];
  selectedShopId: string;
  onSelect: (shopId: string) => void;
  label?: string;
}

/**
 * Shared horizontal shop selector with gradient highlight.
 * Used by BarcodeScanner, ManagerCameraScan, and AdminDashboard.
 */
export function ShopSelector({
  shops,
  selectedShopId,
  onSelect,
  label = "Add to Shop",
}: ShopSelectorProps) {
  if (shops.length === 0) return null;

  return (
    <View className="mb-3">
      <Text className="text-gray-500 text-xs font-medium mb-2 uppercase tracking-wider">
        {label}
      </Text>
      <View className="flex-row space-x-2">
        {shops.map((shop) => (
          <TouchableOpacity
            key={shop.id}
            onPress={() => onSelect(shop.id)}
            activeOpacity={0.7}
            style={{ flex: 1 }}
          >
            <LinearGradient
              colors={
                selectedShopId === shop.id
                  ? ["#0ea5e9", "#6366f1"]
                  : ["#1e1e2e", "#1e1e2e"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={{
                paddingVertical: 10,
                borderRadius: 12,
                alignItems: "center",
                borderWidth: 1,
                borderColor:
                  selectedShopId === shop.id
                    ? "rgba(14,165,233,0.3)"
                    : "rgba(75,85,99,0.2)",
              }}
            >
              <Text
                className={`font-semibold text-sm ${
                  selectedShopId === shop.id ? "text-white" : "text-gray-500"
                }`}
              >
                {shop.name}
              </Text>
            </LinearGradient>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}
