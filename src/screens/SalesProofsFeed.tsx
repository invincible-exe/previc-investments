import React, { useEffect, useCallback, useState } from "react";
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  Image,
  Alert,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useInventoryStore } from "@/stores/inventoryStore";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlowButton, GlassCard, PulseDot, FloatingOrbs } from "@/components/UI";
import { supabase } from "@/lib/supabase";
import type { SalesProof } from "@/types/database";

// Animated proof card component
function ProofCard({
  item,
  onApprove,
  onReject,
  index,
}: {
  item: SalesProof;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  index: number;
}) {
  const sellerName = (item.seller as any)?.full_name || "Unknown Seller";
  const itemName = (item.inventory as any)?.item_name || "Unknown Item";

  return (
    <AnimatedListItem index={index} delay={100} duration={500}>
      <GlassCard className="mx-4 mb-4 overflow-hidden" glowColor="#f59e0b">
        {/* Header with seller info */}
        <View className="flex-row items-center justify-between p-4 pb-0">
          <View className="flex-row items-center">
            <LinearGradient
              colors={["#f59e0b", "#d97706"]}
              style={{
                width: 36,
                height: 36,
                borderRadius: 12,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="person" size={18} color="white" />
            </LinearGradient>
            <View className="ml-3">
              <Text className="text-white font-semibold">{sellerName}</Text>
              <Text className="text-gray-500 text-xs mt-0.5">
                {new Date(item.created_at).toLocaleString()}
              </Text>
            </View>
          </View>
          <View className="flex-row items-center bg-yellow-500/10 px-3 py-1.5 rounded-full">
            <PulseDot color="#eab308" size={6} />
            <Text className="text-yellow-500 text-xs font-semibold ml-2">
              Pending
            </Text>
          </View>
        </View>

        {/* Item info bar */}
        <View className="mx-4 mt-3 py-2.5 px-3 rounded-xl bg-white/5 flex-row items-center">
          <Ionicons name="cube" size={16} color="#0ea5e9" />
          <Text className="text-white font-medium ml-2">{itemName}</Text>
        </View>

        {/* Proof Image */}
        <View className="mx-4 mt-3 rounded-xl overflow-hidden" style={{ height: 200 }}>
          <Image
            source={{ uri: item.proof_url }}
            className="w-full h-full"
            resizeMode="cover"
          />
        </View>

        {/* Action Buttons */}
        <View className="flex-row p-4 space-x-3">
          <View style={{ flex: 1 }}>
            <GlowButton
              title="Approve"
              icon="checkmark-circle"
              variant="success"
              size="sm"
              onPress={() => onApprove(item.id)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <GlowButton
              title="Reject"
              icon="close-circle"
              variant="danger"
              size="sm"
              onPress={() => onReject(item.id)}
            />
          </View>
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

const PAGE_SIZE = 15;

export default function SalesProofsFeed() {
  const { proofs, loading, fetchPendingProofs, updateProofStatus } =
    useInventoryStore();
  const [refreshing, setRefreshing] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    fetchPendingProofs();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setHasMore(true);
    await fetchPendingProofs();
    setRefreshing(false);
  }, []);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore || proofs.length === 0) return;
    setLoadingMore(true);
    try {
      const oldest = proofs[proofs.length - 1];
      const { data } = await supabase
        .from("sales_proof")
        .select("*, inventory(*), seller:users(full_name, role)")
        .eq("status", "pending_review")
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
      console.error("Load more proofs error:", error);
    } finally {
      setLoadingMore(false);
    }
  }, [proofs, loadingMore, hasMore]);

  const handleApprove = async (id: string) => {
    await updateProofStatus(id, "approved");
    Alert.alert("✅ Approved", "Sale proof has been approved.");
  };

  const handleReject = async (id: string) => {
    Alert.alert("Reject Sale", "Are you sure you want to reject this proof?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reject",
        style: "destructive",
        onPress: () => updateProofStatus(id, "rejected"),
      },
    ]);
  };

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Pending count header */}
      <View className="px-4 py-3 flex-row items-center">
        <View className="flex-row items-center bg-yellow-500/10 px-3 py-1.5 rounded-full">
          <PulseDot color="#eab308" size={5} />
          <Text className="text-yellow-500 text-sm font-semibold ml-2">
            {proofs.length} pending review
          </Text>
        </View>
      </View>

      <FlatList
        data={proofs}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <ProofCard
            item={item}
            onApprove={handleApprove}
            onReject={handleReject}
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
        onEndReached={loadMore}
        onEndReachedThreshold={0.5}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <View className="items-center justify-center py-16">
            <LinearGradient
              colors={["rgba(34,197,94,0.1)", "rgba(34,197,94,0.02)"]}
              style={{
                width: 80,
                height: 80,
                borderRadius: 24,
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 16,
              }}
            >
              <Ionicons name="checkmark-done" size={40} color="#22c55e" />
            </LinearGradient>
            <Text className="text-gray-500 text-lg font-medium">
              All caught up!
            </Text>
            <Text className="text-gray-600 text-sm mt-1">
              No pending proofs to review
            </Text>
          </View>
        }
      />
    </View>
  );
}
