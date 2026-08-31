import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "@/lib/supabase";
import { useAuthStore } from "@/stores/authStore";
import { useShops } from "@/hooks/useShops";
import { AnimatedListItem } from "@/components/AnimatedListItem";
import { GlassCard, GlowButton, FloatingOrbs } from "@/components/UI";
import type { UserProfile } from "@/types/database";

// ─────────────────────────────────────────────
// User Card
// ─────────────────────────────────────────────
function UserCard({
  user,
  shopName,
  isSelf,
  onDelete,
  index,
}: {
  user: UserProfile;
  shopName: string;
  isSelf: boolean;
  onDelete: (user: UserProfile) => void;
  index: number;
}) {
  const isManager = user.role === "manager";

  return (
    <AnimatedListItem index={index}>
      <GlassCard className="mx-4 mb-3 p-4">
        <View className="flex-row items-center">
          {/* Avatar */}
          <View
            className="w-12 h-12 rounded-2xl items-center justify-center"
            style={{
              backgroundColor: isManager
                ? "rgba(139,92,246,0.15)"
                : "rgba(14,165,233,0.15)",
            }}
          >
            <Ionicons
              name={isManager ? "shield-checkmark" : "person"}
              size={24}
              color={isManager ? "#8b5cf6" : "#0ea5e9"}
            />
          </View>

          {/* Info */}
          <View className="flex-1 ml-3">
            <View className="flex-row items-center">
              <Text className="text-white font-semibold" numberOfLines={1}>
                {user.full_name}
              </Text>
              {isSelf && (
                <View
                  className="ml-2 px-2 py-0.5 rounded-md"
                  style={{ backgroundColor: "rgba(34,197,94,0.15)" }}
                >
                  <Text
                    className="text-xs font-medium"
                    style={{ color: "#22c55e" }}
                  >
                    You
                  </Text>
                </View>
              )}
            </View>
            <View className="flex-row items-center mt-1">
              <View
                className="px-2 py-0.5 rounded-md"
                style={{
                  backgroundColor: isManager
                    ? "rgba(139,92,246,0.1)"
                    : "rgba(14,165,233,0.1)",
                }}
              >
                <Text
                  className="text-xs font-medium"
                  style={{ color: isManager ? "#8b5cf6" : "#0ea5e9" }}
                >
                  {isManager ? "Manager" : "Seller"}
                </Text>
              </View>
              <Text className="text-gray-500 text-xs mx-1.5">•</Text>
              <Text className="text-gray-400 text-xs" numberOfLines={1}>
                {isManager ? "All Shops" : shopName}
              </Text>
            </View>
          </View>

          {/* Delete button (can't delete yourself) */}
          {!isSelf && (
            <TouchableOpacity
              onPress={() => onDelete(user)}
              style={{
                padding: 8,
                borderRadius: 12,
                backgroundColor: "rgba(239,68,68,0.1)",
              }}
            >
              <Ionicons name="trash-outline" size={18} color="#ef4444" />
            </TouchableOpacity>
          )}
        </View>
      </GlassCard>
    </AnimatedListItem>
  );
}

// ─────────────────────────────────────────────
// Delete Confirmation Modal
// ─────────────────────────────────────────────
function DeleteModal({
  visible,
  user,
  shopName,
  onConfirm,
  onCancel,
  deleting,
}: {
  visible: boolean;
  user: UserProfile | null;
  shopName: string;
  onConfirm: () => void;
  onCancel: () => void;
  deleting: boolean;
}) {
  if (!user) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: "rgba(0,0,0,0.7)",
          justifyContent: "center",
          alignItems: "center",
          padding: 24,
        }}
      >
        <View
          style={{
            backgroundColor: "#181825",
            borderRadius: 24,
            padding: 24,
            width: "100%",
            maxWidth: 360,
            borderWidth: 1,
            borderColor: "rgba(239,68,68,0.2)",
          }}
        >
          {/* Warning Icon */}
          <View className="items-center mb-4">
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 16,
                backgroundColor: "rgba(239,68,68,0.15)",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="warning" size={28} color="#ef4444" />
            </View>
          </View>

          <Text className="text-white text-lg font-bold text-center">
            Delete User
          </Text>
          <Text className="text-gray-400 text-sm text-center mt-2">
            Are you sure you want to permanently delete{" "}
            <Text className="text-white font-semibold">
              {user.full_name}
            </Text>
            ?
          </Text>

          <View
            className="mt-4 p-3 rounded-xl"
            style={{ backgroundColor: "rgba(239,68,68,0.08)" }}
          >
            <Text className="text-red-400 text-xs text-center">
              This will permanently remove their account, login access, and
              all associated data. They will need to re-register.
            </Text>
          </View>

          <View className="flex-row mt-5 space-x-3">
            <View style={{ flex: 1 }}>
              <GlowButton
                title="Cancel"
                variant="ghost"
                size="md"
                onPress={onCancel}
                disabled={deleting}
              />
            </View>
            <View style={{ flex: 1 }}>
              <GlowButton
                title={deleting ? "Deleting..." : "Delete"}
                variant="danger"
                size="md"
                onPress={onConfirm}
                loading={deleting}
                disabled={deleting}
              />
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}

// ─────────────────────────────────────────────
// MAIN USER MANAGEMENT SCREEN
// ─────────────────────────────────────────────
export default function UserManagementScreen() {
  const { profile } = useAuthStore();
  const { shops } = useShops();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterRole, setFilterRole] = useState<"all" | "manager" | "seller">(
    "all"
  );

  // Delete state
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("users")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) throw error;
      if (data) setUsers(data as UserProfile[]);
    } catch (error) {
      console.error("Failed to fetch users:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsers();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await fetchUsers();
    setRefreshing(false);
  }, []);

  const filteredUsers = users.filter((user) => {
    const matchesSearch =
      searchQuery === "" ||
      user.full_name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesRole = filterRole === "all" || user.role === filterRole;
    return matchesSearch && matchesRole;
  });

  const getShopName = (shopId: string | null) => {
    return shops.find((s) => s.id === shopId)?.name || "Unassigned";
  };

  // ── Delete user (via SQL RPC) ──
  const handleDelete = async () => {
    if (!selectedUser) return;
    setDeleting(true);

    try {
      // Use a SECURITY DEFINER function to delete from auth.users
      // This requires a SQL function to be created first (see sql/manage_users.sql)
      const { error } = await supabase.rpc("delete_user_by_id", {
        p_user_id: selectedUser.id,
      });

      if (error) {
        // Fallback: try deleting from public.users only
        // (won't remove auth, but at least removes profile)
        console.warn("RPC delete failed, trying direct delete:", error.message);
        const { error: directError } = await supabase
          .from("users")
          .delete()
          .eq("id", selectedUser.id);

        if (directError) throw directError;

        Alert.alert(
          "⚠️ Partial Delete",
          `${selectedUser.full_name}'s profile was deleted, but their login account still exists. Use the SQL Editor to fully delete from auth.users.`,
          [{ text: "OK" }]
        );
      } else {
        Alert.alert(
          "✅ User Deleted",
          `${selectedUser.full_name} has been permanently removed.`
        );
      }

      // Refresh list
      setDeleteModalVisible(false);
      setSelectedUser(null);
      await fetchUsers();
    } catch (error: any) {
      Alert.alert("Delete Failed", error.message || "Could not delete user.");
    } finally {
      setDeleting(false);
    }
  };

  const managerCount = users.filter((u) => u.role === "manager").length;
  const sellerCount = users.filter((u) => u.role === "seller").length;

  return (
    <View className="flex-1" style={{ backgroundColor: "#0c0c14" }}>
      <FloatingOrbs />

      {/* Stats */}
      <View className="flex-row px-4 py-3 space-x-3">
        <View
          className="flex-1 rounded-xl p-3 items-center"
          style={{
            backgroundColor: "rgba(17,24,39,0.8)",
            borderWidth: 1,
            borderColor: "rgba(139,92,246,0.2)",
          }}
        >
          <Text className="text-purple-400 text-xl font-bold">
            {managerCount}
          </Text>
          <Text className="text-gray-500 text-xs">Managers</Text>
        </View>
        <View
          className="flex-1 rounded-xl p-3 items-center"
          style={{
            backgroundColor: "rgba(17,24,39,0.8)",
            borderWidth: 1,
            borderColor: "rgba(14,165,233,0.2)",
          }}
        >
          <Text className="text-blue-400 text-xl font-bold">{sellerCount}</Text>
          <Text className="text-gray-500 text-xs">Sellers</Text>
        </View>
        <View
          className="flex-1 rounded-xl p-3 items-center"
          style={{
            backgroundColor: "rgba(17,24,39,0.8)",
            borderWidth: 1,
            borderColor: "rgba(34,197,94,0.2)",
          }}
        >
          <Text className="text-green-400 text-xl font-bold">
            {users.length}
          </Text>
          <Text className="text-gray-500 text-xs">Total</Text>
        </View>
      </View>

      {/* Search */}
      <View className="mx-4 mb-3">
        <View
          className="flex-row items-center rounded-xl px-4 py-3"
          style={{
            backgroundColor: "rgba(17,17,27,0.8)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.08)",
          }}
        >
          <Ionicons name="search" size={18} color="#6b7280" />
          <TextInput
            className="flex-1 text-white text-sm ml-3"
            placeholder="Search users..."
            placeholderTextColor="#4b5563"
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery("")}>
              <Ionicons name="close-circle" size={18} color="#6b7280" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Filter Tabs */}
      <View className="flex-row mx-4 mb-3 space-x-2">
        {(["all", "manager", "seller"] as const).map((role) => {
          const isActive = filterRole === role;
          const color =
            role === "all"
              ? "#0ea5e9"
              : role === "manager"
              ? "#8b5cf6"
              : "#22c55e";
          const label =
            role === "all"
              ? `All (${users.length})`
              : role === "manager"
              ? `Managers (${managerCount})`
              : `Sellers (${sellerCount})`;

          return (
            <TouchableOpacity
              key={role}
              onPress={() => setFilterRole(role)}
              className="flex-1 py-2 rounded-xl items-center"
              style={{
                backgroundColor: isActive
                  ? `${color}20`
                  : "rgba(255,255,255,0.03)",
                borderWidth: 1,
                borderColor: isActive ? `${color}30` : "transparent",
              }}
            >
              <Text
                className="text-xs font-semibold"
                style={{ color: isActive ? color : "#6b7280" }}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* User List */}
      {loading ? (
        <View className="flex-1 items-center justify-center">
          <Ionicons name="people-outline" size={48} color="#374151" />
          <Text className="text-gray-500 mt-3">Loading users...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredUsers}
          keyExtractor={(item) => item.id}
          renderItem={({ item, index }) => (
            <UserCard
              user={item}
              shopName={getShopName(item.shop_id)}
              isSelf={item.id === profile?.id}
              onDelete={(user) => {
                setSelectedUser(user);
                setDeleteModalVisible(true);
              }}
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
          contentContainerStyle={{ paddingBottom: 24 }}
          ListEmptyComponent={
            <View className="items-center justify-center py-16">
              <Ionicons name="people-outline" size={48} color="#374151" />
              <Text className="text-gray-500 mt-3 text-lg font-medium">
                {searchQuery ? "No users found" : "No users yet"}
              </Text>
              {searchQuery && (
                <Text className="text-gray-600 text-sm mt-1">
                  Try a different search term
                </Text>
              )}
            </View>
          }
        />
      )}

      {/* Delete Confirmation Modal */}
      <DeleteModal
        visible={deleteModalVisible}
        user={selectedUser}
        shopName={selectedUser ? getShopName(selectedUser.shop_id) : ""}
        onConfirm={handleDelete}
        onCancel={() => {
          setDeleteModalVisible(false);
          setSelectedUser(null);
        }}
        deleting={deleting}
      />
    </View>
  );
}
