import React, { useEffect, useCallback, useState, useRef } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Modal,
  Image,
  Animated,
  Dimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "@/stores/authStore";
import { useShops } from "@/hooks/useShops";
import { useInventoryStore } from "@/stores/inventoryStore";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlowButton, GlassCard, StatCard, FloatingOrbs } from "@/components/UI";
import { ImageViewer } from "@/components/ImageViewer";
import type { InventoryItem } from "@/types/database";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

// Animated item component
function SellerInventoryItem({
  item,
  onSell,
  onViewImage,
  index,
}: {
  item: InventoryItem;
  onSell: (item: InventoryItem) => void;
  onViewImage: (uri: string, name: string) => void;
  index: number;
}) {
  return (
    <AnimatedListItem index={index} delay={50} direction="left">
      <GlassCard className="p-4 mx-4 mb-3">
        <View className="flex-row items-center">
          {/* Item image or icon */}
          {item.image_url ? (
            <TouchableOpacity
              onPress={() => onViewImage(item.image_url!, item.item_name)}
              activeOpacity={0.7}
            >
              <Image
                source={{ uri: item.image_url }}
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: 16,
                }}
                resizeMode="cover"
              />
            </TouchableOpacity>
          ) : (
            <View
              className="w-14 h-14 rounded-2xl items-center justify-center"
              style={{ backgroundColor: "rgba(14,165,233,0.12)" }}
            >
              <Ionicons name="cube" size={28} color="#0ea5e9" />
            </View>
          )}

          {/* Item info */}
          <View className="flex-1 ml-3">
            <Text className="text-white font-bold text-base">
              {item.item_name}
            </Text>
            <Text className="text-gray-500 text-sm mt-0.5 capitalize">
              {item.type}
            </Text>
          </View>

          {/* Quantity + Sell button */}
          <View className="items-end">
            <Text
              className={`font-extrabold text-2xl ${
                item.quantity > 0 ? "text-white" : "text-red-400"
              }`}
            >
              {item.quantity}
            </Text>
            <TouchableOpacity
              onPress={() => onSell(item)}
              disabled={item.quantity <= 0}
              activeOpacity={0.7}
            >
              <LinearGradient
                colors={
                  item.quantity > 0
                    ? ["#ef4444", "#dc2626"]
                    : ["#374151", "#374151"]
                }
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 6,
                  borderRadius: 10,
                  marginTop: 4,
                  opacity: item.quantity > 0 ? 1 : 0.4,
                }}
              >
                <Text
                  className={`font-bold text-xs ${
                    item.quantity > 0 ? "text-white" : "text-gray-600"
                  }`}
                >
                  SELL -1
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

interface Props {
  shopId: string;
}

export default function SellerDashboard({ shopId }: Props) {
  const { profile } = useAuthStore();
  const { shops } = useShops();
  const { items, loading, fetchInventory, deductItem } = useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [proofModal, setProofModal] = useState<{
    visible: boolean;
    item: InventoryItem | null;
  }>({ visible: false, item: null });
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ uri: string; name: string } | null>(null);

  // Modal animations
  const modalSlide = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;

  const shopName = shops.find((s) => s.id === shopId)?.name || "";

  useEffect(() => {
    if (shopId) {
      fetchInventory(shopId);
    }
  }, [shopId]);

  const onRefresh = useCallback(async () => {
    if (shopId) {
      setRefreshing(true);
      await fetchInventory(shopId);
      setRefreshing(false);
    }
  }, [shopId]);

  const openModal = (item: InventoryItem) => {
    setProofModal({ visible: true, item });
    setProofImage(null);
    Animated.parallel([
      Animated.spring(modalSlide, {
        toValue: 0,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(modalOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const closeModal = () => {
    Animated.parallel([
      Animated.timing(modalSlide, {
        toValue: SCREEN_HEIGHT,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(modalOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setProofModal({ visible: false, item: null });
      setProofImage(null);
    });
  };

  const handleCaptureProof = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission Denied", "Camera permission is required.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });

    if (!result.canceled && result.assets[0]) {
      setProofImage(result.assets[0].uri);
    }
  };

  const handleSubmitSale = async () => {
    if (!proofImage || !proofModal.item) return;

    setSubmitting(true);
    try {
      const { success, error } = await deductItem(
        proofModal.item.id,
        proofImage
      );

      if (success) {
        closeModal();
        Alert.alert(
          "✅ Sale Recorded",
          `${proofModal.item.item_name} deducted. Pending manager review.`
        );
      } else {
        Alert.alert("Error", error || "Failed to record sale");
      }
    } catch (error) {
      Alert.alert("Error", "Something went wrong");
    } finally {
      setSubmitting(false);
    }
  };

  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
  const lowStockCount = items.filter((i) => i.quantity <= 5 && i.quantity > 0).length;

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Shop Name Header */}
      {shopName ? (
        <View className="px-4 pt-4 pb-1">
          <View className="flex-row items-center">
            <Ionicons name="storefront" size={18} color="#0ea5e9" />
            <Text className="text-white font-bold text-lg ml-2">{shopName}</Text>
          </View>
        </View>
      ) : null}

      {/* Stats */}
      <View className="flex-row px-4 py-3 space-x-3">
        <StatCard
          icon="cube"
          value={items.length}
          label="Products"
          color="#0ea5e9"
          gradient={["#111827", "#0c1524"]}
        />
        <StatCard
          icon="trending-up"
          value={totalQty}
          label="Total Stock"
          color="#22c55e"
          gradient={["#111827", "#0c1f14"]}
        />
        <StatCard
          icon="alert-circle"
          value={lowStockCount}
          label="Low Stock"
          color="#ef4444"
          gradient={["#111827", "#1f0c0c"]}
        />
      </View>

      {/* Inventory List */}
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <SellerInventoryItem
            item={item}
            onSell={openModal}
            onViewImage={(uri, name) => setViewerImage({ uri, name })}
            index={index}
          />
        )}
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
              No inventory items
            </Text>
            <Text className="text-gray-600 text-sm mt-1">
              Contact your manager to add items
            </Text>
          </View>
        }
      />

      {/* Proof of Sale Modal */}
      <Modal
        visible={proofModal.visible}
        transparent
        animationType="none"
        onRequestClose={closeModal}
      >
        <Animated.View
          style={{
            flex: 1,
            backgroundColor: `rgba(0,0,0,${modalOpacity.interpolate({
              inputRange: [0, 1],
              outputRange: [0, 0.7],
            })})`,
          }}
        >
          <TouchableOpacity
            style={{ flex: 1 }}
            activeOpacity={1}
            onPress={closeModal}
          />
          <Animated.View
            style={{
              transform: [{ translateY: modalSlide }],
              backgroundColor: "#181825",
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              paddingBottom: 34,
            }}
          >
            {/* Handle bar */}
            <View className="items-center pt-3 pb-2">
              <View className="w-10 h-1 rounded-full" style={{ backgroundColor: "#374151" }} />
            </View>

            <View className="px-6">
              <Text className="text-white text-2xl font-bold">
                Record Sale
              </Text>
              <Text className="text-gray-500 mt-1">
                {proofModal.item?.item_name}
              </Text>

              {/* Proof Image Area */}
              <TouchableOpacity
                onPress={handleCaptureProof}
                activeOpacity={0.8}
                style={{
                  height: 220,
                  borderRadius: 20,
                  marginTop: 20,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: proofImage ? "#22c55e" : "#1e1e2e",
                  borderStyle: proofImage ? "solid" : "dashed",
                }}
              >
                {proofImage ? (
                  <View style={{ flex: 1 }}>
                    <Image
                      source={{ uri: proofImage }}
                      style={{ width: "100%", height: "100%" }}
                      resizeMode="cover"
                    />
                    <View
                      style={{
                        position: "absolute",
                        top: 12,
                        right: 12,
                        backgroundColor: "rgba(34,197,94,0.9)",
                        borderRadius: 10,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}
                    >
                      <Text className="text-white text-xs font-bold">
                        ✓ Captured
                      </Text>
                    </View>
                  </View>
                ) : (
                  <LinearGradient
                    colors={["#11111b", "#1e1e2e"]}
                    style={{
                      flex: 1,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <View
                      className="w-16 h-16 rounded-2xl items-center justify-center mb-3"
                      style={{ backgroundColor: "rgba(14,165,233,0.1)" }}
                    >
                      <Ionicons name="camera" size={32} color="#4b5563" />
                    </View>
                    <Text className="text-gray-500 font-medium">
                      Tap to capture receipt
                    </Text>
                    <Text className="text-gray-600 text-xs mt-1">
                      M-Pesa screenshot or paper receipt
                    </Text>
                  </LinearGradient>
                )}
              </TouchableOpacity>

              {/* Action Buttons */}
              <View className="mt-5 space-y-3">
                <GlowButton
                  title={submitting ? "Uploading..." : "Confirm Sale (-1)"}
                  icon="checkmark-circle"
                  variant={proofImage ? "danger" : "ghost"}
                  loading={submitting}
                  disabled={!proofImage || submitting}
                  size="lg"
                  onPress={handleSubmitSale}
                />
                <GlowButton
                  title="Cancel"
                  variant="ghost"
                  size="md"
                  onPress={closeModal}
                />
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </Modal>

      <ImageViewer
        visible={!!viewerImage}
        imageUri={viewerImage?.uri || null}
        title={viewerImage?.name}
        onClose={() => setViewerImage(null)}
      />
    </View>
  );
}
