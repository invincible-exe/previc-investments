import React, { useState, useEffect, useRef } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { FloatingOrbs } from "@/components/UI";
import { AnimatedListItem } from "@/components/AnimatedListItem"

const COLORS = {
  bg: "#0c0c14",
  card: "#11111b",
  border: "#e2e8f0",
  text: "#f1f5f9",
  textSub: "#94a3b8",
};

interface Shop {
  id: string;
  name: string;
  location: string | null;
}

interface Props {
  onShopSelected: (shopId: string) => void;
}

function ShopCard({
  shop,
  isSelected,
  onSelect,
  index,
}: {
  shop: Shop;
  isSelected: boolean;
  onSelect: () => void;
  index: number;
}) {
  return (
    <AnimatedListItem index={index} delay={100} style={{ marginBottom: 12 }}>
      <TouchableOpacity onPress={onSelect} activeOpacity={0.7}>
        <LinearGradient
          colors={
            isSelected
              ? ["#0ea5e9", "#6366f1"]
              : ["rgba(30,30,46,0.8)", "rgba(30,30,46,0.8)"]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{
            paddingVertical: 18,
            paddingHorizontal: 20,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: isSelected
              ? "rgba(14,165,233,0.4)"
              : "rgba(255,255,255,0.06)",
            flexDirection: "row",
            alignItems: "center",
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: isSelected
                ? "rgba(255,255,255,0.15)"
                : "rgba(14,165,233,0.1)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Ionicons
              name="storefront"
              size={24}
              color={isSelected ? "white" : "#0ea5e9"}
            />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text
              style={{
                color: isSelected ? "white" : COLORS.text,
                fontWeight: "700",
                fontSize: 17,
              }}
            >
              {shop.name}
            </Text>
          </View>
          {isSelected && (
            <Ionicons name="checkmark-circle" size={24} color="white" />
          )}
        </LinearGradient>
      </TouchableOpacity>
    </AnimatedListItem>
  );
}

export default function ShopPickerScreen({ onShopSelected }: Props) {
  const [shops, setShops] = useState<Shop[]>([]);
  const [selectedShop, setSelectedShop] = useState<string | null>(null);

  // Animations
  const fadeIn = useRef(new Animated.Value(0)).current;
  const titleSlide = useRef(new Animated.Value(-20)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 500,
        useNativeDriver: true,
      }),
      Animated.spring(titleSlide, {
        toValue: 0,
        friction: 5,
        tension: 40,
        useNativeDriver: true,
      }),
    ]).start();

    fetchShops();
  }, []);

  const fetchShops = async () => {
    const { data } = await supabase
      .from("shops")
      .select("id, name, location")
      .order("name");
    if (data) setShops(data as Shop[]);
  };

  const handleContinue = async () => {
    if (!selectedShop) return;

    // Update the user's shop_id in the database so RLS policies work
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        await supabase
          .from("users")
          .update({ shop_id: selectedShop })
          .eq("id", user.id);
      }
    } catch (e) {
      console.warn("Failed to update user shop_id:", e);
    }

    onShopSelected(selectedShop);
  };

  return (
    <View style={{ flex: 1, backgroundColor: COLORS.bg }}>
      <FloatingOrbs />

      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: 24 }}>
        <Animated.View
          style={{
            opacity: fadeIn,
            transform: [{ translateY: titleSlide }],
            marginBottom: 32,
          }}
        >
          <View
            style={{
              width: 72,
              height: 72,
              borderRadius: 20,
              backgroundColor: "rgba(14,165,233,0.1)",
              borderWidth: 3,
              borderColor: "#0ea5e9",
              alignItems: "center",
              justifyContent: "center",
              marginBottom: 20,
            }}
          >
            <Ionicons name="storefront" size={36} color="#0ea5e9" />
          </View>

          <Text
            style={{
              color: COLORS.text,
              fontWeight: "900",
              fontSize: 24,
              lineHeight: 32,
              marginBottom: 8,
            }}
          >
            Select Your Shop
          </Text>
          <Text
            style={{
              color: COLORS.textSub,
              fontWeight: "500",
              fontSize: 15,
              lineHeight: 22,
            }}
          >
            Choose which shop you're working in today
          </Text>
        </Animated.View>

        {/* Shop List */}
        {shops.map((shop, index) => (
          <ShopCard
            key={shop.id}
            shop={shop}
            isSelected={selectedShop === shop.id}
            onSelect={() => setSelectedShop(shop.id)}
            index={index}
          />
        ))}

        {/* Continue Button */}
        <Animated.View style={{ opacity: fadeIn, marginTop: 24 }}>
          <TouchableOpacity
            onPress={handleContinue}
            disabled={!selectedShop}
            activeOpacity={0.7}
            style={{
              width: "100%",
              height: 56,
              borderRadius: 16,
              overflow: "hidden",
              opacity: selectedShop ? 1 : 0.4,
            }}
          >
            <LinearGradient
              colors={selectedShop ? ["#0ea5e9", "#6366f1"] : ["#374151", "#374151"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                flexDirection: "row",
              }}
            >
              <Text
                style={{
                  color: "white",
                  fontSize: 17,
                  fontWeight: "700",
                }}
              >
                Continue
              </Text>
              <Ionicons
                name="arrow-forward"
                size={20}
                color="white"
                style={{ marginLeft: 8 }}
              />
            </LinearGradient>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </View>
  );
}
