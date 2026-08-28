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
  Dimensions,
} from "react-native";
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
  StatCard,
  FloatingOrbs,
} from "@/components/UI";
import { QuantityPicker } from "@/components/QuantityPicker";
import { ShopSelector } from "@/components/ShopSelector";
import type { AnalyzedProduct } from "@/types/database";

const { width } = Dimensions.get("window");

export default function ManagerCameraScan() {
  const { shops } = useShops();
  const [selectedShop, setSelectedShop] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<AnalyzedProduct | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [quantity, setQuantity] = useState(1);
  const { upsertItem, items } = useInventoryStore();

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
    // Scanning line animation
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
    setCapturedImage(uri);
    setAnalyzing(true);
    setResult(null);
    resultSlide.setValue(30);
    resultOpacity.setValue(0);

    // Animate camera border glow during scan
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
      const analyzed = await analyzeProductImage(uri);

      // Animate result in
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
    } catch (error) {
      Alert.alert("Analysis Failed", "Could not analyze the product image.");
    } finally {
      setAnalyzing(false);
      cameraBorder.setValue(0);
    }
  };

  const handleCapture = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== "granted") {
      Alert.alert("Permission Denied", "Camera permission is required.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      await processImage(result.assets[0].uri);
    }
  };

  const handleGalleryPick = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.8,
    });

    if (!result.canceled && result.assets[0]) {
      await processImage(result.assets[0].uri);
    }
  };

  const handleUpsert = async () => {
    if (!result) return;

    // Upload the captured image to storage
    let imageUrl: string | null = null;
    if (capturedImage) {
      const { url, error: uploadError } = await uploadInventoryImage(capturedImage);
      if (uploadError) {
        console.warn("Image upload failed:", uploadError);
      } else {
        imageUrl = url;
      }
    }

    const { success, error } = await upsertItem(
      selectedShop,
      result.itemName,
      result.type,
      result.labels,
      quantity,
      imageUrl
    );

    if (success) {
      Alert.alert(
        "✅ Item Updated",
        `${quantity > 1 ? `${quantity}x ` : ""}${result.itemName} added to ${shops.find((s) => s.id === selectedShop)?.name}`
      );
      setResult(null);
      setCapturedImage(null);
      setQuantity(1);
      resultSlide.setValue(30);
      resultOpacity.setValue(0);
    } else {
      Alert.alert("Error", error || "Failed to update inventory");
    }
  };

  const borderColor = cameraBorder.interpolate({
    inputRange: [0, 1],
    outputRange: ["rgba(14,165,233,0.2)", "rgba(14,165,233,0.8)"],
  });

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

      {/* Camera Preview */}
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
          {capturedImage ? (
            <Image
              source={{ uri: capturedImage }}
              className="w-full h-full"
              resizeMode="cover"
            />
          ) : (
            <LinearGradient
              colors={["#11111b", "#1e1e2e"]}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="camera" size={56} color="#374151" />
              <Text className="text-gray-600 mt-3 text-base">
                Tap to capture product
              </Text>
            </LinearGradient>
          )}

          {/* Scanning line overlay */}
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

          {/* Corner brackets */}
          {[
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
        </Animated.View>
      </View>

      {/* Capture Buttons */}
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

      {/* Analyzing indicator */}
      {analyzing && (
        <GlassCard className="mx-4 mt-4 p-4" glowColor="#0ea5e9">
          <View className="flex-row items-center">
            <ActivityIndicator color="#0ea5e9" />
            <Text className="text-gray-400 ml-3 font-medium">
              Analyzing product with AI Vision...
            </Text>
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
            {/* Success header */}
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

            {/* Quantity Picker */}
            <View className="mt-4 mb-2">
              <QuantityPicker
                quantity={quantity}
                onChange={setQuantity}
              />
            </View>

            {/* Product info */}
            <View className="space-y-3">
              {[
                { label: "Name", value: result.itemName },
                { label: "Type", value: result.type },
                { label: "Labels", value: result.labels.join(", ") },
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

            <TouchableOpacity
              onPress={() => {
                setResult(null);
                setCapturedImage(null);
                setQuantity(1);
                resultSlide.setValue(30);
                resultOpacity.setValue(0);
              }}
              className="py-3 items-center mt-2"
            >
              <Text className="text-gray-500 font-medium">Scan Another</Text>
            </TouchableOpacity>
          </GlassCard>
        </Animated.View>
      )}

      <View className="h-8" />
    </ScrollView>
  );
}
