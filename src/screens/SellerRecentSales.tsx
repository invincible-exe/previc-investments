import React, { useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  Image,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "@/stores/authStore";
import { useInventoryStore } from "@/stores/inventoryStore";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlassCard, PulseDot, FloatingOrbs } from "@/components/UI";
import { supabase } from "@/lib/supabase";
import type { SalesProof } from "@/types/database";

function SaleCard({ item, index }: { item: SalesProof; index: number }) {

  const itemName = (item.inventory as any)?.item_name || "Unknown Item";
  const itemType = (item.inventory as any)?.type || "general";

  const statusConfig = {
    approved: {
      color: "#22c55e",
      bg: "rgba(34,197,94,0.12)",
      icon: "checkmark-circle" as const,
      label: "Approved",
    },
    rejected: {
      color: "#ef4444",
      bg: "rgba(239,68,68,0.12)",
      icon: "close-circle" as const,
      label: "Rejected",
    },
    pending_review: {
      color: "#eab308",
      bg: "rgba(234,179,8,0.12)",
      icon: "time" as const,
      label: "Pending",
    },
  };

  const status = statusConfig[item.status] || statusConfig.pending_review;

  return (
    <AnimatedListItem index={index}>
      <GlassCard className="mx-4 mb-3 overflow-hidden">
        <View className="p-4">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center flex-1">
              <View
                className="w-12 h-12 rounded-2xl items-center justify-center"
                style={{ backgroundColor: "rgba(14,165,233,0.1)" }}
              >
                <Ionicons name="cube" size={22} color="#0ea5e9" />
              </View>
              <View className="ml-3 flex-1">
                <Text className="text-white font-semibold text-base">
                  {itemName}
                </Text>
                <Text className="text-gray-500 text-xs mt-0.5 capitalize">
                  {itemType} • {new Date(item.created_at).toLocaleString()}
                </Text>
              </View>
            </View>

            {/* Status Badge */}
            <View
              className="flex-row items-center px-3 py-1.5 rounded-full"
              style={{ backgroundColor: status.bg }}
            >
              {item.status === "pending_review" && (
                <PulseDot color={status.color} size={5} />
              )}
              {item.status !== "pending_review" && (
                <Ionicons
                  name={status.icon}
                  size={14}
                  color={status.color}
                />
              )}
              <Text
                className="text-xs font-semibold ml-1.5"
                style={{ color: status.color }}
              >
                {status.label}
              </Text>
            </View>
          </View>

          {/* Proof thumbnail */}
          {item.proof_url && (
            <View
              className="mt-3 rounded-xl overflow-hidden"
              style={{ height: 100 }}
            >
              <Image
                source={{ uri: item.proof_url }}
                className="w-full h-full"
                resizeMode="cover"
              />
            </View>
          )}
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

const PAGE_SIZE = 20;

export default function SellerRecentSales() {
  const { profile } = useAuthStore();
  const { proofs, loading, fetchSellerProofs } = useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (profile?.id) {
      fetchSellerProofs(profile.id);
    }
  }, [profile?.id]);

  const onRefresh = useCallback(async () => {
    if (profile?.id) {
      setRefreshing(true);
      setHasMore(true);
      await fetchSellerProofs(profile.id);
      setRefreshing(false);
    }
  }, [profile?.id]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || proofs.length === 0 || !profile?.id) return;
    setLoadingMore(true);
    try {
      const oldest = proofs[proofs.length - 1];
      const { data } = await supabase
        .from("sales_proof")
        .select("*, inventory(item_name, type)")
        .eq("seller_id", profile.id)
        .order("created_at", { ascending: false })
        .lt("created_at", oldest.created_at)
        .limit(PAGE_SIZE);
      if (data && data.length > 0) {
        useInventoryStore.setState((state) => ({
          proofs: [...state.proofs, ...(data as SalesProof[])],
        }));
        setHasMore(data.length >= PAGE_SIZE);
      } else {
        setHasMore(false);
      }
    } catch (error) {
      console.error("Load more sales error:", error);
    } finally {
      setLoadingMore(false);
    }
  }, [proofs, loadingMore, hasMore, profile?.id]);

  const approved = proofs.filter((p) => p.status === "approved").length;
  const pending = proofs.filter((p) => p.status === "pending_review").length;

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Stats bar */}
      <View className="flex-row px-4 py-3 space-x-3">
        <View className="flex-1 bg-dark-100/80 rounded-2xl p-3 items-center" style={{ borderColor: "rgba(34,197,94,0.2)", borderWidth: 1 }}>
          <Text className="text-green-400 text-xl font-bold">{approved}</Text>
          <Text className="text-gray-500 text-xs">Approved</Text>
        </View>
        <View className="flex-1 bg-dark-100/80 rounded-2xl p-3 items-center" style={{ borderColor: "rgba(234,179,8,0.2)", borderWidth: 1 }}>
          <Text className="text-yellow-400 text-xl font-bold">{pending}</Text>
          <Text className="text-gray-500 text-xs">Pending</Text>
        </View>
        <View className="flex-1 bg-dark-100/80 rounded-2xl p-3 items-center" style={{ borderColor: "rgba(14,165,233,0.2)", borderWidth: 1 }}>
          <Text className="text-blue-400 text-xl font-bold">{proofs.length}</Text>
          <Text className="text-gray-500 text-xs">Total</Text>
        </View>
      </View>

      <FlatList
        data={proofs}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <SaleCard item={item} index={index} />
        )}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#0ea5e9"
          />
        }
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingTop: 12, paddingBottom: 24 }}
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <LinearGradient
              colors={["rgba(14,165,233,0.1)", "rgba(14,165,233,0.02)"]}
              style={{
                width: 80,
                height: 80,
                borderRadius: 24,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              <Ionicons name="receipt-outline" size={40} color="#374151" />
            </LinearGradient>
            <Text className="text-gray-500 text-lg font-medium">
              No sales yet
            </Text>
            <Text className="text-gray-600 text-sm mt-1">
              Your recent sales will appear here
            </Text>
          </View>
        }
      />
    </View>
  );
}
