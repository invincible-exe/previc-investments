import React, { useEffect, useCallback, useState, useMemo } from "react";
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  Image,
  Alert,
  TouchableOpacity,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useInventoryStore } from "@/stores/inventoryStore";
import { Ionicons } from "@expo/vector-icons";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlowButton, GlassCard, PulseDot, FloatingOrbs } from "@/components/UI";
import { supabase } from "@/lib/supabase";
import type { SalesProof } from "@/types/database";
import { Ionicons as IoniconsIcon } from "@expo/vector-icons";

// Animated proof card component
function ProofCard({
  item,
  onApprove,
  onReject,
  onDelete,
  index,
}: {
  item: SalesProof;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
  onDelete: (id: string) => void;
  index: number;
}) {
  const sellerName = (item.seller as any)?.full_name || (item as any).seller_name || "Unknown Seller";
  const itemName = (item.inventory as any)?.item_name || (item as any).item_name || "Unknown Item";
  const itemPrice = (item.inventory as any)?.price || (item as any).item_price || (item as any).sale_price || 0;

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
          {item.status === "pending_review" ? (
            <View className="flex-row items-center bg-yellow-500/10 px-3 py-1.5 rounded-full">
              <PulseDot color="#eab308" size={6} />
              <Text className="text-yellow-500 text-xs font-semibold ml-2">
                Pending
              </Text>
            </View>
          ) : item.status === "approved" ? (
            <View className="flex-row items-center bg-green-500/10 px-3 py-1.5 rounded-full">
              <Ionicons name="checkmark-circle" size={14} color="#22c55e" />
              <Text className="text-green-500 text-xs font-semibold ml-2">
                Approved
              </Text>
            </View>
          ) : (
            <View className="flex-row items-center bg-red-500/10 px-3 py-1.5 rounded-full">
              <Ionicons name="close-circle" size={14} color="#ef4444" />
              <Text className="text-red-500 text-xs font-semibold ml-2">
                Rejected
              </Text>
            </View>
          )}
        </View>

        {/* Sale Receipt */}
        <View className="mx-4 mt-3 rounded-xl overflow-hidden" style={{ borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', borderStyle: 'dashed' }}>
          <View className="bg-white/5 p-4">
            {/* Receipt Header */}
            <View className="items-center pb-3 mb-3" style={{ borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
              <Text className="text-amber-400 font-bold text-sm uppercase tracking-wider">Sale Receipt</Text>
            </View>

            {/* Receipt Details */}
            <View className="space-y-2">
              <View className="flex-row justify-between">
                <Text className="text-gray-500 text-sm">Item</Text>
                <Text className="text-white font-semibold text-sm">{itemName}</Text>
              </View>
              {(item as any).item_type && (
                <View className="flex-row justify-between">
                  <Text className="text-gray-500 text-sm">Type</Text>
                  <Text className="text-white text-sm capitalize">{(item as any).item_type}</Text>
                </View>
              )}
              <View className="flex-row justify-between">
                <Text className="text-gray-500 text-sm">Unit Price</Text>
                <Text className="text-white text-sm">KES {Number(itemPrice).toLocaleString()}</Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="text-gray-500 text-sm">Sale Price</Text>
                <Text className="text-white text-sm">KES {Number(item.sale_price || 0).toLocaleString()}</Text>
              </View>
              <View className="flex-row justify-between" style={{ borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.08)', paddingTop: 6, marginTop: 4 }}>
                <Text className="text-gray-400 font-bold text-sm">Seller</Text>
                <Text className="text-white font-semibold text-sm">{sellerName}</Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="text-gray-400 font-bold text-sm">Date</Text>
                <Text className="text-white text-sm">{new Date(item.created_at).toLocaleString()}</Text>
              </View>
              <View className="flex-row justify-between">
                <Text className="text-gray-400 font-bold text-sm">Ref</Text>
                <Text className="text-gray-500 text-xs font-mono">{item.id.slice(0, 12)}...</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Proof Image */}
        <Text className="text-gray-500 text-xs font-medium mx-4 mt-3 mb-1">PROOF IMAGE</Text>
        <View className="mx-4 rounded-xl overflow-hidden" style={{ height: 200 }}>
          <Image
            source={{ uri: item.proof_url }}
            className="w-full h-full"
            resizeMode="cover"
          />
        </View>

        {/* Action Buttons */}
        {item.status === "pending_review" && (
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
        )}
        {item.status === "rejected" && (
          <View className="flex-row p-4">
            <View style={{ flex: 1 }}>
              <GlowButton
                title="Delete"
                icon="trash"
                variant="danger"
                size="sm"
                onPress={() => onDelete(item.id)}
              />
            </View>
          </View>
        )}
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
  const [activeFilter, setActiveFilter] = useState<"all" | "pending_review" | "approved" | "rejected">("all");

  const filteredProofs = useMemo(() => {
    if (activeFilter === "all") return proofs;
    return proofs.filter((p) => p.status === activeFilter);
  }, [proofs, activeFilter]);

  const pendingCount = proofs.filter((p) => p.status === "pending_review").length;
  const approvedCount = proofs.filter((p) => p.status === "approved").length;
  const rejectedCount = proofs.filter((p) => p.status === "rejected").length;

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

  const handleDelete = async (id: string) => {
    Alert.alert("Delete Proof", "Permanently delete this rejected proof?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          const { success, error } = await useInventoryStore.getState().deleteProof(id);
          if (success) {
            Alert.alert("✅ Deleted", "Proof has been deleted.");
          } else {
            Alert.alert("Error", error || "Failed to delete proof");
          }
        },
      },
    ]);
  };

  const handleCleanup = async () => {
    Alert.alert(
      "Clean Old Proofs",
      "Delete approved/rejected proofs older than 7 days?\n\nThis will permanently remove them.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clean",
          style: "destructive",
          onPress: async () => {
            try {
              const { data, error } = await supabase.rpc("cleanup_old_proofs");
              if (error) throw error;
              Alert.alert("✅ Done", `Deleted ${data || 0} old proof(s).`);
              await fetchPendingProofs();
            } catch (err: any) {
              Alert.alert("Error", err.message || "Cleanup failed");
            }
          },
        },
      ]
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Stats + Filter Tabs */}
      <View className="px-4 pt-3">
        <View className="flex-row space-x-2 mb-3">
          <View className="flex-1 bg-dark-100/80 rounded-xl p-2 items-center" style={{ borderColor: 'rgba(234,179,8,0.2)', borderWidth: 1 }}>
            <Text className="text-yellow-400 text-lg font-bold">{pendingCount}</Text>
            <Text className="text-gray-500 text-xs">Pending</Text>
          </View>
          <View className="flex-1 bg-dark-100/80 rounded-xl p-2 items-center" style={{ borderColor: 'rgba(34,197,94,0.2)', borderWidth: 1 }}>
            <Text className="text-green-400 text-lg font-bold">{approvedCount}</Text>
            <Text className="text-gray-500 text-xs">Approved</Text>
          </View>
          <View className="flex-1 bg-dark-100/80 rounded-xl p-2 items-center" style={{ borderColor: 'rgba(239,68,68,0.2)', borderWidth: 1 }}>
            <Text className="text-red-400 text-lg font-bold">{rejectedCount}</Text>
            <Text className="text-gray-500 text-xs">Rejected</Text>
          </View>
        </View>

        {/* Filter Tabs */}
        <View className="flex-row mb-3">
          {(["all", "pending_review", "approved", "rejected"] as const).map((filter) => {
            const isActive = activeFilter === filter;
            const label = filter === "all" ? "All" : filter === "pending_review" ? "Pending" : filter === "approved" ? "Approved" : "Rejected";
            const color = filter === "all" ? "#0ea5e9" : filter === "pending_review" ? "#eab308" : filter === "approved" ? "#22c55e" : "#ef4444";
            return (
              <TouchableOpacity
                key={filter}
                onPress={() => setActiveFilter(filter)}
                className="mr-2 px-3 py-1.5 rounded-full"
                style={{ backgroundColor: isActive ? `${color}20` : 'rgba(255,255,255,0.05)' }}
              >
                <Text className="text-xs font-semibold" style={{ color: isActive ? color : '#6b7280' }}>
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Auto-cleanup notice + manual cleanup button */}
        <View className="flex-row items-center justify-between mb-3 px-1">
          <View className="flex-row items-center flex-1">
            <IoniconsIcon name="time-outline" size={14} color="#6b7280" />
            <Text className="text-gray-600 text-xs ml-1">
              Approved/rejected proofs auto-delete after 7 days
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleCleanup}
            className="flex-row items-center px-3 py-1.5 rounded-full"
            style={{ backgroundColor: 'rgba(239,68,68,0.1)' }}
          >
            <IoniconsIcon name="trash-outline" size={12} color="#ef4444" />
            <Text className="text-red-400 text-xs font-semibold ml-1">
              Clean Now
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <FlatList
        data={filteredProofs}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => (
          <ProofCard
            item={item}
            onApprove={handleApprove}
            onReject={handleReject}
            onDelete={handleDelete}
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
              No proofs found
            </Text>              <Text className="text-gray-600 text-sm mt-1">
                  {activeFilter === "all" ? "No proofs yet" : `No ${activeFilter.replace("_", " ")} proofs`}
                </Text>
                <Text className="text-gray-700 text-xs mt-2">
                  Approved/rejected proofs older than 7 days are auto-deleted
                </Text>
          </View>
        }
      />
    </View>
  );
}
