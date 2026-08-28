import React, { useEffect, useState, useRef, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { useShops } from "@/hooks/useShops";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import {
  GlassCard,
  StatCard,
  FloatingOrbs,
} from "@/components/UI";
import type { UserProfile, SalesProof, InventoryItem } from "@/types/database";

// ─────────────────────────────────────────────
// Team Member Card
// ─────────────────────────────────────────────
function TeamMemberCard({
  user,
  shopName,
  index,
}: {
  user: UserProfile;
  shopName: string;
  index: number;
}) {
  const isManager = user.role === "manager";

  return (
    <AnimatedListItem index={index}>
      <GlassCard className="mx-4 mb-3 p-4">
        <View className="flex-row items-center">
          <View
            className="w-12 h-12 rounded-2xl items-center justify-center"
            style={{ backgroundColor: isManager ? "rgba(139,92,246,0.15)" : "rgba(14,165,233,0.15)" }}
          >
            <Ionicons
              name={isManager ? "shield-checkmark" : "person"}
              size={24}
              color={isManager ? "#8b5cf6" : "#0ea5e9"}
            />
          </View>
          <View className="flex-1 ml-3">
            <Text className="text-white font-semibold">{user.full_name}</Text>
            <View className="flex-row items-center mt-1">
              <View
                className="px-2 py-0.5 rounded-md"
                style={{ backgroundColor: isManager ? "rgba(139,92,246,0.1)" : "rgba(14,165,233,0.1)" }}
              >
                <Text
                  className="text-xs font-medium"
                  style={{ color: isManager ? "#8b5cf6" : "#0ea5e9" }}
                >
                  {isManager ? "Manager" : "Seller"}
                </Text>
              </View>
              <Text className="text-gray-500 text-xs ml-2">•</Text>
              <Text className="text-gray-400 text-xs ml-2">
                {isManager ? "All Shops" : shopName}
              </Text>
            </View>
          </View>
          <Ionicons name="checkmark-circle" size={20} color="#22c55e" />
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

// ─────────────────────────────────────────────
// Activity Feed Item
// ─────────────────────────────────────────────
function ActivityItem({
  proof,
  index,
}: {
  proof: SalesProof;
  index: number;
}) {

  const sellerName = (proof.seller as any)?.full_name || "Unknown";
  const itemName = (proof.inventory as any)?.item_name || "Unknown Item";

  const statusColors: Record<string, { color: string; bg: string }> = {
    approved: { color: "#22c55e", bg: "rgba(34,197,94,0.12)" },
    rejected: { color: "#ef4444", bg: "rgba(239,68,68,0.12)" },
    pending_review: { color: "#eab308", bg: "rgba(234,179,8,0.12)" },
  };

  const status = statusColors[proof.status] || statusColors.pending_review;

  return (
    <AnimatedListItem index={index} delay={60}>
      <View className="mx-4 mb-2 flex-row items-center py-3 px-4 rounded-xl bg-white/[0.03]">
        <View className="w-10 h-10 rounded-xl items-center justify-center" style={{ backgroundColor: `${status.color}15` }}>
          <Ionicons name="cart" size={18} color="#0ea5e9" />
        </View>
        <View className="flex-1 ml-3">
          <Text className="text-white text-sm font-medium">
            {sellerName} sold <Text className="font-bold">{itemName}</Text>
          </Text>
          <Text className="text-gray-500 text-xs mt-0.5">
            {new Date(proof.created_at).toLocaleString()}
          </Text>
        </View>
        <View className="px-2.5 py-1 rounded-full" style={{ backgroundColor: status.bg }}>
          <Text className="text-xs font-semibold" style={{ color: status.color }}>
            {proof.status.replace("_", " ")}
          </Text>
        </View>
      </View>
    </AnimatedListItem>
  );
}

// ─────────────────────────────────────────────
// Recent Addition Item
// ─────────────────────────────────────────────
function RecentAdditionItem({
  item,
  addedByName,
  index,
}: {
  item: InventoryItem;
  addedByName: string;
  index: number;
}) {

  return (
    <AnimatedListItem index={index} delay={60}>
      <View className="mx-4 mb-2 flex-row items-center py-3 px-4 rounded-xl bg-white/[0.03]">
        <View className="w-10 h-10 rounded-xl items-center justify-center" style={{ backgroundColor: "rgba(14,165,233,0.15)" }}>
          {item.image_url ? (
            <View className="w-10 h-10 rounded-xl overflow-hidden">
              <View style={{ width: 40, height: 40, backgroundColor: "#1e1e2e" }} />
            </View>
          ) : (
            <Ionicons name="cube" size={18} color="#0ea5e9" />
          )}
        </View>
        <View className="flex-1 ml-3">
          <Text className="text-white text-sm font-medium">
            <Text className="font-bold">{item.item_name}</Text> added
          </Text>
          <Text className="text-gray-500 text-xs mt-0.5">
            by {addedByName} • {item.quantity} units • {new Date(item.created_at).toLocaleString()}
          </Text>
        </View>
        <View className="px-2.5 py-1 rounded-full" style={{ backgroundColor: "rgba(14,165,233,0.12)" }}>
          <Text className="text-xs font-semibold" style={{ color: "#0ea5e9" }}>
            {item.type}
          </Text>
        </View>
      </View>
    </AnimatedListItem>
  );
}

// ─────────────────────────────────────────────
// MAIN ADMIN DASHBOARD
// ─────────────────────────────────────────────
export default function AdminDashboard() {
  const { profile } = useAuthStore();

  const { shops } = useShops();
  const PAGE_SIZE = 20;

  const [teamMembers, setTeamMembers] = useState<UserProfile[]>([]);
  const [allProofs, setAllProofs] = useState<SalesProof[]>([]);
  const [recentItems, setRecentItems] = useState<InventoryItem[]>([]);
  const [itemCreators, setItemCreators] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<"team" | "activity" | "additions">("team");
  const [hasMoreProofs, setHasMoreProofs] = useState(true);
  const [hasMoreItems, setHasMoreItems] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      // Fetch team (managers + sellers, excluding self)
      const { data: team } = await supabase
        .from("users")
        .select("*")
        .in("role", ["seller", "manager"])
        .neq("id", profile?.id)
        .order("created_at", { ascending: false });

      // Fetch recent activity
      const { data: proofsData } = await supabase
        .from("sales_proof")
        .select("*, inventory(item_name, type), seller:users(full_name)")
        .order("created_at", { ascending: false })
        .limit(PAGE_SIZE);

      // Fetch recent item additions (items with created_by set)
      const { data: itemsData } = await supabase
        .from("inventory")
        .select("*, creator:users!inventory_created_by_fkey(full_name)")
        .not("created_by", "is", null)
        .order("created_at", { ascending: false })
        .limit(PAGE_SIZE);

      setHasMoreProofs((proofsData?.length || 0) >= PAGE_SIZE);
      setHasMoreItems((itemsData?.length || 0) >= PAGE_SIZE);

      if (team) setTeamMembers(team as UserProfile[]);
      if (proofsData) setAllProofs(proofsData as SalesProof[]);
      if (itemsData) {
        setRecentItems(itemsData as InventoryItem[]);
        // Build creator name map
        const creators: Record<string, string> = {};
        itemsData.forEach((item: any) => {
          if (item.creator?.full_name) {
            creators[item.id] = item.creator.full_name;
          }
        });
        setItemCreators(creators);
      }
    } catch (error) {
      console.error("Fetch error:", error);
    }
  }, [profile?.id]);

  useEffect(() => {
    fetchData();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  }, []);

  const loadMoreProofs = useCallback(async () => {
    if (loadingMore || !hasMoreProofs || allProofs.length === 0) return;
    setLoadingMore(true);
    try {
      const oldest = allProofs[allProofs.length - 1];
      const { data } = await supabase
        .from("sales_proof")
        .select("*, inventory(item_name, type), seller:users(full_name)")
        .order("created_at", { ascending: false })
        .lt("created_at", oldest.created_at)
        .limit(PAGE_SIZE);
      if (data && data.length > 0) {
        setAllProofs((prev) => [...prev, ...(data as SalesProof[])]);
        setHasMoreProofs(data.length >= PAGE_SIZE);
      } else {
        setHasMoreProofs(false);
      }
    } catch (error) {
      console.error("Load more proofs error:", error);
    } finally {
      setLoadingMore(false);
    }
  }, [allProofs, loadingMore, hasMoreProofs]);

  const loadMoreItems = useCallback(async () => {
    if (loadingMore || !hasMoreItems || recentItems.length === 0) return;
    setLoadingMore(true);
    try {
      const oldest = recentItems[recentItems.length - 1];
      const { data } = await supabase
        .from("inventory")
        .select("*, creator:users!inventory_created_by_fkey(full_name)")
        .not("created_by", "is", null)
        .order("created_at", { ascending: false })
        .lt("created_at", oldest.created_at)
        .limit(PAGE_SIZE);
      if (data && data.length > 0) {
        setRecentItems((prev) => [...prev, ...(data as InventoryItem[])]);
        setHasMoreItems(data.length >= PAGE_SIZE);
      } else {
        setHasMoreItems(false);
      }
    } catch (error) {
      console.error("Load more items error:", error);
    } finally {
      setLoadingMore(false);
    }
  }, [recentItems, loadingMore, hasMoreItems]);

  const getShopName = (shopId: string | null) => {
    return shops.find((s) => s.id === shopId)?.name || "All Shops";
  };

  const tabs = [
    { key: "team" as const, label: "Team", count: teamMembers.length },
    { key: "activity" as const, label: "Activity", count: allProofs.length },
    { key: "additions" as const, label: "Additions", count: recentItems.length },
  ];

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Stats */}
      <View className="flex-row px-4 py-3 space-x-3">
        <StatCard
          icon="people"
          value={teamMembers.length}
          label="Team"
          color="#22c55e"
          gradient={["#111827", "#0c1f14"]}
        />
        <StatCard
          icon="receipt"
          value={allProofs.length}
          label="Sales"
          color="#0ea5e9"
          gradient={["#111827", "#0c1524"]}
        />
        <StatCard
          icon="cube"
          value={recentItems.length}
          label="Added"
          color="#8b5cf6"
          gradient={["#111827", "#1f0c24"]}
        />
      </View>

      {/* Tab Selector */}
      <View className="flex-row mx-4 mb-3 space-x-2">
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab.key}
            onPress={() => setActiveTab(tab.key)}
            style={{ flex: 1 }}
          >
            <LinearGradient
              colors={
                activeTab === tab.key
                  ? ["#0ea5e9", "#6366f1"]
                  : ["rgba(30,30,46,0.8)", "rgba(30,30,46,0.8)"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{
                paddingVertical: 10,
                borderRadius: 12,
                alignItems: "center",
                flexDirection: "row",
                justifyContent: "center",
              }}
            >
              <Text
                className={`font-semibold text-sm ${
                  activeTab === tab.key ? "text-white" : "text-gray-500"
                }`}
              >
                {tab.label}
              </Text>
              {tab.count > 0 && (
                <View
                  className="ml-1.5 w-5 h-5 rounded-full items-center justify-center"
                  style={{
                    backgroundColor:
                      activeTab === tab.key
                        ? "rgba(255,255,255,0.25)"
                        : "rgba(107,114,128,0.3)",
                  }}
                >
                  <Text
                    className="text-xs font-bold"
                    style={{
                      color: activeTab === tab.key ? "white" : "#9ca3af",
                    }}
                  >
                    {tab.count}
                  </Text>
                </View>
              )}
            </LinearGradient>
          </TouchableOpacity>
        ))}
      </View>

      {/* Content */}
      {activeTab === "team" && (
        <FlatList
          data={teamMembers}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <TeamMemberCard
              user={item}
              shopName={getShopName(item.shop_id)}
              index={index}
            />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0ea5e9" />
          }
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Ionicons name="people-outline" size={48} color="#374151" />
              <Text className="text-gray-500 mt-3 text-lg font-medium">
                No team members
              </Text>
            </View>
          }
        />
      )}

      {activeTab === "activity" && (
        <FlatList
          data={allProofs}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <ActivityItem proof={item} index={index} />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0ea5e9" />
          }
          onEndReached={loadMoreProofs}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Ionicons name="receipt-outline" size={48} color="#374151" />
              <Text className="text-gray-500 mt-3 text-lg font-medium">
                No activity yet
              </Text>
              <Text className="text-gray-600 text-sm mt-1">
                Sales reports from your team will appear here
              </Text>
            </View>
          }
        />
      )}

      {activeTab === "additions" && (
        <FlatList
          data={recentItems}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <RecentAdditionItem
              item={item}
              addedByName={itemCreators[item.id] || "Unknown"}
              index={index}
            />
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0ea5e9" />
          }
          onEndReached={loadMoreItems}
          onEndReachedThreshold={0.5}
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Ionicons name="cube-outline" size={48} color="#374151" />
              <Text className="text-gray-500 mt-3 text-lg font-medium">
                No additions yet
              </Text>
              <Text className="text-gray-600 text-sm mt-1">
                Products added by your team will appear here
              </Text>
            </View>
          }
        />
      )}
    </View>
  );
}
