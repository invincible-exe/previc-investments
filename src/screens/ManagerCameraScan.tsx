import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Animated,
  Easing,
  TextInput,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { LinearGradient } from "expo-linear-gradient";
import { analyzeProductImage } from "@/services/aiVision";
import { uploadInventoryImage } from "@/services/storage";
import { useInventoryStore } from "@/stores/inventoryStore";
import { useShops } from "@/hooks/useShops";
import { Ionicons } from "@expo/vector-icons";
import {
  GlowButton,
  GlassCard,
  FloatingOrbs,
} from "@/components/UI";
import { QuantityPicker } from "@/components/QuantityPicker";
import { ShopSelector } from "@/components/ShopSelector";
import type { AnalyzedProduct } from "@/types/database";

export default function ManagerCameraScan() {
  const { shops } = useShops();
  const [selectedShop, setSelectedShop] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalyzedProduct | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [price, setPrice] = useState("");
  const [showCamera, setShowCamera] = useState(true);
  const cameraRef = useRef<any>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const { upsertItem } = useInventoryStore();
  const [permission, requestPermission] = useCameraPermissions();

  useEffect(() => {
    if (shops.length > 0 && !selectedShop) {
      setSelectedShop(shops[0].id);
    }
  }, [shops]);

  // Animations
  const scanLineAnim = useRef(new Animated.Value(0)).current;
  const resultSlide = useRef(new Animated.Value(30)).current;
  const resultOpacity = useRef(new Animated.Value(0)).current;
  const cameraBorder = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (analyzing) {
      Animated.loop(
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1500,
          easing: Easing.linear,
          useNativeDriver: true,
        })
      ).start();
    }
  }, [analyzing]);

  const scanLineY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 280],
  });

  const processImage = async (uri: string) => {
    // Cancel any previous scan still in flight
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;

    setCapturedImage(uri);
    setShowCamera(false);
    setAnalyzing(true);
    setResult(null);
    resultSlide.setValue(30);
    resultOpacity.setValue(0);

    Animated.loop(
      Animated.sequence([
        Animated.timing(cameraBorder, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(cameraBorder, {
          toValue: 0,
          duration: 1000,
          useNativeDriver: true,
        }),
      ])
    ).start();

    try {
      const analyzed = await analyzeProductImage(uri, controller.signal);

      // Don’t animate results if the scan was cancelled while waiting
      if (controller.signal.aborted) return;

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

      setResult(analyzed);
    } catch (error: any) {
      // Swallow abort errors silently (user hit Cancel)
      if (error?.name === "AbortError") return;
      Alert.alert("Analysis Failed", error?.message || "Could not analyze the product image.");
    } finally {
      if (!controller.signal.aborted) {
        setAnalyzing(false);
        cameraBorder.setValue(0);
      }
    }
  };

  const cancelScan = () => {
    scanAbortRef.current?.abort();
    setAnalyzing(false);
    cameraBorder.setValue(0);
  };

  // Use CameraView ref to take a photo (no separate camera intent)
  const handleCapture = async () => {
    if (!cameraRef.current) {
      Alert.alert("Error", "Camera not ready. Please try again.");
      return;
    }

    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.6,
        skipProcessing: true,
      });

      if (photo?.uri) {
        await processImage(photo.uri);
      }
    } catch (error: any) {
      console.error("Camera capture failed:", error);
      Alert.alert("Camera Error", error?.message || "Could not take photo. Please try again.");
    }
  };

  // Gallery still uses ImagePicker (no camera intent)
  const handleGalleryPick = async () => {
    try {
      const pickResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.6,
        allowsEditing: false,
        exif: false,
      });

      if (!pickResult.canceled && pickResult.assets?.[0]) {
        await processImage(pickResult.assets[0].uri);
      }
    } catch (error: any) {
      console.error("Gallery pick failed:", error);
      Alert.alert("Gallery Error", error?.message || "Could not open gallery.");
    }
  };

  const handleUpsert = async () => {
    if (!result) return;

    let imageUrl: string | null = null;
    if (capturedImage) {
      const { url, error: uploadError } = await uploadInventoryImage(capturedImage);
      if (uploadError) {
        console.warn("Image upload failed:", uploadError);
      } else {
        imageUrl = url;
      }
    }

    // Combine labels and detected barcodes into tags
    const tags = [
      ...result.labels,
      ...(result.barcodes || []).map((b) => `barcode:${b}`),
    ];

    const { success, error } = await upsertItem(
      selectedShop,
      result.itemName,
      result.type,
      tags,
      quantity,
      imageUrl,
      price ? parseFloat(price) : undefined
    );

    if (success) {
      Alert.alert(
        "✅ Item Updated",
        `${quantity > 1 ? `${quantity}x ` : ""}${result.itemName} added to ${shops.find((s) => s.id === selectedShop)?.name}`
      );
      setResult(null);
      setCapturedImage(null);
      setQuantity(1);
      setPrice("");
      setShowCamera(true);
      resultSlide.setValue(30);
      resultOpacity.setValue(0);
    } else {
      Alert.alert("Error", error || "Failed to update inventory");
    }
  };

  const handleScanAgain = () => {
    setResult(null);
    setCapturedImage(null);
    setQuantity(1);
    setPrice("");
    setShowCamera(true);
    resultSlide.setValue(30);
    resultOpacity.setValue(0);
  };

  const borderColor = cameraBorder.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(14,165,233,0.2)", "rgba(14,165,233,0.8)"],
  });

  // Permission not yet determined
  if (!permission) {
    return (
      <View style={{ flex: 1, backgroundColor: "#0c0c14", alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="large" color="#0ea5e9" />
        <Text className="text-gray-500 mt-3">Requesting camera permission...</Text>
      </View>
    );
  }

  // Permission denied
  if (!permission.granted) {
    return (
      <View style={{ flex: 1, backgroundColor: "#0c0c14", alignItems: "center", justifyContent: "center", paddingHorizontal: 32 }}>
        <FloatingOrbs />
        <Ionicons name="camera-outline" size={64} color="#374151" />
        <Text className="text-white text-xl font-bold mt-4">Camera Permission Required</Text>
        <Text className="text-gray-400 mt-2 text-center">
          Allow camera access to scan products with AI
        </Text>
        <View className="mt-6">
          <GlowButton title="Grant Permission" icon="camera" onPress={requestPermission} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1"
      style={{ backgroundColor: "#0c0c14" }}
      showsVerticalScrollIndicator={false}
    >
      <FloatingOrbs />

      {/* Shop Selector */}
      <View className="px-4 pt-4">
        <Text className="text-gray-500 text-xs font-medium mb-3 uppercase tracking-wider">
          Select Shop
        </Text>
        <ShopSelector
          shops={shops}
          selectedShopId={selectedShop}
          onSelect={setSelectedShop}
          label=""
        />
      </View>

      {/* Camera / Captured Image */}
      <View className="mx-4 mt-4">
        <Animated.View
          style={{
            borderRadius: 24,
            overflow: "hidden",
            borderWidth: 2,
            borderColor,
            height: 300,
          }}
        >
          {/* CameraView is ALWAYS mounted — hides via opacity when not in use so it's instantly ready */}
          <View style={{ flex: 1 }}>
            <CameraView
              ref={cameraRef}
              style={{
                width: "100%",
                height: "100%",
                opacity: showCamera && !capturedImage ? 1 : 0,
              }}
              facing="back"
            />
            {/* Overlays (must be siblings, not children of CameraView) */}
            {showCamera && !capturedImage && [
              { top: 12, left: 12 },
              { top: 12, right: 12 },
              { bottom: 12, left: 12 },
              { bottom: 12, right: 12 },
            ].map((pos, i) => (
              <View
                key={i}
                style={[
                  {
                    position: "absolute",
                    width: 24,
                    height: 24,
                    borderColor: analyzing ? "#0ea5e9" : "#4b5563",
                    borderLeftWidth: i % 2 === 0 ? 3 : 0,
                    borderRightWidth: i % 2 === 1 ? 3 : 0,
                    borderTopWidth: i < 2 ? 3 : 0,
                    borderBottomWidth: i >= 2 ? 3 : 0,
                    borderRadius: 2,
                  },
                  pos as any,
                ]}
              />
            ))}
            {analyzing && (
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
            )}
          </View>
          {capturedImage && (
            <Image
              source={{ uri: capturedImage }}
              style={{ width: "100%", height: "100%", position: "absolute" }}
              resizeMode="cover"
            />
          )}
        </Animated.View>
      </View>

      {/* Capture Buttons */}
      {!capturedImage && (
        <View className="flex-row mx-4 mt-4 space-x-3">
          <View style={{ flex: 1 }}>
            <GlowButton
              title="Take Photo"
              icon="camera"
              onPress={handleCapture}
              disabled={analyzing}
              variant="primary"
            />
          </View>
          <View style={{ flex: 1 }}>
            <GlowButton
              title="Gallery"
              icon="images"
              onPress={handleGalleryPick}
              disabled={analyzing}
              variant="ghost"
            />
          </View>
        </View>
      )}

      {/* Analyzing indicator */}
      {analyzing && (
        <GlassCard className="mx-4 mt-4 p-4" glowColor="#0ea5e9">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <ActivityIndicator color="#0ea5e9" />
              <Text className="text-gray-400 ml-3 font-medium">
                Analyzing product with AI Vision...
              </Text>
            </View>
            <TouchableOpacity
              onPress={cancelScan}
              className="ml-3 px-3 py-1.5 rounded-lg"
              style={{ backgroundColor: "rgba(239,68,68,0.15)" }}
            >
              <Text className="text-red-400 font-semibold text-xs">Cancel</Text>
            </TouchableOpacity>
          </View>
        </GlassCard>
      )}

      {/* Analysis Result */}
      {result && !analyzing && (
        <Animated.View
          style={{
            transform: [{ translateY: resultSlide }],
            opacity: resultOpacity,
          }}
        >
          <GlassCard className="mx-4 mt-4 p-5" glowColor="#22c55e">
            <View className="flex-row items-center mb-4">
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
                Product Detected
              </Text>
            </View>

            <View className="mt-4 mb-2">
              <QuantityPicker quantity={quantity} onChange={setQuantity} />
            </View>

            {/* Price Input */}
            <View className="mb-4">
              <Text className="text-gray-500 text-xs font-medium mb-2">PRICE (KES)</Text>
              <View className="flex-row items-center bg-dark-200 rounded-xl px-4 py-3">
                <Ionicons name="pricetag" size={18} color="#f59e0b" />
                <TextInput
                  className="flex-1 text-white text-base ml-3"
                  placeholder="Enter price"
                  placeholderTextColor="#4b5563"
                  keyboardType="numeric"
                  value={price}
                  onChangeText={setPrice}
                />
              </View>
            </View>

            <View className="space-y-3">
              {[
                { label: "Name", value: result.itemName },
                { label: "Type", value: result.type },
                { label: "Labels", value: result.labels.join(", ") },
                ...(result.barcodes && result.barcodes.length > 0
                  ? [{ label: "Barcodes", value: result.barcodes.join(", ") }]
                  : []),
              ].map(({ label, value }) => (
                <View
                  key={label}
                  className="flex-row justify-between items-center py-2 border-b border-white/5"
                >
                  <Text className="text-gray-500">{label}</Text>
                  <Text className="text-white font-medium capitalize">
                    {value}
                  </Text>
                </View>
              ))}
            </View>

            <View className="mt-5">
              <GlowButton
                title={`Add ${quantity > 1 ? `${quantity}x ` : ""}to ${shops.find((s) => s.id === selectedShop)?.name}`}
                icon="add-circle"
                onPress={handleUpsert}
                variant="success"
                size="lg"
              />
            </View>

            <TouchableOpacity onPress={handleScanAgain} className="py-3 items-center mt-2">
              <Text className="text-gray-500 font-medium">Scan Another</Text>
            </TouchableOpacity>
          </GlassCard>
        </Animated.View>
      )}

      <View className="h-8" />
    </ScrollView>
  );
}
