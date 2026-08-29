import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  RefreshControl,
  TouchableOpacity,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useInventoryStore } from "@/stores/inventoryStore";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlassCard, StatCard, FloatingOrbs } from "@/components/UI";
import { ImageViewer } from "@/components/ImageViewer";
import type { InventoryItem } from "@/types/database";

interface Props {
  shopId: string;
  shopName: string;
}

// Extracted animated item to safely use hooks
function AnimatedInventoryItem({
  item,
  index,
  onViewImage,
}: {
  item: InventoryItem;
  index: number;
  onViewImage: (uri: string, name: string) => void;
}) {

  const typeColors: Record<string, string> = {
    electronics: "#0ea5e9",
    clothing: "#8b5cf6",
    grocery: "#22c55e",
    accessories: "#f59e0b",
    general: "#6b7280",
  };
  const typeColor = typeColors[item.type] || typeColors.general;

  return (
    <AnimatedListItem index={index} direction="left">
      <GlassCard className="p-4 mx-4 mb-3">
        <View className="flex-row items-center">
          {item.image_url ? (
            <TouchableOpacity
              onPress={() => onViewImage(item.image_url!, item.item_name)}
              activeOpacity={0.7}
            >
              <Image
                source={{ uri: item.image_url }}
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 12,
                }}
                resizeMode="cover"
              />
            </TouchableOpacity>
          ) : (
            <View
              className="w-12 h-12 rounded-xl items-center justify-center"
              style={{ backgroundColor: `${typeColor}20` }}
            >
              <Ionicons name="cube" size={24} color={typeColor} />
            </View>
          )}
          <View className="flex-1 ml-3">
            <Text className="text-white font-semibold text-base">
              {item.item_name}
            </Text>
            <View className="flex-row items-center mt-1">
              <View
                className="px-2 py-0.5 rounded-md"
                style={{ backgroundColor: `${typeColor}15` }}
              >
                <Text
                  className="text-xs font-medium capitalize"
                  style={{ color: typeColor }}
                >
                  {item.type}
                </Text>
              </View>
            </View>
          </View>
          <View className="items-end">
            <LinearGradient
              colors={
                item.quantity > 10
                  ? ["rgba(34,197,94,0.15)", "rgba(34,197,94,0.05)"]
                  : item.quantity > 0
                  ? ["rgba(245,158,11,0.15)", "rgba(245,158,11,0.05)"]
                  : ["rgba(239,68,68,0.15)", "rgba(239,68,68,0.05)"]
              }
              style={{
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 10,
              }}
            >
              <Text
                className="font-bold text-lg"
                style={{
                  color:
                    item.quantity > 10
                      ? "#22c55e"
                      : item.quantity > 0
                      ? "#f59e0b"
                      : "#ef4444",
                }}
              >
                {item.quantity}
              </Text>
            </LinearGradient>
            <Text className="text-gray-600 text-xs mt-1">in stock</Text>
          </View>
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

export default function ManagerInventory({ shopId, shopName }: Props) {
  const { items, loading, fetchInventory } = useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ uri: string; name: string } | null>(null);

  useEffect(() => {
    fetchInventory(shopId);
  }, [shopId]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchInventory(shopId);
    setRefreshing(false);
  }, [shopId]);

  const totalItems = items.reduce((sum, item) => sum + item.quantity, 0);
  const lowStock = items.filter((i) => i.quantity <= 5).length;

  const handleViewImage = (uri: string, name: string) => {
    setViewerImage({ uri, name });
  };

  const renderItem = ({ item, index }: { item: InventoryItem; index: number }) => (
    <AnimatedInventoryItem item={item} index={index} onViewImage={handleViewImage} />
  );

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Stats Bar */}
      <View className="flex-row px-4 py-3 space-x-3">
        <StatCard
          icon="trending-up"
          value={totalItems}
          label="Total Stock"
          color="#22c55e"
          gradient={["#111827", "#0c1f14"]}
        />
        <StatCard
          icon="warning"
          value={lowStock}
          label="Low Stock"
          color="#f59e0b"
          gradient={["#111827", "#1f1a0c"]}
        />
      </View>

      {/* List */}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#0ea5e9"
          />
        }
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 24 }}
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <View
              className="w-20 h-20 rounded-2xl items-center justify-center mb-4"
              style={{ backgroundColor: "rgba(14,165,233,0.1)" }}
            >
              <Ionicons name="cube-outline" size={40} color="#374151" />
            </View>
            <Text className="text-gray-500 text-lg font-medium">
              No items in {shopName}
            </Text>
            <Text className="text-gray-600 text-sm mt-1">
              Scan a product to get started
            </Text>
          </View>
        }
      />

      <ImageViewer
        visible={!!viewerImage}
        imageUri={viewerImage?.uri || null}
        title={viewerImage?.name}
        onClose={() => setViewerImage(null)}
      />
    </View>
  );
}
