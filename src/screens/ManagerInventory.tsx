import React, { useEffect, useState, useCallback, useRef } from "react";
import {
  View,
  Text,
  Image,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Alert,
  Animated,
  Dimensions,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { CameraView } from "expo-camera";
import { LinearGradient } from "expo-linear-gradient";
import { useInventoryStore } from "@/stores/inventoryStore";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlassCard, StatCard, FloatingOrbs, NeonInput, GlowButton } from "@/components/UI";
import { ImageViewer } from "@/components/ImageViewer";
import { shareReceipt } from "@/services/receiptGenerator";
import type { InventoryItem } from "@/types/database";

const { height: SCREEN_HEIGHT } = Dimensions.get("window");

interface Props {
  shopId: string;
  shopName: string;
}

// Animated item with edit + sell buttons
function AnimatedInventoryItem({
  item,
  index,
  onViewImage,
  onEdit,
  onSell,
  onDelete,
}: {
  item: InventoryItem;
  index: number;
  onViewImage: (uri: string, name: string) => void;
  onEdit: (item: InventoryItem) => void;
  onSell: (item: InventoryItem) => void;
  onDelete: (item: InventoryItem) => void;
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
            {item.price > 0 && (
              <Text className="text-green-400 text-sm font-bold mt-1">
                KES {item.price.toLocaleString()}
              </Text>
            )}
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
          {/* Action buttons */}
          <View className="flex-col ml-2">
            <TouchableOpacity
              onPress={() => onEdit(item)}
              activeOpacity={0.7}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: "rgba(14,165,233,0.12)",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 4,
              }}
            >
              <Ionicons name="pencil" size={14} color="#0ea5e9" />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onSell(item)}
              disabled={item.quantity <= 0}
              activeOpacity={0.7}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: item.quantity > 0 ? "rgba(239,68,68,0.12)" : "rgba(55,65,81,0.3)",
                alignItems: "center",
                justifyContent: "center",
                opacity: item.quantity > 0 ? 1 : 0.4,
                marginBottom: 4,
              }}
            >
              <Ionicons name="cart" size={14} color={item.quantity > 0 ? "#ef4444" : "#6b7280"} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => onDelete(item)}
              activeOpacity={0.7}
              style={{
                width: 34,
                height: 34,
                borderRadius: 10,
                backgroundColor: "rgba(239,68,68,0.08)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="trash" size={14} color="#ef4444" />
            </TouchableOpacity>
          </View>
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

const VALID_TYPES = ["electronics", "clothing", "grocery", "accessories", "general"];

export default function ManagerInventory({ shopId, shopName }: Props) {
  const { items, loading, fetchInventory, updateItem, deductItem, deleteItem } = useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [viewerImage, setViewerImage] = useState<{ uri: string; name: string } | null>(null);

  // Edit modal state
  const [editModal, setEditModal] = useState<{
    visible: boolean;
    item: InventoryItem | null;
  }>({ visible: false, item: null });
  const [editName, setEditName] = useState("");
  const [editType, setEditType] = useState("general");
  const [editQuantity, setEditQuantity] = useState("");
  const [editPrice, setEditPrice] = useState("");
  const [saving, setSaving] = useState(false);
  const editModalSlide = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const editModalOpacity = useRef(new Animated.Value(0)).current;

  // Sell modal state
  const [sellModal, setSellModal] = useState<{
    visible: boolean;
    item: InventoryItem | null;
  }>({ visible: false, item: null });
  const [sellPrice, setSellPrice] = useState("");
  const [proofImage, setProofImage] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(true);
  const proofCameraRef = useRef<any>(null);
  const [submitting, setSubmitting] = useState(false);
  const sellModalSlide = useRef(new Animated.Value(SCREEN_HEIGHT)).current;
  const sellModalOpacity = useRef(new Animated.Value(0)).current;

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
  const totalValue = items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  const handleViewImage = (uri: string, name: string) => {
    setViewerImage({ uri, name });
  };

  // ─── Edit Modal ───────────────────────────────────────────
  const openEditModal = (item: InventoryItem) => {
    setEditModal({ visible: true, item });
    setEditName(item.item_name);
    setEditType(item.type);
    setEditQuantity(String(item.quantity));
    setEditPrice(String(item.price || ""));
    Animated.parallel([
      Animated.spring(editModalSlide, {
        toValue: 0,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(editModalOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const closeEditModal = () => {
    Animated.parallel([
      Animated.timing(editModalSlide, {
        toValue: SCREEN_HEIGHT,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(editModalOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setEditModal({ visible: false, item: null });
      setEditName("");
      setEditType("general");
      setEditQuantity("");
      setEditPrice("");
    });
  };

  const handleSaveEdit = async () => {
    if (!editModal.item) return;

    const qty = parseInt(editQuantity, 10);
    if (isNaN(qty) || qty < 0) {
      Alert.alert("Invalid Quantity", "Quantity must be a number 0 or greater.");
      return;
    }

    const price = parseFloat(editPrice) || 0;
    if (price < 0) {
      Alert.alert("Invalid Price", "Price must be 0 or greater.");
      return;
    }

    setSaving(true);
    try {
      const { success, error } = await updateItem(editModal.item.id, {
        item_name: editName.trim(),
        type: editType,
        quantity: qty,
        price,
      });

      if (success) {
        closeEditModal();
        Alert.alert("✅ Updated", "Item has been updated successfully.");
      } else {
        Alert.alert("Error", error || "Failed to update item");
      }
    } catch (err) {
      Alert.alert("Error", "Something went wrong");
    } finally {
      setSaving(false);
    }
  };

  // ─── Sell Modal ───────────────────────────────────────────
  const openSellModal = (item: InventoryItem) => {
    setSellModal({ visible: true, item });
    setSellPrice(String(item.price || ""));
    setProofImage(null);
    setShowCamera(true);
    Animated.parallel([
      Animated.spring(sellModalSlide, {
        toValue: 0,
        friction: 8,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(sellModalOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const closeSellModal = () => {
    Animated.parallel([
      Animated.timing(sellModalSlide, {
        toValue: SCREEN_HEIGHT,
        duration: 300,
        useNativeDriver: true,
      }),
      Animated.timing(sellModalOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start(() => {
      setSellModal({ visible: false, item: null });
      setSellPrice("");
      setProofImage(null);
      setShowCamera(true);
    });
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
        quality: 0.5,
        allowsEditing: false,
        exif: false,
      });
      if (!result || result.canceled || !result.assets?.[0]) return;
      setProofImage(result.assets[0].uri);
      setShowCamera(false);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to pick image.");
    }
  };

  const handleCaptureProof = async () => {
    if (!proofCameraRef.current) {
      Alert.alert("Error", "Camera not ready. Please try again.");
      return;
    }
    try {
      const photo = await proofCameraRef.current.takePictureAsync({
        quality: 0.5,
        skipProcessing: true,
      });
      if (photo?.uri) {
        setProofImage(photo.uri);
        setShowCamera(false);
      }
    } catch (error: any) {
      console.warn("Capture proof failed:", error);
      Alert.alert("Error", error?.message || "Failed to capture proof. Please try again.");
    }
  };

  const handleRetakeProof = () => {
    setProofImage(null);
    setShowCamera(true);
  };

  const handleSubmitSale = async () => {
    if (!proofImage || !sellModal.item) return;

    const price = parseFloat(sellPrice) || 0;

    setSubmitting(true);
    try {
      const { success, error } = await deductItem(
        sellModal.item.id,
        proofImage,
        price
      );

      if (success) {
        const soldItem = sellModal.item;
        const salePrice = parseFloat(sellPrice) || soldItem.price || 0;
        closeSellModal();
        Alert.alert(
          "✅ Sale Auto-Approved",
          `${soldItem.item_name} deducted and auto-approved.`,
          [
            { text: "OK" },
            {
              text: "📄 Generate Receipt",
              onPress: async () => {
                try {
                  await shareReceipt({
                    shopName,
                    itemName: soldItem.item_name,
                    itemType: soldItem.type,
                    price: salePrice,
                    quantity: 1,
                    sellerName: "Manager",
                    saleDate: new Date().toISOString(),
                    proofId: `${soldItem.id}-${Date.now()}`,
                  });
                } catch (e) {
                  Alert.alert("Error", "Failed to generate receipt");
                }
              },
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

  const handleDeleteItem = (item: InventoryItem) => {
    Alert.alert(
      "Delete Item",
      `Are you sure you want to delete "${item.item_name}"?\n\nThis will remove the item and all its stock permanently.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            const { success, error } = await deleteItem(item.id);
            if (success) {
              Alert.alert("✅ Deleted", `"${item.item_name}" has been removed.`);
            } else {
              Alert.alert("Error", error || "Failed to delete item");
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item, index }: { item: InventoryItem; index: number }) => (
    <AnimatedInventoryItem
      item={item}
      index={index}
      onViewImage={handleViewImage}
      onEdit={openEditModal}
      onSell={openSellModal}
      onDelete={handleDeleteItem}
    />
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
        <StatCard
          icon="cash"
          value={`KES ${totalValue.toLocaleString()}`}
          label="Stock Value"
          color="#8b5cf6"
          gradient={["#111827", "#1f0c24"]}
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

      {/* ═══════════════════ EDIT MODAL ═══════════════════ */}
      <Modal
        visible={editModal.visible}
        transparent
        animationType="none"
        onRequestClose={closeEditModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <Animated.View
            style={{
              flex: 1,
              backgroundColor: `rgba(0,0,0,${editModalOpacity.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.7],
              })})`,
            }}
          >
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={closeEditModal}
            />
            <Animated.View
              style={{
                transform: [{ translateY: editModalSlide }],
                backgroundColor: "#181825",
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                paddingBottom: 34,
              }}
            >
              <View className="items-center pt-3 pb-2">
                <View className="w-10 h-1 rounded-full" style={{ backgroundColor: "#374151" }} />
              </View>

              <View className="px-6">
                <View className="flex-row items-center justify-between mb-4">
                  <Text className="text-white text-2xl font-bold">
                    Edit Item
                  </Text>
                  <TouchableOpacity
                    onPress={closeEditModal}
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 16,
                      backgroundColor: "rgba(239,68,68,0.12)",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="close" size={18} color="#ef4444" />
                  </TouchableOpacity>
                </View>

                <NeonInput
                  label="Item Name"
                  icon="cube"
                  value={editName}
                  onChangeText={setEditName}
                  placeholder="Enter item name"
                />

                {/* Type Selector */}
                <Text className="text-gray-400 text-sm mb-2 ml-1 font-medium">
                  Item Type
                </Text>
                <View className="flex-row flex-wrap mb-4 gap-2">
                  {VALID_TYPES.map((type) => {
                    const typeColors: Record<string, string> = {
                      electronics: "#0ea5e9",
                      clothing: "#8b5cf6",
                      grocery: "#22c55e",
                      accessories: "#f59e0b",
                      general: "#6b7280",
                    };
                    const isSelected = editType === type;
                    const color = typeColors[type];
                    return (
                      <TouchableOpacity
                        key={type}
                        onPress={() => setEditType(type)}
                        activeOpacity={0.7}
                        style={{
                          paddingHorizontal: 14,
                          paddingVertical: 8,
                          borderRadius: 12,
                          backgroundColor: isSelected ? `${color}25` : "rgba(30,30,46,0.8)",
                          borderWidth: 1.5,
                          borderColor: isSelected ? color : "rgba(255,255,255,0.06)",
                        }}
                      >
                        <Text
                          className="text-sm font-semibold capitalize"
                          style={{ color: isSelected ? color : "#6b7280" }}
                        >
                          {type}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <NeonInput
                  label="Quantity"
                  icon="layers"
                  value={editQuantity}
                  onChangeText={setEditQuantity}
                  placeholder="0"
                  keyboardType="numeric"
                />

                <NeonInput
                  label="Price (KES)"
                  icon="cash"
                  value={editPrice}
                  onChangeText={setEditPrice}
                  placeholder="0.00"
                  keyboardType="decimal-pad"
                />

                {/* Action Buttons */}
                <View className="mt-3 space-y-3">
                  <GlowButton
                    title={saving ? "Saving..." : "Save Changes"}
                    icon="checkmark-circle"
                    variant="primary"
                    loading={saving}
                    disabled={!editName.trim() || saving}
                    size="lg"
                    onPress={handleSaveEdit}
                  />
                  <GlowButton
                    title="Cancel"
                    variant="ghost"
                    size="md"
                    onPress={closeEditModal}
                  />
                </View>
              </View>
            </Animated.View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>

      {/* ═══════════════════ SELL MODAL ═══════════════════ */}
      <Modal
        visible={sellModal.visible}
        transparent
        animationType="none"
        onRequestClose={closeSellModal}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
          <Animated.View
            style={{
              flex: 1,
              backgroundColor: `rgba(0,0,0,${sellModalOpacity.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 0.7],
              })})`,
            }}
          >
            <TouchableOpacity
              style={{ flex: 1 }}
              activeOpacity={1}
              onPress={closeSellModal}
            />
            <Animated.View
              style={{
                transform: [{ translateY: sellModalSlide }],
                backgroundColor: "#181825",
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                paddingBottom: 34,
              }}
            >
              <View className="items-center pt-3 pb-2">
                <View className="w-10 h-1 rounded-full" style={{ backgroundColor: "#374151" }} />
              </View>

              <View className="px-6">
                <Text className="text-white text-2xl font-bold">
                  Record Sale
                </Text>
                <Text className="text-gray-400 mt-1">
                  {sellModal.item?.item_name}
                </Text>
                {sellModal.item && sellModal.item.price > 0 && (
                  <Text className="text-green-400 text-sm font-bold mt-1">
                    Listed Price: KES {sellModal.item.price.toLocaleString()}
                  </Text>
                )}

                {/* Sale Price Input */}
                <NeonInput
                  label="Sale Price (KES)"
                  icon="cash"
                  value={sellPrice}
                  onChangeText={setSellPrice}
                  placeholder="Enter sale price"
                  keyboardType="decimal-pad"
                />

                {/* Proof Image Area — inline CameraView */}
                <View
                  style={{
                    height: 200,
                    borderRadius: 20,
                    marginTop: 12,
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
                    {!showCamera && !proofImage && (
                      <View style={{ flex: 1, backgroundColor: "#11111b", alignItems: "center", justifyContent: "center" }}>
                        <Ionicons name="camera" size={32} color="#4b5563" />
                        <Text className="text-gray-500 mt-2">Tap Capture below</Text>
                      </View>
                    )}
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
                    onPress={closeSellModal}
                  />
                </View>
              </View>
            </Animated.View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}
