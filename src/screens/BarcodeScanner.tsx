import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Alert,
  Animated,
  Easing,
  Image,
  Modal,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { QuantityPicker } from "@/components/QuantityPicker";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { useInventoryStore } from "@/stores/inventoryStore";
import { useShops } from "@/hooks/useShops";
import {
  GlowButton,
  GlassCard,
  FloatingOrbs,
} from "@/components/UI";
import { ShopSelector } from "@/components/ShopSelector";
import {
  lookupBarcode,
  generateTagsFromLookup,
  type BarcodeLookupResult,
} from "@/services/barcodeLookup";
import { sendNewItemAddedNotification } from "@/services/notifications";
import type { InventoryItem } from "@/types/database";

type ScanState = "idle" | "scanning" | "found_local" | "found_external" | "not_found";

export default function BarcodeScanner() {
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);
  const [scanned, setScanned] = useState(false);
  const [scannedData, setScannedData] = useState<string | null>(null);
  const [scanState, setScanState] = useState<ScanState>("idle");

  // Local match
  const [matchedItem, setMatchedItem] = useState<InventoryItem | null>(null);

  // External lookup
  const [externalResult, setExternalResult] =
    useState<BarcodeLookupResult | null>(null);

  // Quantity picker
  const [quantity, setQuantity] = useState(1);

  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState(false);
  const [selectedShop, setSelectedShop] = useState("");
  const { shops } = useShops();
  const { profile } = useAuthStore();
  const { upsertItem, deductItem } = useInventoryStore();

  // Quick sell state for sellers
  const [sellModalVisible, setSellModalVisible] = useState(false);
  const [sellProofImage, setSellProofImage] = useState<string | null>(null);
  const [sellSubmitting, setSellSubmitting] = useState(false);
  const [sellShowCamera, setSellShowCamera] = useState(true);
  const sellCameraRef = useRef<any>(null);

  // Animations
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const resultSlide = useRef(new Animated.Value(30)).current;
  const resultOpacity = useRef(new Animated.Value(0)).current;

  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => {
    if (permission?.granted) {
      setHasPermission(true);
    } else if (permission && !permission.granted) {
      setHasPermission(false);
    }
  }, [permission]);

  useEffect(() => {
    if (shops.length > 0 && !selectedShop) {
      setSelectedShop(shops[0].id);
    }
  }, [shops]);

  // Scanning line animation
  useEffect(() => {
    if (!scanned) {
      Animated.loop(
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      ).start();
    }
  }, [scanned]);

  const scanLineY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 280],
  });

  const animateResult = () => {
    resultSlide.setValue(30);
    resultOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(resultSlide, {
        toValue: 0,
        friction: 5,
        tension: 40,
        useNativeDriver: true,
      }),
      Animated.timing(resultOpacity, {
        toValue: 1,
        duration: 300,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const handleBarCodeScanned = async ({
    type,
    data,
  }: {
    type: string;
    data: string;
  }) => {
    if (scanned) return;

    setScanned(true);
    setScannedData(data);
    setSearching(true);
    setQuantity(1);
    setMatchedItem(null);
    setExternalResult(null);

    try {
      // Step 1: Search local inventory
      let searchResult: InventoryItem | null = null;

      try {
        const parsed = JSON.parse(data);
        if (parsed.item_name && parsed.shop_id) {
          const { data: item } = await supabase
            .from("inventory")
            .select("*")
            .eq("shop_id", parsed.shop_id)
            .eq("item_name", parsed.item_name)
            .single();
          searchResult = item as InventoryItem;
        }
      } catch {
        // Not JSON — search by barcode in tags or item_name
        const shopFilter =
          profile?.role === "manager"
            ? {}
            : { shop_id: profile?.shop_id };

        // Search by barcode in tags
        const { data: tagResults } = await supabase
          .from("inventory")
          .select("*")
          .contains("tags", [`barcode:${data}`])
          .match(shopFilter)
          .limit(1);

        if (tagResults && tagResults.length > 0) {
          searchResult = tagResults[0] as InventoryItem;
        } else {
          // Try matching by item_name
          const { data: nameResults } = await supabase
            .from("inventory")
            .select("*")
            .ilike("item_name", `%${data}%`)
            .match(shopFilter)
            .limit(1);

          if (nameResults && nameResults.length > 0) {
            searchResult = nameResults[0] as InventoryItem;
          }
        }
      }

      if (searchResult) {
        // Found locally
        setMatchedItem(searchResult);
        setScanState("found_local");
        animateResult();
        setSearching(false);
        return;
      }

      // Step 2: Not found locally — look up externally
      const external = await lookupBarcode(data);

      if (external) {
        setExternalResult(external);
        setScanState("found_external");
        animateResult();
      } else {
        setScanState("not_found");
        animateResult();
      }
    } catch (error) {
      Alert.alert("Scan Error", "Could not process barcode data.");
      setScanState("not_found");
      animateResult();
    } finally {
      setSearching(false);
    }
  };

  const handleAddFromLookup = async () => {
    if (!externalResult || !selectedShop) return;

    setAdding(true);
    try {
      const tags = generateTagsFromLookup(externalResult);

      const { success, error } = await upsertItem(
        selectedShop,
        externalResult.name,
        externalResult.category,
        tags,
        quantity,
        externalResult.imageUrl
      );

      if (success) {
        // Send notification to managers
        const shopName = shops.find((s) => s.id === selectedShop)?.name || "Unknown Shop";
        const sellerName = profile?.full_name || "Someone";
        await sendNewItemAddedNotification(externalResult.name, sellerName, shopName);

        Alert.alert(
          "✅ Product Added",
          `${quantity > 1 ? `${quantity}x ` : ""}${externalResult.name} added to ${shopName}`
        );
        resetScanner();
      } else {
        Alert.alert("Error", error || "Failed to add product");
      }
    } catch (error) {
      Alert.alert("Error", "Something went wrong");
    } finally {
      setAdding(false);
    }
  };

  const resetScanner = () => {
    setScanned(false);
    setScannedData(null);
    setMatchedItem(null);
    setExternalResult(null);
    setScanState("idle");
    setQuantity(1);
    setSellModalVisible(false);
    setSellProofImage(null);
    setSellShowCamera(true);
    resultSlide.setValue(30);
    resultOpacity.setValue(0);
  };

  // Quick sell for sellers
  const handleQuickSell = async () => {
    if (!matchedItem || !sellProofImage) return;

    setSellSubmitting(true);
    try {
      const { success, error } = await deductItem(
        matchedItem.id,
        sellProofImage,
        matchedItem.price || 0
      );

      if (success) {
        setSellModalVisible(false);
        setSellProofImage(null);
        Alert.alert(
          "✅ Sale Recorded",
          `${matchedItem.item_name} deducted. Pending manager review.`,
          [{ text: "OK" }, { text: "Scan Again", onPress: resetScanner }]
        );
      } else {
        Alert.alert("Error", error || "Failed to record sale");
      }
    } catch (e) {
      Alert.alert("Error", "Something went wrong");
    } finally {
      setSellSubmitting(false);
    }
  };

  const handleCaptureSaleProof = async () => {
    try {
      if (!sellCameraRef.current) {
        Alert.alert("Error", "Camera not ready. Please try again.");
        return;
      }

      const photo = await sellCameraRef.current.takePictureAsync({
        quality: 0.3,
        skipProcessing: true,
      });

      if (photo?.uri) {
        setSellProofImage(photo.uri);
        setSellShowCamera(false);
      }
    } catch (error: any) {
      console.warn("Capture sale proof failed:", error);
      Alert.alert("Error", error?.message || "Failed to capture proof. Please try again.");
    }
  };

  const handleCaptureSaleProofFromGallery = async () => {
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

      if (!result || result.canceled || !result.assets?.[0]) {
        return;
      }

      setSellProofImage(result.assets[0].uri);
      setSellShowCamera(false);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to pick image.");
    }
  };

  const retakeSellProof = () => {
    setSellProofImage(null);
    setSellShowCamera(true);
  };

  if (hasPermission === null || !permission) {
    return (
      <View
        className="flex-1 items-center justify-center"
        style={{ backgroundColor: "#0c0c14" }}
      >
        <Ionicons name="scan" size={48} color="#374151" />
        <Text className="text-gray-500 mt-3">
          Requesting camera permission...
        </Text>
      </View>
    );
  }

  if (hasPermission === false) {
    return (
      <View
        className="flex-1 items-center justify-center px-8"
        style={{ backgroundColor: "#0c0c14" }}
      >
        <FloatingOrbs />
        <Ionicons name="scan-outline" size={64} color="#374151" />
        <Text className="text-white text-xl font-bold mt-4">
          Camera Permission Required
        </Text>
        <Text className="text-gray-400 mt-2 text-center">
          Allow camera access to scan barcodes and QR codes
        </Text>
        <View className="mt-6">
          <GlowButton
            title="Grant Permission"
            icon="camera"
            onPress={requestPermission}
          />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      {/* Camera Scanner */}
      {!scanned && (
        <View style={{ flex: 1 }}>
          <CameraView
            style={{ flex: 1 }}
            barcodeScannerSettings={{
              barcodeTypes: ["ean13", "ean8", "upc_a", "upc_e", "qr", "datamatrix"],
            }}
            onBarcodeScanned={scanned ? undefined : handleBarCodeScanned}
          />

          {/* Overlay */}
          <View
            style={{
              position: "absolute",
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
            }}
          >
            {/* Dark overlay with cutout */}
            <View
              style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)" }}
            >
              <View style={{ flex: 1 }} />
              <View
                style={{
                  height: 280,
                  marginHorizontal: 40,
                  backgroundColor: "transparent",
                }}
              />
              <View style={{ flex: 1 }} />
            </View>

            {/* Scan frame */}
            <View
              style={{
                position: "absolute",
                top: "50%",
                left: 40,
                right: 40,
                height: 280,
                marginTop: -140,
              }}
            >
              {/* Corner brackets */}
              {[
                { top: 0, left: 0 },
                { top: 0, right: 0 },
                { bottom: 0, left: 0 },
                { bottom: 0, right: 0 },
              ].map((pos, i) => (
                <View
                  key={i}
                  style={[
                    {
                      position: "absolute",
                      width: 30,
                      height: 30,
                      borderColor: "#0ea5e9",
                      borderLeftWidth: i % 2 === 0 ? 4 : 0,
                      borderRightWidth: i % 2 === 1 ? 4 : 0,
                      borderTopWidth: i < 2 ? 4 : 0,
                      borderBottomWidth: i >= 2 ? 4 : 0,
                    },
                    pos as any,
                  ]}
                />
              ))}

              {/* Scanning line */}
              <Animated.View
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  height: 3,
                  backgroundColor: "#0ea5e9",
                  transform: [{ translateY: scanLineY }],
                  shadowColor: "#0ea5e9",
                  shadowOffset: { width: 0, height: 0 },
                  shadowOpacity: 0.8,
                  shadowRadius: 10,
                }}
              />
            </View>

            {/* Instructions */}
            <View
              style={{
                position: "absolute",
                bottom: 100,
                left: 0,
                right: 0,
                alignItems: "center",
              }}
            >
              <Text className="text-white font-semibold text-base">
                Point camera at barcode or QR code
              </Text>
            </View>
          </View>
        </View>
      )}

      {/* Result View */}
      {scanned && (
        <View className="flex-1 px-4 pt-4 pb-4">
          <FloatingOrbs />

          {/* Scanned Data */}
          <GlassCard className="p-4 mb-3" glowColor="#0ea5e9">
            <View className="flex-row items-center mb-2">
              <Ionicons name="barcode" size={20} color="#0ea5e9" />
              <Text className="text-gray-400 text-sm ml-2">
                Scanned Code
              </Text>
            </View>
            <Text className="text-white font-mono text-base break-all">
              {scannedData}
            </Text>
          </GlassCard>

          {/* Searching indicator */}
          {searching && (
            <GlassCard className="p-4 mb-3">
              <View className="flex-row items-center">
                <Ionicons name="search" size={20} color="#f59e0b" />
                <Text className="text-gray-400 ml-3">
                  Searching inventory & product databases...
                </Text>
              </View>
            </GlassCard>
          )}

          {/* Shop Selector (for adding new items) */}
          {scanState === "found_external" && (
            <ShopSelector
              shops={shops}
              selectedShopId={selectedShop}
              onSelect={setSelectedShop}
            />
          )}

          {/* Matched Item (local) */}
          {matchedItem && (
            <Animated.View
              style={{
                transform: [{ translateY: resultSlide }],
                opacity: resultOpacity,
              }}
            >
              <GlassCard className="p-5 mb-3" glowColor="#22c55e">
                <View className="flex-row items-center mb-3">
                  <LinearGradient
                    colors={["#22c55e", "#16a34a"]}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="checkmark" size={20} color="white" />
                  </LinearGradient>
                  <Text className="text-white font-bold text-lg ml-3">
                    Found in Inventory
                  </Text>
                </View>

                {matchedItem.image_url && (
                  <Image
                    source={{ uri: matchedItem.image_url }}
                    style={{
                      width: "100%",
                      height: 160,
                      borderRadius: 16,
                      marginBottom: 12,
                    }}
                    resizeMode="cover"
                  />
                )}

                <View className="space-y-2">
                  <View className="flex-row justify-between py-2 border-b border-white/5">
                    <Text className="text-gray-500">Name</Text>
                    <Text className="text-white font-medium">
                      {matchedItem.item_name}
                    </Text>
                  </View>
                  <View className="flex-row justify-between py-2 border-b border-white/5">
                    <Text className="text-gray-500">Type</Text>
                    <Text className="text-white font-medium capitalize">
                      {matchedItem.type}
                    </Text>
                  </View>
                  <View className="flex-row justify-between py-2 border-b border-white/5">
                    <Text className="text-gray-500">Quantity</Text>
                    <Text
                      className="font-bold text-lg"
                      style={{
                        color:
                          matchedItem.quantity > 10
                            ? "#22c55e"
                            : matchedItem.quantity > 0
                            ? "#f59e0b"
                            : "#ef4444",
                      }}
                    >
                      {matchedItem.quantity}
                    </Text>
                  </View>
                  {matchedItem.price != null && matchedItem.price > 0 && (
                    <View className="flex-row justify-between py-2 border-b border-white/5">
                      <Text className="text-gray-500">Price</Text>
                      <View className="flex-row items-center">
                        <Ionicons name="pricetag" size={14} color="#f59e0b" />
                        <Text className="text-amber-400 font-bold ml-1">
                          KES {matchedItem.price.toLocaleString()}
                        </Text>
                      </View>
                    </View>
                  )}
                  <View className="flex-row justify-between py-2">
                    <Text className="text-gray-500">Tags</Text>
                    <Text className="text-white font-medium">
                      {matchedItem.tags?.join(", ") || "None"}
                    </Text>
                  </View>
                </View>
              </GlassCard>

              {/* Quick Sell button for sellers and managers */}
              {(profile?.role === "seller" || profile?.role === "manager") && matchedItem.quantity > 0 && (
                <View className="mt-3">
                  <GlowButton
                    title="Quick Sell - Capture Proof"
                    icon="camera"
                    variant="danger"
                    size="lg"
                    onPress={() => setSellModalVisible(true)}
                  />
                </View>
              )}
            </Animated.View>
          )}

          {/* External Lookup Result */}
          {externalResult && (
            <Animated.View
              style={{
                transform: [{ translateY: resultSlide }],
                opacity: resultOpacity,
              }}
            >
              <GlassCard className="p-5 mb-3" glowColor="#8b5cf6">
                <View className="flex-row items-center mb-3">
                  <LinearGradient
                    colors={["#8b5cf6", "#7c3aed"]}
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 12,
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <Ionicons name="globe" size={20} color="white" />
                  </LinearGradient>
                  <View className="ml-3 flex-1">
                    <Text className="text-white font-bold text-lg">
                      Found Online
                    </Text>
                    <Text className="text-gray-500 text-xs">
                      via {externalResult.source}
                    </Text>
                  </View>
                </View>

                {externalResult.imageUrl && (
                  <Image
                    source={{ uri: externalResult.imageUrl }}
                    style={{
                      width: "100%",
                      height: 180,
                      borderRadius: 16,
                      marginBottom: 12,
                    }}
                    resizeMode="contain"
                  />
                )}

                <View className="space-y-2">
                  <View className="flex-row justify-between py-2 border-b border-white/5">
                    <Text className="text-gray-500">Name</Text>
                    <Text className="text-white font-medium">
                      {externalResult.name}
                    </Text>
                  </View>
                  <View className="flex-row justify-between py-2 border-b border-white/5">
                    <Text className="text-gray-500">Brand</Text>
                    <Text className="text-white font-medium">
                      {externalResult.brand}
                    </Text>
                  </View>
                  <View className="flex-row justify-between py-2">
                    <Text className="text-gray-500">Category</Text>
                    <Text className="text-white font-medium capitalize">
                      {externalResult.category}
                    </Text>
                  </View>
                </View>

                {/* Quantity Picker */}
                <View className="mt-4 mb-2">
                  <QuantityPicker
                    quantity={quantity}
                    onChange={setQuantity}
                  />
                </View>

                {/* Add button */}
                <View className="mt-4">
                  <GlowButton
                    title={
                      adding
                        ? "Adding..."
                        : `Add ${quantity > 1 ? `${quantity}x ` : ""}to ${shops.find((s) => s.id === selectedShop)?.name || "Shop"}`
                    }
                    icon="add-circle"
                    onPress={handleAddFromLookup}
                    variant="success"
                    size="lg"
                    loading={adding}
                    disabled={adding || !selectedShop}
                  />
                </View>
              </GlassCard>
            </Animated.View>
          )}

          {/* No match found */}
          {!searching && scanState === "not_found" && (
            <Animated.View
              style={{
                transform: [{ translateY: resultSlide }],
                opacity: resultOpacity,
              }}
            >
              <GlassCard className="p-5 mb-3">
                <View className="flex-row items-center mb-3">
                  <Ionicons
                    name="help-circle"
                    size={24}
                    color="#f59e0b"
                  />
                  <Text className="text-white font-bold text-lg ml-3">
                    Not Found Anywhere
                  </Text>
                </View>
                {profile?.role === "manager" ? (
                  <>
                    <Text className="text-gray-400 mb-4">
                      This barcode wasn't found in your inventory or in external product databases.
                    </Text>
                    <GlowButton
                      title="Scan with AI Camera"
                      icon="camera"
                      onPress={resetScanner}
                      variant="primary"
                      size="md"
                    />
                  </>
                ) : (
                  <>
                    <Text className="text-gray-400 mb-2">
                      This product isn't in the system yet.
                    </Text>
                    <Text className="text-gray-500 text-sm">
                      Contact your manager to add this product, or ask them to scan it with the AI Camera.
                    </Text>
                  </>
                )}
              </GlassCard>
            </Animated.View>
          )}

          {/* Actions */}
          <View className="mt-3">
            <GlowButton
              title="Scan Again"
              icon="scan"
              onPress={resetScanner}
              variant="primary"
              size="lg"
            />
          </View>
        </View>
      )}

      {/* Quick Sell Modal for Sellers */}
      <Modal
        visible={sellModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setSellModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.7)", justifyContent: "flex-end" }}>
          <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={() => setSellModalVisible(false)} />
          <View style={{ backgroundColor: "#181825", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 24, paddingBottom: 40 }}>
            <View className="items-center mb-4">
              <View className="w-10 h-1 rounded-full" style={{ backgroundColor: "#374151" }} />
            </View>
            <Text className="text-white text-xl font-bold">Quick Sell</Text>
            <Text className="text-gray-500 text-sm mt-1">{matchedItem?.item_name}</Text>

            {matchedItem?.price != null && matchedItem.price > 0 && (
              <View className="flex-row items-center mt-2">
                <Ionicons name="pricetag" size={16} color="#f59e0b" />
                <Text className="text-amber-400 text-lg font-bold ml-2">KES {matchedItem.price.toLocaleString()}</Text>
              </View>
            )}

            {/* Proof Capture - In-app Camera (stable like AI scan) */}
            <View
              style={{
                height: 220,
                borderRadius: 16,
                marginTop: 16,
                overflow: "hidden",
                borderWidth: 2,
                borderColor: sellProofImage ? "#22c55e" : "#1e1e2e",
                borderStyle: sellProofImage ? "solid" : "dashed",
              }}
            >
              {/* CameraView is ALWAYS mounted — hides via opacity when not in use */}
              <View style={{ flex: 1 }}>
                <CameraView
                  ref={sellCameraRef}
                  style={{
                    width: "100%",
                    height: "100%",
                    opacity: sellShowCamera && !sellProofImage ? 1 : 0,
                  }}
                  facing="back"
                />
                {/* Camera overlay corners */}
                {sellShowCamera && !sellProofImage && [
                  { top: 8, left: 8 },
                  { top: 8, right: 8 },
                  { bottom: 8, left: 8 },
                  { bottom: 8, right: 8 },
                ].map((pos, i) => (
                  <View
                    key={i}
                    style={[
                      {
                        position: "absolute",
                        width: 20,
                        height: 20,
                        borderColor: "#0ea5e9",
                        borderLeftWidth: i % 2 === 0 ? 3 : 0,
                        borderRightWidth: i % 2 === 1 ? 3 : 0,
                        borderTopWidth: i < 2 ? 3 : 0,
                        borderBottomWidth: i >= 2 ? 3 : 0,
                      },
                      pos as any,
                    ]}
                  />
                ))}
                {sellShowCamera && !sellProofImage && (
                  <View style={{ position: "absolute", bottom: 10, left: 0, right: 0, alignItems: "center" }}>
                    <Text className="text-white text-xs font-medium" style={{ textShadowColor: 'rgba(0,0,0,0.8)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 4 }}>
                      Align receipt in frame
                    </Text>
                  </View>
                )}
              </View>
              {sellProofImage && (
                <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
                  <Image source={{ uri: sellProofImage }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                  <View style={{ position: "absolute", top: 10, right: 10, backgroundColor: "rgba(34,197,94,0.9)", borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3 }}>
                    <Text className="text-white text-xs font-bold">✓ Captured</Text>
                  </View>
                </View>
              )}
            </View>

            {/* Capture buttons */}
            {!sellProofImage ? (
              <View className="flex-row mt-4 space-x-3">
                <View style={{ flex: 1 }}>
                  <GlowButton
                    title="Take Photo"
                    icon="camera"
                    onPress={handleCaptureSaleProof}
                    variant="primary"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <GlowButton
                    title="Gallery"
                    icon="images"
                    onPress={handleCaptureSaleProofFromGallery}
                    variant="ghost"
                  />
                </View>
              </View>
            ) : (
              <TouchableOpacity onPress={retakeSellProof} className="mt-3 items-center py-2">
                <Text className="text-gray-400 text-sm font-medium">Retake Photo</Text>
              </TouchableOpacity>
            )}

            <View className="mt-4 space-y-3">
              <GlowButton
                title={sellSubmitting ? "Uploading..." : "Confirm Sale (-1)"}
                icon="checkmark-circle"
                variant={sellProofImage ? "danger" : "ghost"}
                loading={sellSubmitting}
                disabled={!sellProofImage || sellSubmitting}
                size="lg"
                onPress={handleQuickSell}
              />
              <GlowButton title="Cancel" variant="ghost" size="md" onPress={() => { setSellModalVisible(false); setSellShowCamera(true); }} />
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
