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
  TextInput,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { CameraView } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "@/stores/authStore";
import { useShops } from "@/hooks/useShops";
import { useInventoryStore } from "@/stores/inventoryStore";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlowButton, GlassCard, StatCard, FloatingOrbs, PulseDot } from "@/components/UI";
import { ImageViewer } from "@/components/ImageViewer";
import { shareReceipt } from "@/services/receiptGenerator";
import { analyzeReceiptImage } from "@/services/aiVision";
import { supabase } from "@/lib/supabase";
import type { InventoryItem, SalesProof } from "@/types/database";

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
            <View className="flex-row items-center mt-0.5">
              <Text className="text-gray-500 text-sm capitalize">
                {item.type}
              </Text>
              {item.price != null && item.price > 0 && (
                <View className="ml-2 flex-row items-center">
                  <Ionicons name="pricetag" size={12} color="#f59e0b" />
                  <Text className="text-amber-400 text-sm font-semibold ml-1">
                    KES {item.price.toLocaleString()}
                  </Text>
                </View>
              )}
            </View>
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
  const { items, loading, fetchInventory, deductItem, subscribeToInventory, unsubscribeFromInventory } = useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [proofModal, setProofModal] = useState<{
    visible: boolean;
    item: InventoryItem | null;
  }>({ visible: false, item: null });
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(true);
  const proofCameraRef = useRef<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ uri: string; name: string } | null>(null);
  const [salePrice, setSalePrice] = useState<string>("");
  const [readingReceipt, setReadingReceipt] = useState(false);
  const [recentProofs, setRecentProofs] = useState<SalesProof[]>([]);
  const [viewerProofImage, setViewerProofImage] = useState<string | null>(null);
  const [lastSaleData, setLastSaleData] = useState<InventoryItem | null>(null);

  // Modal animations
  const modalSlide = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const modalOpacity = useRef(new Animated.Value(0)).current;

  const shopName = shops.find((s) => s.id === shopId)?.name || "";

  useEffect(() => {
    if (shopId) {
      // Ensure the seller's shop_id is synced in the DB for RLS
      (async () => {
        try {
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            await supabase
              .from("users")
              .update({ shop_id: shopId })
              .eq("id", user.id)
              .neq("shop_id", shopId);
          }
        } catch (e) {
          console.warn("Failed to sync shop_id:", e);
        }
      })();

      fetchInventory(shopId);
      subscribeToInventory(shopId);
      fetchRecentProofs();
    }
    return () => {
      unsubscribeFromInventory();
    };
  }, [shopId]);

  const fetchRecentProofs = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("sales_proof")
        .select("*, inventory(item_name, type, price)")
        .eq("seller_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (data) setRecentProofs(data as SalesProof[]);
    } catch (e) {
      console.warn("Failed to fetch proofs:", e);
    }
  };

  const onRefresh = useCallback(async () => {
    if (shopId) {
      setRefreshing(true);
      await fetchInventory(shopId);
      await fetchRecentProofs();
      setRefreshing(false);
    }
  }, [shopId]);

  const openModal = (item: InventoryItem) => {
    setProofModal({ visible: true, item });
    setProofImage(null);
    setShowCamera(true);
    setSalePrice(item.price != null && item.price > 0 ? String(item.price) : "");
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
      setShowCamera(true);
      setSalePrice("");
    });
  };

  const handleCaptureProof = async () => {
    if (!proofCameraRef.current) {
      Alert.alert("Error", "Camera not ready. Please try again.");
      return;
    }
    try {
      const photo = await proofCameraRef.current.takePictureAsync({
        quality: 0.3,
        skipProcessing: true,
      });
      if (!photo?.uri) return;
      setProofImage(photo.uri);
      setShowCamera(false);

      // AI reads the M-Pesa amount from the screenshot
      setReadingReceipt(true);
      try {
        const receipt = await analyzeReceiptImage(photo.uri);
        if (receipt.amount > 0) {
          setSalePrice(String(receipt.amount));
          Alert.alert(
            "📱 Amount Detected",
            `KES ${receipt.amount.toLocaleString()} detected from payment receipt${receipt.recipient ? "\nTo: " + receipt.recipient : ""}`
          );
        } else if (receipt.rawText) {
          Alert.alert(
            "📄 Receipt Captured",
            "Could not detect amount. Please enter the sale price manually."
          );
        }
      } catch (e) {
        console.warn("Receipt analysis failed:", e);
      } finally {
        setReadingReceipt(false);
      }
    } catch (e: any) {
      console.warn("Capture proof failed:", e);
      Alert.alert("Error", e?.message || "Failed to capture proof. Please try again.");
    }
  };

  const handleCaptureProofFromGallery = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== "granted") {
        Alert.alert("Permission Denied", "Photo library permission is required.");
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.3,
        allowsEditing: false,
        exif: false,
      });
      if (!result || result.canceled || !result.assets?.[0]) return;
      const imageUri = result.assets[0].uri;
      setProofImage(imageUri);
      setShowCamera(false);
      setReadingReceipt(true);
      try {
        const receipt = await analyzeReceiptImage(imageUri);
        if (receipt.amount > 0) {
          setSalePrice(String(receipt.amount));
          Alert.alert(
            "📱 Amount Detected",
            `KES ${receipt.amount.toLocaleString()} detected from payment receipt${receipt.recipient ? "\nTo: " + receipt.recipient : ""}`
          );
        }
      } catch (e) {
        console.warn("Receipt analysis failed:", e);
      } finally {
        setReadingReceipt(false);
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to pick image.");
    }
  };

  const handleRetakeProof = () => {
    setProofImage(null);
    setShowCamera(true);
  };

  const handleSubmitSale = async () => {
    if (!proofImage || !proofModal.item) return;

    setSubmitting(true);
    try {
      const price = parseFloat(salePrice) || proofModal.item.price || 0;
      const { success, error } = await deductItem(
        proofModal.item.id,
        proofImage,
        price
      );

      if (success) {
        const soldItem = proofModal.item;
        closeModal();
        setLastSaleData(soldItem);
        Alert.alert(
          "✅ Sale Recorded",
          `${soldItem.item_name} deducted. Pending manager review.`,
          [
            { text: "OK" },
            {
              text: "📄 Generate Receipt",
              onPress: () => handleGenerateReceipt(soldItem),
            },
          ]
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

  const handleGenerateReceipt = async (item: InventoryItem) => {
    const receiptData = {
      shopName,
      itemName: item.item_name,
      itemType: item.type,
      price: item.price || 0,
      quantity: 1,
      sellerName: profile?.full_name || "Seller",
      saleDate: new Date().toISOString(),
      proofId: `${item.id}-${Date.now()}`,
    };

    try {
      await shareReceipt(receiptData);
    } catch (error) {
      Alert.alert("Error", "Failed to generate receipt");
    }
  };

  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);
  const lowStockCount = items.filter((i) => i.quantity <= 5 && i.quantity > 0).length;
  const totalValue = items.reduce((sum, i) => sum + (i.price || 0) * i.quantity, 0);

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

      {/* Total Value Banner */}
      {totalValue > 0 && (
        <View className="mx-4 mb-3">
          <GlassCard className="p-3">
            <View className="flex-row items-center justify-center">
              <Ionicons name="wallet" size={18} color="#f59e0b" />
              <Text className="text-amber-400 font-bold text-base ml-2">
                KES {totalValue.toLocaleString()} total value
              </Text>
            </View>
          </GlassCard>
        </View>
      )}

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
        ListHeaderComponent={
          recentProofs.length > 0 ? (
            <View className="mx-4 mb-3">
              <Text className="text-gray-400 text-xs font-medium uppercase tracking-wider mb-2">
                Recent Sales Proofs
              </Text>
              {recentProofs.map((proof) => {
                const itemName = (proof.inventory as any)?.item_name || "Unknown";
                const proofPrice = (proof.inventory as any)?.price || proof.sale_price || 0;
                const statusColor =
                  proof.status === "approved" ? "#22c55e"
                  : proof.status === "rejected" ? "#ef4444"
                  : "#eab308";
                return (
                  <TouchableOpacity
                    key={proof.id}
                    activeOpacity={0.7}
                    onPress={() => proof.proof_url && setViewerProofImage(proof.proof_url)}
                    className="mb-2"
                  >
                    <GlassCard className="p-3">
                      <View className="flex-row items-center">
                        {proof.proof_url ? (
                          <Image
                            source={{ uri: proof.proof_url }}
                            style={{ width: 40, height: 40, borderRadius: 10 }}
                            resizeMode="cover"
                          />
                        ) : (
                          <View
                            className="w-10 h-10 rounded-xl items-center justify-center"
                            style={{ backgroundColor: "rgba(14,165,233,0.1)" }}
                          >
                            <Ionicons name="receipt-outline" size={18} color="#0ea5e9" />
                          </View>
                        )}
                        <View className="flex-1 ml-3">
                          <Text className="text-white font-semibold text-sm">{itemName}</Text>
                          <Text className="text-gray-500 text-xs">
                            KES {proofPrice.toLocaleString()} • {new Date(proof.created_at).toLocaleDateString()}
                          </Text>
                        </View>
                        <View className="flex-row items-center">
                          {proof.status === "pending_review" && (
                            <PulseDot color={statusColor} size={5} />
                          )}
                          <Text className="text-xs font-semibold ml-1" style={{ color: statusColor }}>
                            {proof.status.replace("_", " ")}
                          </Text>
                        </View>
                      </View>
                    </GlassCard>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null
        }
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

              {/* Price Display */}
              {proofModal.item?.price != null && proofModal.item.price > 0 && (
                <View className="flex-row items-center mt-2">
                  <Ionicons name="pricetag" size={16} color="#f59e0b" />
                  <Text className="text-amber-400 text-lg font-bold ml-2">
                    KES {proofModal.item.price.toLocaleString()}
                  </Text>
                  <Text className="text-gray-500 text-sm ml-2">per unit</Text>
                </View>
              )}

              {/* Proof Image Area — inline CameraView */}
              <View
                style={{
                  height: 220,
                  borderRadius: 20,
                  marginTop: 16,
                  overflow: "hidden",
                  borderWidth: 2,
                  borderColor: proofImage ? "#22c55e" : "#1e1e2e",
                  borderStyle: proofImage ? "solid" : "dashed",
                }}
              >
                <View style={{ flex: 1 }}>
                  <CameraView
                    ref={proofCameraRef}
                    style={{
                      width: "100%",
                      height: "100%",
                      opacity: showCamera && !proofImage ? 1 : 0,
                    }}
                    facing="back"
                  />
                </View>
                {proofImage && (
                  <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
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
                      <Text className="text-white text-xs font-bold">✓ Captured</Text>
                    </View>
                  </View>
                )}
              </View>

              {/* Capture / Retake */}
              {!proofImage ? (
                <View className="flex-row mt-3 space-x-3">
                  <View style={{ flex: 1 }}>
                    <GlowButton title="Capture" icon="camera" onPress={handleCaptureProof} variant="primary" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <GlowButton title="Gallery" icon="images" onPress={handleCaptureProofFromGallery} variant="ghost" />
                  </View>
                </View>
              ) : (
                <TouchableOpacity onPress={handleRetakeProof} className="mt-3 items-center py-2">
                  <Text className="text-gray-400 text-sm font-medium">Retake Photo</Text>
                </TouchableOpacity>
              )}

              {/* Price Input */}
              <View className="mt-4">
                <Text className="text-gray-500 text-xs font-medium mb-2">SALE PRICE (KES)</Text>
                <View className="flex-row items-center bg-dark-200 rounded-xl px-4 py-3">
                  <Ionicons name="pricetag" size={18} color="#f59e0b" />
                  <TextInput
                    className="flex-1 text-white text-base ml-3"
                    placeholder="Enter sale price"
                    placeholderTextColor="#4b5563"
                    keyboardType="numeric"
                    value={salePrice}
                    onChangeText={setSalePrice}
                  />
                  {readingReceipt && (
                    <View className="flex-row items-center">
                      <Ionicons name="sync" size={16} color="#0ea5e9" />
                      <Text className="text-cyan-400 text-xs ml-1">Reading...</Text>
                    </View>
                  )}
                </View>
                {proofModal.item?.price != null && proofModal.item.price > 0 && (
                  <TouchableOpacity
                    onPress={() => setSalePrice(String(proofModal.item!.price))}
                    className="mt-2 flex-row items-center"
                  >
                    <Ionicons name="pricetag" size={12} color="#9ca3af" />
                    <Text className="text-gray-500 text-xs ml-1">
                      Tap to use item price: KES {proofModal.item.price.toLocaleString()}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Action Buttons */}
              <View className="mt-4 space-y-3">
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

      {/* Proof Image Full-Screen Viewer */}
      <Modal
        visible={!!viewerProofImage}
        transparent
        animationType="fade"
        onRequestClose={() => setViewerProofImage(null)}
      >
        <View
          style={{
            flex: 1,
            backgroundColor: "rgba(0,0,0,0.95)",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <TouchableOpacity
            onPress={() => setViewerProofImage(null)}
            style={{
              position: "absolute",
              top: 50,
              right: 20,
              width: 40,
              height: 40,
              borderRadius: 20,
              backgroundColor: "rgba(255,255,255,0.15)",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 10,
            }}
          >
            <Ionicons name="close" size={22} color="white" />
          </TouchableOpacity>

          {viewerProofImage && (
            <Image
              source={{ uri: viewerProofImage }}
              style={{ width: "90%", height: "70%", borderRadius: 16 }}
              resizeMode="contain"
            />
          )}

          <View
            style={{
              position: "absolute",
              bottom: 60,
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "rgba(14,165,233,0.15)",
              paddingHorizontal: 16,
              paddingVertical: 8,
              borderRadius: 20,
            }}
          >
            <Ionicons name="receipt" size={16} color="#0ea5e9" />
            <Text style={{ color: "#0ea5e9", fontSize: 13, fontWeight: "600", marginLeft: 6 }}>
              Sale Proof
            </Text>
          </View>
        </View>
      </Modal>
    </View>
  );
}
